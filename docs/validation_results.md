# Validation Results

Validation ran against `sample_docs/ground_truth.json` (19 expected items) using four sample documents: PDF, DOCX, TXT, and CSV. The LLM provider was Groq.

| Model | Run | Expected items found | Unverified evidence quotes |
|---|---|---:|---:|
| Groq (model unrecorded) | 1 | 18 of 19 (95%) | 0 of 27 returned items |
| Groq (model unrecorded) | 2 | 18 of 19 (95%) | 0 of 33 returned items |
| Groq (model unrecorded) | 3 | 18 of 19 (95%) | 0 of 22 returned items |

A different expected item was missed in each run. LLM output varies slightly between runs.

The answer key is small and was written by the project author. These results show that the pipeline works, not its general accuracy.

## Live runs on 22 December 2026

All runs used Groq `openai/gpt-oss-120b`, once each. The code was still changing that day, so the last column says what changed afterwards. These are small tests, not a measure of general accuracy.

| Check | Documents | Result | Changed after the run |
|---|---|---|---|
| Agents | Bundled samples | 19 of 19 expected items, 0 of 25 unverified quotes | Duplicate task findings merged, smaller chunks, stricter blocker and action lists |
| Agents | Clinic sample, 120 tasks | 30 of 30 expected items, 11 of 114 unverified quotes | Genuine quotes with copied labels or changed hyphens are now accepted; replaying the saved output verifies all 114 |
| Assistant | Bundled samples | 14 of 14 passed, 10 of 10 keyword citations | Smaller chunks, more context per question |
| Assistant | Large fictional programme, 164 tasks (not in this repository) | 8 of 8 passed, 7 of 7 keyword citations | None |
| Document drafts | Bundled samples | User stories 0 of 4, risks 1 of 3, action items 3 of 3; 1 of 11 unverified | Prompt rewritten because it rejected stories without a stated benefit; new result not recorded yet |

On the large programme, the agents read 14 to 17 percent of the text chunks with the default limits. Code checked all 164 task rows.

Not completed: the end-to-end script, drafts for the clinic sample, and the agents on the updated large programme. The daily token limit of the test key was reached.
