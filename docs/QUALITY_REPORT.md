# Quality pass

## Baseline at 8db7a52

Offline pytest passed 102 tests in 9.88 seconds. The active branch has Chroma and app/insights.py snapshots, with no active gateway or response cache. The separate hardening branch was rolled back. Its helpers are reusable without merging it. GroqClient sets temperature zero and JSON mode with retries. It does not set a seed, reasoning effort or a completion limit here.

| Hypothesis | Verdict | Evidence (scripted recorder, hash and cached all-MiniLM-L6-v2, no Groq) |
| --- | --- | --- |
| H1 | Not confirmed as stated | Four chunks in four files, but retrieval still matters. Dense documentation saw three files and 12/19 truth spans. The three extraction agents saw all four. |
| H2 | Confirmed | The three extraction query lists have 5, 6 and 5 fragments. KnowledgeBase.retrieve uses only vector similarity. Dense retrieval put no planted blocker facts in the long blocker prompt. |
| H3 | Confirmed | BaseAgent takes max similarity then trims. On the long corpus the hash scope, risk and blocker prompts covered 4, 7 and 5 of 12 files without a coverage notice. |
| H4 | Confirmed | Cached MiniLM tokenizer, truncation and padding disabled, 256-token window. Sample maximum 188, 0/4 over. Long maximum 333, 3/87 over. Chunk overlap is additional to the word limit. |
| H5 | Confirmed | The six labelled task rows consumed 110 whitespace words versus 32 with a single header and tight pipe separators. This is a word comparison, not Groq tokenization. |
| H6 | Not confirmed | All agents use GROUNDING_RULES. Some task definitions exist but no shared precedence, worked examples or conflict policy. The answer key itself includes deployment under risks and blockers. Live duplicate frequency needs a live run. |
| H7 | Confirmed for design | DocumentationAgent explicitly requests empty criteria and null mitigation when absent. It ran three independent searches without snapshot input. Live usefulness is unmeasured. |
| H8 | Confirmed | A scripted probe cited “Riya leads the backend” from proposal.pdf. A fictional person and owner Zorg and a date of 2121 survived with verified true. |
| H9 | Confirmed | The same probe recorded single-quoted 'milestones' in the risk prompt and the supplied low label passed through. |

The sample truth file maps the existing keyword key to source spans. The long project is synthetic. It stresses sparse evidence and repeated text, not a representative benchmark for a specific team. The scripted model echoes visible truth quotes, so its extraction rate measures the harness and retrieval, not LLM ability.

| Corpus | Model | Scope | Risk | Blockers | Documentation | Assistant |
| --- | --- | ---: | ---: | ---: | ---: | ---: |
| Sample | scripted recorder + hash | 982 | 957 | 1007 | 1031 | 712 |
| Large | scripted recorder + hash | 1868 | 2028 | 2049 | 2000 | 752 |

Figures are isolated system plus user prompt estimates, rounded up from words × 1.4. Assistant question “Are we on track?” without history. A chained quote echo gave risk estimates of 1087 and 1942 respectively. Vector ties can vary across fresh indexes.

Run python scripts/make_large_corpus.py then python scripts/eval_retrieval.py --corpus sample_docs_large --strategy legacy. For a live diagnostic use LLM_PROVIDER=groq GROQ_MODEL=openai/gpt-oss-120b python scripts/diagnose_quality.py --corpus sample_docs_large --live --yes --pause 65. Add --oracle to isolate extraction. Return the model, counts, per-section failures and server errors after removing private text.

## Retrieval decision

| Generated corpus | Model | Scope spans | Risk spans | Blocker spans | Documentation spans | Chunks above window |
| --- | --- | --- | --- | --- | --- | --- |
| Legacy | cached MiniLM + scripted recorder | 1/6 | 5/5 | 0/8 | 6/19 | 3/87 |
| Hybrid | cached MiniLM + scripted recorder | 5/6 | 5/5 | 7/8 | 17/19 | 0/158 |

