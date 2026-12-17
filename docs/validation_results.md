# Validation Results

Validation ran against `sample_docs/ground_truth.json` (19 expected items) using four sample documents: PDF, DOCX, TXT, and CSV. The LLM provider was Groq.

| Model | Run | Expected items found | Unverified evidence quotes |
|---|---|---:|---:|
| Groq (model unrecorded) | 1 | 18 of 19 (95%) | 0 of 27 returned items |
| Groq (model unrecorded) | 2 | 18 of 19 (95%) | 0 of 33 returned items |
| Groq (model unrecorded) | 3 | 18 of 19 (95%) | 0 of 22 returned items |

A different expected item was missed in each run. LLM output varies slightly between runs.

The answer key is small and was written by the project author. These results show that the pipeline works, not its general accuracy.

## Milestone 3 assistant validation

TO BE FILLED AFTER LIVE RUN

| Model | Run | Passed | Answerable with keyword citation |
|---|---|---|---|
