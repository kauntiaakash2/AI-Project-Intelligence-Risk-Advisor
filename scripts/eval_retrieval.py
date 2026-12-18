"""Measure context coverage on a temporary index without contacting an LLM."""
import argparse
import json
import math
import os
import sys
from pathlib import Path
from tempfile import TemporaryDirectory
from unittest.mock import patch

if not __package__:
    sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from app.agents.assistant import answer_question
from app.agents.base import _norm
from app.agents.documentation_agent import DocumentationAgent
from app.agents.runner import ScopeAgent, RiskAgent, BlockerAgent
from app.config import SUPPORTED_EXTENSIONS, get_settings
from app.rag.pipeline import KnowledgeBase

AGENTS = (ScopeAgent, RiskAgent, BlockerAgent)
SECTIONS = {cls.name: set(cls.result_model.model_fields) - {"not_found"} for cls in AGENTS}


def parser_for(description, live=False):
    parser = argparse.ArgumentParser(description=description)
    parser.add_argument("--corpus", type=Path, default=Path("sample_docs"))
    parser.add_argument("--truth", type=Path)
    parser.add_argument("--strategy", choices=["legacy", "hybrid"], default="legacy")
    parser.add_argument("--backend", choices=["hash", "sentence-transformers"], default="hash")
    parser.add_argument("--out", type=Path)
    if live:
        parser.add_argument("--live", action="store_true")
        parser.add_argument("--yes", action="store_true")
        parser.add_argument("--pause", type=float, default=65)
    return parser


def run(args, evaluate):
    truth = json.loads((args.truth or args.corpus / "truth.json").read_text())
    facts = [dict(f, section=k) for k, group in truth.items() for f in group]
    with TemporaryDirectory() as temp, patch.dict(os.environ, CHROMA_PATH=temp + "/chroma",
            EMBEDDING_BACKEND=args.backend, QUERY_VERSION=args.strategy):
        kb = KnowledgeBase("evaluation")
        for path in sorted(args.corpus.iterdir()):
            if path.suffix.lower() in SUPPORTED_EXTENSIONS:
                kb.ingest_file(path)
        raw = kb.store.col.get(include=["documents", "metadatas"])
        chunks = [dict(chunk_id=i, text=t, metadata=m) for i, t, m in
                  zip(raw["ids"], raw["documents"], raw["metadatas"])]
        missing = [f for f in facts if not contains(f, chunks)]
        if missing:
            raise ValueError(f"Truth quotes absent from indexed chunks: {missing}")
        result = evaluate(kb, chunks, facts, args)
        result.update(backend=args.backend, strategy=args.strategy)
        text = json.dumps(result, indent=2)
        if args.out:
            args.out.parent.mkdir(parents=True, exist_ok=True)
            args.out.write_text(text + "\n")
        print(text)
        return result


def contains(fact, chunks):
    return any(c["metadata"]["filename"] == fact["source"] and
               _norm(fact["evidence"]) in _norm(c["text"]) for c in chunks)


def window(chunks):
    try:
        from tokenizers import Tokenizer
        path = next((Path.home()/".cache/huggingface/hub").glob(
            "models--sentence-transformers--all-MiniLM-L6-v2/snapshots/*/tokenizer.json"))
    except (ImportError, StopIteration):
        return "not measured"
    tokenizer = Tokenizer.from_file(str(path))
    tokenizer.no_truncation()
    tokenizer.no_padding()
    from app.rag import pipeline
    lengths = [len(tokenizer.encode(pipeline.embedding_text(c["text"], c["metadata"])
               if hasattr(pipeline, "embedding_text") else c["text"]).ids) for c in chunks]
    return dict(total=len(lengths), over=sum(n > 256 for n in lengths), maximum=max(lengths))


class Recorder:
    def __init__(self):
        self.prompts = []

    def generate(self, system, prompt):
        self.prompts.append(system + " " + prompt)
        return '{"answer":"Unknown","citations":[]}'


def measurements(hits, facts):
    words = sum(len(h["text"].split()) for h in hits)
    found = [f for f in facts if contains(f, hits)]
    relevant = 0
    for hit in hits:
        text = _norm(hit["text"])
        positions = set()
        for f in found:
            if contains(f, [hit]):
                quote = _norm(f["evidence"])
                start = len(text[:text.index(quote)].split())
                positions.update(range(start, start + len(quote.split())))
        relevant += len(positions)
    return dict(words=words, recall=len(found)/len(facts) if facts else None,
                precision=relevant/max(1, words), matched=len(found), expected=len(facts))


def evaluate(kb, chunks, facts, args):
    model = Recorder()
    report = dict(model="scripted", window=window(chunks), documents=kb.documents())
    original = kb.retrieve
    for cls in (*AGENTS, DocumentationAgent):
        contributions = {}
        relevant = [f for f in facts if f["section"] in SECTIONS.get(cls.name, {f["section"]})]

        def trace(query, k):
            hits = original(query, k)
            contributions[query] = measurements(hits, relevant)["matched"]
            return hits

        agent = cls(kb, model)
        with patch.object(kb, "retrieve", trace):
            hits = agent.gather_context()
            with patch.object(agent, "gather_context", return_value=hits):
                agent.run()
        counts = {d["filename"]: sum(h["metadata"]["filename"] == d["filename"] for h in hits)
                  for d in report["documents"]}
        report[cls.name] = dict(**measurements(hits, relevant), coverage=counts,
                                query_matches=contributions, tokens=estimate(model.prompts[-1]))
    answer_question(kb, model, "Are we on track?")
    report["assistant"] = dict(tokens=estimate(model.prompts[-1]))
    return report


def estimate(prompt):
    return math.ceil(len(prompt.split()) * 1.4)


if __name__ == "__main__":
    run(parser_for(__doc__).parse_args(), evaluate)