The dense results justified enabling hybrid retrieval. Sample hybrid reached all expected spans and had 0/7 chunks above the window. The longest embedded inputs including headers were 138 tokens on sample and 149 on large. Use the existing 1200 word body budget as the full-context ceiling. Extreme indivisible CSV rows and very long filenames can still exceed the embedding window. Keep the dense floor disabled. With hash embeddings one generated risk was lost in a preliminary hybrid run. Do not infer a universal gain. When the best passages exceed the budget the selector reserves excerpts. More files than budget words cannot all be represented.

## Final offline comparison

These comparisons hold the final prompt rules constant and switch retrieval plus indexing. The earlier baseline used the original prompts. The labels “sample” and “large” refer to the bundled corpus and generated archive respectively. No separate private corpus and matching truth key were supplied. All figures below come from local runs.

Context recall counts planted spans present in selected chunks. Precision divides covered whitespace words by selected body words, excluding headers supplied by the prompt wrapper. For labelled CSV, the relevant part is the labelled quote. For compact CSV, it is the corresponding row, counted once. That format change affects precision. Documentation is compared with the entire extraction key as a coverage proxy. The status question has no separate truth key, so only its prompt size is shown. Prompt estimates include both messages using ceil(words × 1.4). Delimited tables, punctuation and reasoning output may cost more. Each entry is one request, not a per-minute total.

| Corpus | Model | Retrieval | Agent | Matched / expected | Context precision | Words | Estimated prompt tokens | Files seen |
|---|---|---|---|---:|---:|---:|---:|---:|
| Sample | scripted + hash | legacy | scope | 9/9 | 16.3% | 448 | 1108 | 4/4 |
| Sample | scripted + hash | legacy | risks | 4/4 | 9.4% | 448 | 1105 | 4/4 |
| Sample | scripted + hash | legacy | blockers | 6/6 | 15.2% | 448 | 1132 | 4/4 |
| Sample | scripted + hash | legacy | documentation | 19/19 | 40.8% | 448 | 1092 | 4/4 |
| Sample | scripted + hash | legacy | assistant | — | — | — | 875 | — |
| Sample | scripted + hash | hybrid | scope | 9/9 | 20.5% | 400 | 1088 | 4/4 |
| Sample | scripted + hash | hybrid | risks | 4/4 | 9.2% | 400 | 1115 | 4/4 |
| Sample | scripted + hash | hybrid | blockers | 6/6 | 17.0% | 400 | 1141 | 4/4 |
| Sample | scripted + hash | hybrid | documentation | 19/19 | 46.8% | 400 | 1073 | 4/4 |
| Sample | scripted + hash | hybrid | assistant | — | — | — | 1052 | — |
| Large | scripted + hash | legacy | scope | 3/6 | 2.8% | 1065 | 1994 | 4/12 |
| Large | scripted + hash | legacy | risks | 5/5 | 4.7% | 1106 | 2049 | 6/12 |
| Large | scripted + hash | legacy | blockers | 4/8 | 3.1% | 1133 | 2113 | 5/12 |
| Large | scripted + hash | legacy | documentation | 7/19 | 5.7% | 1183 | 2144 | 4/12 |
| Large | scripted + hash | legacy | assistant | — | — | — | 916 | — |
| Large | scripted + hash | hybrid | scope | 6/6 | 4.7% | 1199 | 2343 | 12/12 |
| Large | scripted + hash | hybrid | risks | 4/5 | 2.3% | 1199 | 2399 | 12/12 |
| Large | scripted + hash | hybrid | blockers | 7/8 | 5.5% | 1199 | 2424 | 12/12 |
| Large | scripted + hash | hybrid | documentation | 15/19 | 8.2% | 1199 | 2348 | 12/12 |
| Large | scripted + hash | hybrid | assistant | — | — | — | 2357 | — |

