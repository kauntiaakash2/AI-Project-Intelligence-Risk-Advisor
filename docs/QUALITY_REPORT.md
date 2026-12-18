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
| H6 | Confirmed in part | All agents use GROUNDING_RULES. Some task definitions exist but no shared precedence, worked examples or conflict policy. The answer key itself includes deployment under risks and blockers. Live duplicate frequency needs a live run. |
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
