"""Generate one sample project document of each supported type into sample_docs/.

  python -m scripts.make_samples
These double as test fixtures now and as ground-truth inputs for Milestone 2 validation.
"""
from pathlib import Path

import docx
from reportlab.lib.pagesizes import A4
from reportlab.lib.styles import getSampleStyleSheet
from reportlab.platypus import Paragraph, SimpleDocTemplate, Spacer

OUT = Path("sample_docs")

PROPOSAL = [
    ("Campus Event Manager - Project Proposal", None),
    ("Goal", "Build a web app that lets student clubs create events, manage registrations and send reminders. "
             "The target is a working beta for 200 users by 15 December."),
    ("Scope", "The project covers event creation, QR-code check-in, email reminders and an admin dashboard. "
              "Payment integration is explicitly out of scope for this release."),
    ("Milestones", "Milestone 1 (UI mockups and database schema) is due 10 November. Milestone 2 (event and "
                   "registration APIs) is due 24 November. Milestone 3 (check-in and reminders) is due 8 December. "
                   "Final testing and deployment finish on 15 December."),
    ("Team", "Riya leads the backend, Arjun owns the frontend, Meera handles QA and documentation. "
             "The email reminder service depends on approval of the university SMTP relay, which is still pending."),
]
SRS_ROWS = [("ID", "Requirement", "Priority"),
            ("FR-1", "Organizers can create an event with title, date, venue and capacity.", "High"),
            ("FR-2", "Students can register; registration closes automatically at capacity.", "High"),
            ("FR-3", "System sends a reminder email 24 hours before the event.", "Medium"),
            ("NFR-1", "Pages must load within 3 seconds for 200 concurrent users.", "High")]
NOTES = """Weekly sync - 18 November

Attendees: Riya, Arjun, Meera.

Arjun reported the registration form is 70% complete but blocked on the final API contract from the backend.
Riya said the events API is delayed by three days because the database migration failed twice.

Decision pending: whether to use PostgreSQL or stay on SQLite for the beta. Needs input from the faculty mentor.

Action items:
- Riya to fix the migration and share the API contract by 21 November.
- Meera to write test cases for registration by 23 November.
- Arjun to follow up with IT about the SMTP relay approval this week.

Open issue: no one has been assigned to the deployment pipeline yet.
"""
TASKS = [("Task", "Owner", "Due", "Status", "Depends On"),
         ("Create DB schema", "Riya", "2026-11-10", "Done", ""),
         ("Events API", "Riya", "2026-11-24", "In Progress", "Create DB schema"),
         ("Registration form UI", "Arjun", "2026-11-26", "In Progress", "Events API"),
         ("Email reminder service", "", "2026-12-06", "Not Started", "SMTP approval"),
         ("QR check-in", "Arjun", "2026-12-08", "Not Started", "Registration form UI"),
         ("Deployment pipeline", "", "2026-12-12", "Not Started", "")]


def main() -> None:
    OUT.mkdir(exist_ok=True)

    styles = getSampleStyleSheet()
    story = []
    for head, body in PROPOSAL:
        if body is None:
            story += [Paragraph(head, styles["Title"]), Spacer(1, 12)]
        else:
            story += [Paragraph(head, styles["Heading2"]), Paragraph(body, styles["BodyText"]), Spacer(1, 8)]
    SimpleDocTemplate(str(OUT / "proposal.pdf"), pagesize=A4).build(story)

    d = docx.Document()
    d.add_heading("Software Requirements Specification", 0)
    d.add_heading("1. Functional and Non-Functional Requirements", 1)
    d.add_paragraph("The following requirements were agreed with the club coordinators.")
    t = d.add_table(rows=len(SRS_ROWS), cols=3)
    for i, row in enumerate(SRS_ROWS):
        for j, val in enumerate(row):
            t.cell(i, j).text = val
    d.add_heading("2. Constraints", 1)
    d.add_paragraph("The system must run on the university's existing Linux servers and use free-tier services only.")
    d.save(str(OUT / "srs.docx"))

    (OUT / "meeting_notes.txt").write_text(NOTES, encoding="utf-8")
    (OUT / "tasks.csv").write_text("\n".join(",".join(r) for r in TASKS), encoding="utf-8")
    print("Created:", *sorted(p.name for p in OUT.iterdir()))


if __name__ == "__main__":
    main()
