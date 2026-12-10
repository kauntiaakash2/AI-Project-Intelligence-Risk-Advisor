# Validation Results

Validation used the answer key now stored at `docs/ground_truth.json` (19 expected items) and four sample documents: PDF, DOCX, TXT, and CSV. The LLM provider was Groq.

| Run | Expected items found | Unverified evidence quotes |
|---|---:|---:|
| 1 | 18 of 19 (95%) | 0 of 27 returned items |
| 2 | 18 of 19 (95%) | 0 of 33 returned items |
| 3 | 18 of 19 (95%) | 0 of 22 returned items |

A different expected item was missed in each run. LLM output varies slightly between runs.

The answer key is small and was written by the project author. These results show that the pipeline works, not its general accuracy.
