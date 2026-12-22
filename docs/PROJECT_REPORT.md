# AI Project Intelligence & Risk Advisor

## Problem and objectives

A delivery date in a proposal, a dependency in a meeting note and a missing owner in a spreadsheet are difficult to reconcile manually. In the sample project, the proposal sets a beta target while the notes describe a migration failure and the task list leaves deployment unassigned. A project lead needs to see these facts together and inspect the original wording before acting.

The system indexes mixed documents by project, extracts responsibilities and delivery risks, drafts missing documents and answers questions with citations. A saved dashboard lets the team distinguish the latest reviewed evidence from newer uploads.

## Implementation by milestone

- **Milestone 1 — ingestion and retrieval.** Format-specific parsers preserve pages, table structure and labelled task rows. Paragraph-aware chunking and local embeddings support cosine search in a persistent project collection. Content IDs make repeat indexing predictable.
- **Milestone 2 — analysis.** Scope, risk and blocker agents use targeted queries and validated output schemas. The risk agent receives prior scope information. Code checks quotes against the named retrieved source. The sample answer key makes common extraction misses visible.
- **Milestone 3 — documents, health and chat.** A documentation agent drafts user stories, risk entries and actions. Health scoring uses verified coverage, risks and blockers. The assistant checks quotes before returning an answer. The question set tests both answers and appropriate refusals.
- **Milestone 4 — dashboard and updates.** A full analysis records its input inventory, model and completion time. Indexing remains independent of generation. The dashboard shows additions, removals and replacements. Explicit refresh publishes a complete snapshot atomically and retains the previous result on failure.

## Design decisions and challenges

| Issue | Implementation and trade-off |
|---|---|
| CSV blank cells | Preserve empty values with a visible blank marker and column labels. A missing assignment remains searchable, though its meaning still needs interpretation. |
| Duplicate versions | Replace older indexed files with the same filename and suppress repeated filename/text pairs during search. Historical versions require separate archival storage. |
| Token limits | Bound retrieval, retain higher-scoring chunks, pause between refresh agents and stop on oversized requests or exhausted daily quota. A smaller context can omit relevant details. |
| JSON validation on reasoning models | Retry JSON validation failures, validate parsed output with Pydantic and give the model a correction attempt on schema failure. Persistent failures are surfaced. Automatic model switching and reasoning controls are unavailable in this client. |
| Evidence | Source matching catches fabricated or misattributed quotes. Reviewers still decide whether a quote supports a conclusion. |
| Persistence | A single JSON snapshot keeps deployment simple. Concurrent writers and longitudinal comparisons would benefit from a versioned transactional store. |

Use primary `openai/gpt-oss-120b` and manual backup `openai/gpt-oss-20b`. Scores from different models are not comparable.

## Testing strategy and results

Offline tests use isolated indexes, hash embeddings and scripted model responses. The [test plan](TEST_PLAN.md) traces API operations and failures. The integrated test checks new and deleted evidence through the same endpoints used by the UI. The assistant validator checks keyword groups, refusal behavior and keyword-bearing citations. The documentation validator measures verified coverage and field presence. These checks do not establish semantic accuracy on unseen projects.

| Evaluation | Model | Result |
|---|---|---|
| Milestone 2 run 1 | Groq, model unrecorded | 18 of 19 (95%), 0 of 27 unverified quotes |
| Milestone 2 run 2 | Groq, model unrecorded | 18 of 19 (95%), 0 of 33 unverified quotes |
| Milestone 2 run 3 | Groq, model unrecorded | 18 of 19 (95%), 0 of 22 unverified quotes |
| Repository tests | Scripted doubles and deterministic checks | 148 passed |
| Milestone 3 assistant | `openai/gpt-oss-120b` | 14 of 14 on the samples; 8 of 8 on a large fictional programme |
| Document drafts | `openai/gpt-oss-120b` | User stories 0 of 4, risks 1 of 3, action items 3 of 3, before the prompt was rewritten |
| Milestone 4 end-to-end | Not run live | Automated flow only |

Each historical run missed a different item. The [recorded runs](validation_results.md) use a small answer key written by the project author. They demonstrate the sample workflow and cannot establish general accuracy.

## Evaluation evidence

This working mapping follows the project objectives. Only the documentation criterion was explicitly numbered in the supplied brief.

| Evaluation area | Repository evidence | What to inspect |
|---|---|---|
| Ingestion and evidence retrieval | `app/ingestion/`, `app/rag/`, `tests/test_rag.py` | Mixed sources, version replacement and ranked passages |
| Generated documentation quality | `sample_docs/documentation_truth.json`, `scripts/validate_documentation.py` | Verified coverage, missing evidence and field completeness |
| Analysis and health | `app/agents/health.py`, `scripts/validate_agents.py` | Trace each score driver and compare findings with the answer key |
| Conversational relevance | `sample_docs/chat_questions.json`, `scripts/validate_assistant.py` | Compare answers, refusals and citations |
| Integrated dashboard and reliability | `app/insights.py`, `tests/test_e2e.py`, `scripts/e2e_live.py` | Review stale states, refresh, deletion and failure handling |

## Limitations and next steps

The system needs text-bearing files and works best with English content. Internal planning thresholds are heuristic. Sparse evidence can hide risks. Future work should test independent projects with human reviewers, evaluate claim-level support, add OCR, enforce access controls and introduce explicit retention and deletion policies for stored originals and historical evidence.