| Corpus | Model | Retrieval | Agent recall | Precision | Verified | Misses by cause R / E / V / W / F | Stability |
|---|---|---|---:|---:|---:|---|---:|
| Sample | scripted quote echo + hash | legacy | 19/19 | 100.0% | 100.0% | no misses | 0.625 |
| Sample | scripted quote echo + hash | hybrid | 19/19 | 100.0% | 100.0% | no misses | 0.625 |
| Large | scripted quote echo + hash | legacy | 12/19 | 100.0% | 100.0% | 100% / 0% / 0% / 0% / 0% | 0.848 |
| Large | scripted quote echo + hash | hybrid | 17/19 | 100.0% | 100.0% | 100% / 0% / 0% / 0% / 0% | 0.729 |

R means absent from the prompt. E means no matching returned quote. V means the expected quote was returned but verification failed. W means the quote appeared in another section. F means a checked field disagreed or was removed. Diagnosis uses source plus normalized span containment, with an allowance for labelled versus compact table rows. It cannot judge semantic entailment or reliably match paraphrases. Precision uses matching verified rows divided by all returned rows. Extra real findings absent from the truth set count against precision. The scripted responder sees the answer key. Perfect precision is expected for a quote echo, and tells us nothing about Groq precision.

Stability is the mean nonempty pairwise Jaccard similarity of verified normalized titles by section across three uncached runs. The script removes a rotating item from each multi-item group. The JSON includes section scores and intersections. High overlap can reflect repeated omissions. Both oracle runs returned 19/19 with scripted quote echo + hash. Oracle supplies the source chunks containing truth, never the answer key to a live model. The long hybrid hash run still missed the fourth meeting action and an unowned task. Inspect the JSON per document and query before changing the cutoff.

| Corpus | Model | Strategy | Scope tokens | Chained risk tokens | Blocker tokens |
|---|---|---|---:|---:|---:|
| Sample | scripted quote echo + hash | legacy | 1108 | 1235 | 1132 |
| Sample | scripted quote echo + hash | hybrid | 1088 | 1245 | 1141 |
| Large | scripted quote echo + hash | legacy | 1994 | 2226 | 2173 |
| Large | scripted quote echo + hash | hybrid | 2343 | 2462 | 2424 |

| Model | System | Worked-example token estimate |
|---|---|---:|
| offline word estimate, no LLM | scope | 16 |
| offline word estimate, no LLM | risks | 17 |
| offline word estimate, no LLM | blockers | 17 |
| offline word estimate, no LLM | documentation | 40 |
| offline word estimate, no LLM | assistant | 20 |

All measured individual prompts are below the supplied 8,000 TPM limit. This does not guarantee provider acceptance. Reasoning, output, retries and other requests share quota. The default client has no explicit output cap. The generated project's compact CSV rows particularly understate token cost with whitespace estimation.

## Live run

TO BE FILLED AFTER LIVE RUN

| Corpus | Model | Strategy | Context recall / precision | Tokens by agent | Agent recall / precision | Miss shares R/E/V/W/F | Verified | Stability |
|---|---|---|---|---|---|---|---|---|
| Sample | openai/gpt-oss-120b | legacy | | | | | | |
| Sample | openai/gpt-oss-120b | hybrid | | | | | | |
| Large | openai/gpt-oss-120b | legacy | | | | | | |
| Large | openai/gpt-oss-120b | hybrid | | | | | | |
| Owner documents | openai/gpt-oss-120b | legacy | | | | | | |
| Owner documents | openai/gpt-oss-120b | hybrid | | | | | | |

## Reproduction and live checks

Use the development environment in the repository root. The generated fixture directory is ignored by Git. The generator writes its named fixture files, so choose a dedicated output directory. Bring a flat folder of original documents plus a truth file shaped like [the sample](../sample_docs/truth.json). Group records by extraction section. Supply source filename, evidence, optional owner/person/due_date and a conflict flag on both versions of a discrepancy. Quotes must be present in an indexed chunk. For CSV use the labelled representation. No owner-supplied corpus was measured.

