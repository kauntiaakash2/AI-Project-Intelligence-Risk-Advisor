# Test plan

Run `python -m pytest -q` in the development environment. The automated flow uses a scripted model and isolated hash indexes. For a live check, use a fresh, disposable project with `python -m scripts.e2e_live --live --yes --project demo_live --pause 20`. It consumes provider quota, uploads samples, adds and removes a test note and leaves the sample index in place. Archive `outputs/e2e_report.md` before repeating. Record the actual model beside each result. Keep intentional provider failures offline.

| Area | Automated test | Manual or live check | Model | Live run result |
|---|---|---|---|---|
| PDF | test_e2e.py::test_full_flow | Upload proposal and inspect backend responsibility | | |
| DOCX | test_e2e.py::test_full_flow | Inspect reminder requirement from SRS table | | |
| CSV | test_e2e.py::test_full_flow | Inspect blank deployment owner | | |
| TXT | test_e2e.py::test_full_flow | Check meeting notes and API contract quote | | |
| Scope agent | test_e2e.py::test_full_flow | Compare owners and dates with proposal | | |
| Risk agent | test_e2e.py::test_full_flow | Check deployment risk against task row | | |
| Blocker agent | test_e2e.py::test_full_flow | Compare actions to notes | | |
| Documentation agent | test_milestone3.py::test_documentation_agent_generates_structured_grounded_items | Generate drafts and inspect each source | | |
| Assistant | test_e2e.py::test_full_flow | Ask about backend, registration and budget | | |
| Health | test_milestone3.py::test_health_score_uses_only_verified_findings_and_explains_formula | Recompute each dimension from verified findings | | |
| Dashboard | test_dashboard.py::test_read_saved_and_stale_dashboard | Open before and after indexing, inspect timestamps | | |
| Incremental upload, refresh and delete | test_e2e.py::test_full_flow | Verify checklist appears after refresh and disappears after deletion and refresh | | |
| Replacement and failed refresh | test_dashboard.py::test_refresh_incremental_and_failure | Change notes under same name and simulate failure, compare saved results | | |
| Unsupported extension | test_e2e.py::test_upload_errors[unsupported] | Submit an unsupported file and check rejection | | |
| Empty upload | test_e2e.py::test_upload_errors[empty] | Submit empty TXT | | |
| Corrupt PDF | test_e2e.py::test_upload_errors[corrupt] | Submit invalid PDF bytes | | |
| Oversized upload | test_e2e.py::test_upload_errors[oversize] | Exceed configured upload limit | | |
| Missing key and provider failure | test_e2e.py::test_model_errors | Check simulated HTTP 503 and 502 responses and report message | | |
