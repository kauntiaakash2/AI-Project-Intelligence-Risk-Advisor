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

from scripts.live import flags
from app.agents.assistant import answer_question
from app.agents.evidence import norm as _norm
from app.rag.context import compact, bm25, task_rows
from app.agents.documentation_agent import DocumentationAgent
from app.agents.runner import ScopeAgent, RiskAgent, BlockerAgent
from app.config import SUPPORTED_EXTENSIONS
from app.rag.pipeline import KnowledgeBase

AGENTS = (ScopeAgent, RiskAgent, BlockerAgent)
SECTIONS = {cls.name: set(cls.result_model.model_fields) - {"not_found"} for cls in AGENTS}


def parser_for(description, live=False):
    parser = argparse.ArgumentParser(description=description)
    parser.add_argument("--corpus", type=Path, default=Path("sample_docs"))
    parser.add_argument("--truth", type=Path)
    parser.add_argument("--strategy", choices=["legacy", "hybrid"], default="hybrid")
    parser.add_argument("--backend", choices=["hash", "sentence-transformers"], default="hash")
    parser.add_argument("--out", type=Path)
    if live:
        flags(parser)
        parser.add_argument("--pause", type=float, default=65)
    return parser


def run(args, evaluate):
    truth = json.loads((args.truth or args.corpus / "truth.json").read_text())
    facts = [dict(f, section=k) for k, group in truth.items() for f in group]
    if not facts or any(f["section"] not in set.union(*SECTIONS.values()) for f in facts):
        raise ValueError("Expected nonempty truth grouped by extraction section")
    if getattr(args, "pause", 0) < 0:
        raise ValueError("Pause must be non-negative")
    with TemporaryDirectory() as temp, patch.dict(os.environ, CHROMA_PATH=temp + "/chroma", HF_HUB_OFFLINE="1",
            EMBEDDING_BACKEND=args.backend, QUERY_VERSION=args.strategy):
        kb = KnowledgeBase("evaluation")
        for path in sorted(args.corpus.iterdir()):
            if path.suffix.lower() in SUPPORTED_EXTENSIONS:
                kb.ingest_file(path)
        chunks = kb.store.all_chunks()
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


def measurements(hits, facts, hybrid=False):
    words = sum(len((compact(h) if hybrid else h["text"]).split()) for h in hits)
    found = [f for f in facts if contains(f, hits)]
    relevant = 0
    for hit in hits:
        text = _norm(hit["text"])
        if hybrid and task_rows(hit):
            # A compact table row is the unit of relevance for structured data.
            relevant += sum(len("|".join(row.values()).split())
                            for line, row in zip(hit["text"].splitlines(), task_rows(hit))
                            if any(contains(f, [dict(hit, text=line)]) for f in found))
            continue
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
            channel = {"dense": measurements(hits, relevant)["matched"]}
            if args.strategy == "hybrid":
                weights = bm25([h["text"] for h in chunks], query)
                top = sorted(range(len(chunks)), key=lambda i: -weights[i])[:k]
                channel["lexical"] = measurements([chunks[i] for i in top if weights[i]], relevant)["matched"]
            contributions[query] = channel
            return hits

        agent = cls(kb, model)
        with patch.object(kb, "retrieve", trace):
            hits = agent.gather_context()
            with patch.object(agent, "gather_context", return_value=hits):
                agent.run()
        counts = {d["filename"]: sum(h["metadata"]["filename"] == d["filename"] for h in hits)
                  for d in report["documents"]}
        report[cls.name] = dict(**measurements(hits, relevant, args.strategy == "hybrid"), coverage=counts,
                                query_matches=contributions, tokens=estimate(model.prompts[-1]))
    answer_question(kb, model, "Are we on track?")
    report["assistant"] = dict(tokens=estimate(model.prompts[-1]))
    return report


def estimate(prompt):
    return math.ceil(len(prompt.split()) * 1.4)


if __name__ == "__main__":
    run(parser_for(__doc__).parse_args(), evaluate)