Run the inexpensive checks first. The local MiniLM option requires already cached weights. Hash is the offline default. Repeat for each strategy and corpus. Do not compare runs across different LLMs.

```bash
python scripts/make_large_corpus.py
export HF_HUB_OFFLINE=1 EMBEDDING_BACKEND=hash
corpus=sample_docs_large
strategy=hybrid
python scripts/eval_retrieval.py --corpus "$corpus" --strategy "$strategy" --out outputs/retrieval.json
python scripts/eval_retrieval.py --corpus "$corpus" --strategy "$strategy" --backend sentence-transformers --out outputs/dense.json
python scripts/diagnose_quality.py --corpus "$corpus" --strategy "$strategy" --out outputs/diagnosis.json
python scripts/stability_check.py --corpus "$corpus" --strategy "$strategy" --runs 3 --out outputs/noise.json
```

For live testing use one command at a time with a configured key. Without `--yes` the live tool prints the planned count and stops. Verify content may be transmitted. Stop if quota is insufficient. Keep separate files for each corpus and strategy.

```bash
export LLM_PROVIDER=groq GROQ_MODEL=openai/gpt-oss-120b HF_HUB_OFFLINE=1
corpus=sample_docs_large
strategy=hybrid
prefix="outputs/$(basename "$corpus")-$strategy"
args=(--corpus "$corpus" --strategy "$strategy" --backend sentence-transformers --pause 65 --live)
python scripts/diagnose_quality.py "${args[@]}" --yes --out "$prefix-live.json"
python scripts/diagnose_quality.py "${args[@]}" --yes --oracle --out "$prefix-oracle.json"
python scripts/stability_check.py "${args[@]}" --yes --runs 3 --out "$prefix-stability.json"
```

Repeat with `strategy=legacy` and with `corpus=sample_docs`, recomputing prefix and args. For private documents use a directory containing truth.json or add --truth to args. Paste back model, backend, strategy, counts, agents, recall, precision, verified, per-section pairwise Jaccard, actual provider token usage if available and redacted failures. Omit raw documents, keys, organization identifiers and private quotes. For assistant and draft checks use the [README validators](../README.md) on a separately indexed sample project. Send aggregate counts and field coverage only.

## Acceptance record

| Stage | Model | Offline pytest | Seconds |
|---|---|---:|---:|
| Protected baseline | hash and scripted doubles | 102 | 9.88 |
| A diagnosis | hash and scripted doubles | 104 | 11.52 |
| B retrieval | hash and scripted doubles | 107 | 12.45 |
| C grounding | hash and scripted doubles | 111 | 12.46 |
| D consistency | hash and scripted doubles | 113 | 12.34 |
| E evaluation | hash and scripted doubles | 119 | 13.46 |

The baseline tests remain unchanged. The end-to-end report now distinguishes verified findings from agent coverage because the action list can grow. Draft validation counts placeholder owners as absent and distinguishes code defaults from supplied fields. The temporary-index tests exercise the live confirmation gate, call counts, rejection of misattributed fields, snapshot reuse, partial failures and window confirmation. The new scripts passed their help checks. The generator produced a 25-page PDF, one requirements DOCX, six meeting notes, three updates and a 40-row CSV.

The protected branch is `backup/pre-quality-pass` at `8db7a52`. No production index was rebuilt. Reindex before testing the new chunk boundaries on existing uploads. A fresh full run is needed to replace old unversioned analysis. The change affects the inputs to health, statistics and the dashboard. The scoring formula itself is unchanged. Reviewing a matching quote is still necessary for meaning and relevance. A suggested field may be useful without being a project commitment.

### Owner corpus, offline

TO BE FILLED AFTER LIVE RUN

| Corpus | Model | Strategy | Context recall / precision | Prompt tokens | Extraction recall / precision | R / E / V / W / F | Verified | Stability |
|---|---|---|---|---|---|---|---|---|
| Owner documents | scripted + hash | legacy | | | | | | |
| Owner documents | scripted + hash | hybrid | | | | | | |
