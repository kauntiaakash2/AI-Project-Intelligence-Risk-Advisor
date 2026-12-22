# Project walkthrough

Allow 8 to 10 minutes. The schedule below is a presentation plan. Provider wait time can vary.

## Prepare before presenting

Install the development requirements, configure the provider locally and launch `uvicorn app.main:app`. Open http://127.0.0.1:8000/. Verify quota before starting. Use `openai/gpt-oss-120b` as primary and `openai/gpt-oss-20b` as manual backup. Scores from different models are not comparable.

Prepare an empty demonstration project and a separate rehearsal project. In the rehearsal project, complete the steps below while quota is available. Keep the rehearsal browser tab open, download the drafts and save the actual dashboard response before and after the change. For example, use `curl -fsS http://127.0.0.1:8000/projects/rehearsal/dashboard -o rehearsal-before.json` from a private folder outside the repository. Repeat after refresh with a different filename. Keep a copy of a real chat response. Record the model for each capture. Avoid changing files in the rehearsal project during the presentation.

Prepare a separate `additional_notes.txt` with this demonstration input.

```text
Action items: Meera to publish the accessibility checklist by Friday.
```

## Walkthrough

| Planned time | Click path | Talking point |
|---|---|---|
| Opening minute | Open workspace → Project ID → Load project → Choose files. Select proposal.pdf, srs.docx, meeting_notes.txt and tasks.csv from sample_docs. | “The project ID selects an index. These documents supply dates, requirements, decisions and ownership. Uploading prepares search without spending generation quota.” |
| Minutes 1–3 | Agents → Run all three agents. Open Scope & deliverables, Risk & forecast and Blockers & actions in turn. | “Compare the stated deadline with the migration issue. Open a quote to check which file supports the finding. These individual runs stay in this browser session.” |
| Minutes 3–4 | Generate → Generate documents → Download risk register. | “Review the entry beside its source. A missing owner needs a decision from the team.” |
| Minutes 4–5 | Health → Calculate project health. Hover over a radar point, then a row in Score breakdown. | “This action runs a fresh analysis and saves it. Scope, timeline and blockers contribute to health. The other radar points add context without changing the score. The target is an internal planning threshold.” |
| Minutes 5–6 | Dashboard → inspect time, model, scores and sources. | “This view reads the saved analysis. The overall score uses equal weights. The Health page shows the calculation.” |
| Minutes 6–7 | Bottom-right chat → ask “Who leads the backend?” → Send. Ask “What is the project budget?” → Send. Press Escape. | “Check the first answer against its quote. The documents do not provide a budget. A supported refusal is preferable to a guess.” |
| Minutes 7–9 | Workspace → Choose files → additional_notes.txt → Dashboard → Update insights. | “The added note is already searchable. The saved results are flagged as outdated until refresh succeeds. Look for the checklist action and confirm its source.” |
| Closing minute | Dashboard → compare the saved timestamp and evidence with the rehearsal capture. | “If a provider fails, the previous result remains available. The next step is human review of the proposed actions.” |

## If quota runs out

Stop submitting model requests. Switch to the rehearsal tab and explicitly identify the saved run and model. Show downloaded drafts and saved chat. Compare the saved before and after snapshots with the new note. If the active project already has a saved snapshot, uploading the note and reopening Dashboard can still demonstrate stale detection without generation. Report a missing action or failed refresh honestly.

## Demo notes

TO BE FILLED AFTER LIVE RUN

| Project | Model | Capture time | Observed result | Failure or follow-up |
|---|---|---|---|---|
