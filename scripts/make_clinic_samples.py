"""Generate a larger, synthetic validation project into sample_docs/clinic/.

  python -m scripts.make_clinic_samples
The proposal spans several pages and the task list has 120 rows, so retrieval and batching
are exercised as well as the model. All names and facts are invented.
"""
import csv
from pathlib import Path

import docx
from reportlab.lib.pagesizes import A4
from reportlab.lib.styles import getSampleStyleSheet
from reportlab.platypus import PageBreak, Paragraph, SimpleDocTemplate, Spacer

OUT = Path("sample_docs/clinic")

PROPOSAL = [
    [("Clinic Appointment Portal - Project Proposal", None),
     ("Background", "The Lakeside clinic group runs four sites and books most visits by telephone. Reception staff "
      "spend the first two hours of each day returning calls, and patients report that they cannot tell whether a "
      "request was received. Paper reminder cards are still posted for follow-up visits. Previous attempts to share "
      "one calendar between sites failed because each site kept its own naming rules for rooms and staff. The "
      "steering group reviewed these problems in spring and asked for a single booking service that every site can "
      "use without changing the medical record system."),
     ("Goal", "The goal is to cut missed appointments from 18 percent to 9 percent within six months of launch. "
      "A second goal is to let patients book, move or cancel a visit online without calling reception.")],
    [("Scope", "The portal includes online booking, SMS reminders, a clinician calendar and a reporting screen for "
      "site managers. Video consultations are excluded from this project. Billing and insurance claims also stay in "
      "the existing finance system and will not be changed."),
     ("Approach", "Work is organised in two-week iterations. Each iteration ends with a review at one of the sites so "
      "that reception staff see the service before it is released. The team keeps a shared glossary of room and staff "
      "names, because inconsistent names caused the earlier calendar project to fail. Accessibility checks are part "
      "of every review and not a separate phase. Site managers nominate two reception staff each to take part in "
      "trial sessions, and their comments are collected on a single form that the product owner reads weekly."),
     ("Milestones", "The booking prototype is due on 19 February 2027. The SMS reminder service is due on 26 March "
      "2027. The pilot at the Northgate site starts on 23 April 2027. All four sites go live on 28 May 2027.")],
    [("Team", "Priya Nair is the product owner. Tomas Berg leads backend development. Hana Sato owns the patient "
      "interface. Callum Reid is responsible for testing and release approval."),
     ("Dependencies", "SMS reminders depend on a signed contract with the messaging supplier, and that contract has "
      "not been signed. Access to the medical record system requires a security review by the hospital trust."),
     ("Working practice", "Decisions that affect patient data are recorded in the decision log and approved by the "
      "product owner. Requests from sites are collected during the week and sorted every Monday. Anything that would "
      "delay the pilot is raised with the steering group on the same day. The team avoids weekend releases because "
      "no site has technical cover outside weekdays. Training material is written alongside each feature and is "
      "reviewed by the nominated reception staff before it is published to the other sites.")],
]
SRS = [
    ("Booking", "Patients choose a site, a reason for the visit and a time. The service holds the chosen time while "
     "the patient confirms their details. Reception staff can see held times but cannot give them to someone else. "
     "Cancelled times return to the calendar immediately so that another patient can use them.",
     [("BK-1", "A patient can book an appointment online in under three minutes."),
      ("BK-2", "A held time is released after 10 minutes without confirmation."),
      ("BK-3", "A patient can cancel or move a visit up to 24 hours before it starts.")]),
    ("Reminders", "Reminders reduce missed visits only when they arrive in time for the patient to respond. Patients "
     "choose the language of the message when they register. Replies are matched to the visit so that reception "
     "staff do not have to read each message. Patients without a mobile number are listed for a telephone call.",
     [("RM-1", "The system sends an SMS reminder 48 hours before each appointment."),
      ("RM-2", "A patient can cancel by replying to the reminder.")]),
    ("Calendar and reporting", "Clinicians need to see changes without refreshing the page. Site managers compare "
     "missed visits between sites every month and use the figures to plan staffing. Reports never show patient "
     "names, and small counts are grouped so that no individual can be identified from a report.",
     [("CL-1", "Clinicians see calendar changes within 5 seconds."),
      ("RP-1", "Site managers can export a monthly report of missed appointments.")]),
    ("Quality and security", "The portal handles appointment details that can reveal a medical condition. Staff "
     "accounts are created by site managers and removed on the day a person leaves. Sessions end automatically on "
     "shared reception computers, and every access to an appointment is recorded for later review.",
     [("SEC-1", "All staff accounts must use two-factor authentication."),
      ("NF-1", "The portal must support 1200 concurrent patients.")]),
]
NOTES = """Clinic portal - project review, 12 January 2027

Attendees: Priya, Tomas, Hana, Callum.

Tomas reported that the calendar import failed for the Northgate site because room names do not match.
The import has to be repeated after the names are corrected, which puts the prototype about one week behind.
Hana finished the booking screens and showed them to two reception staff. They asked for larger buttons.
Callum cannot start load testing because the test environment has not been provided by the hospital trust.

The team discussed how site managers will read the monthly report. Priya will collect examples from each site
before the next review. No change to the agreed list of requirements was made during this meeting.

Decision pending: whether appointment data is stored in the trust data centre or in the cloud. The hospital
trust security team must decide.

Action items:
- Tomas to correct the Northgate room names by 15 January 2027.
- Priya to send the messaging supplier contract for signature by 18 January 2027.
- Callum to request the test environment from the hospital trust by 14 January 2027.

Open issue: nobody has been named to write the staff training guide.
"""
AREAS = ("booking form", "clinician calendar", "patient sign-in", "reminder text", "monthly report", "audit record",
         "site settings", "room directory", "staff accounts", "cancellation page")
WORK = ("Design", "Build", "Review", "Test", "Document", "Translate", "Check accessibility of", "Measure speed of",
        "Prepare training for", "Release", "Collect feedback on", "Clean up")
PEOPLE = ("Tomas", "Hana", "Callum", "Priya")
BLOCKED = {17: "Test environment", 46: "Supplier contract", 78: "Security review", 103: "Room names"}
UNOWNED = {29, 64, 78, 111}


def tasks():
    """120 rows. Blocked and unowned rows are spread out so a top-k search alone will not find them all."""
    rows = [("ID", "Task", "Owner", "Due", "Status", "Depends On")]
    for number in range(1, 121):
        work, area = WORK[(number - 1) // 10], AREAS[(number - 1) % 10]
        status = "Blocked" if number in BLOCKED else "Done" if number <= 12 else \
            "In Progress" if number <= 40 else "Not Started"
        rows.append((f"CP-{number:03d}", f"{work} {area}", "" if number in UNOWNED else PEOPLE[number % 4],
                     f"2027-{2 + (number - 1) // 40:02d}-{1 + (number - 1) % 28:02d}", status,
                     BLOCKED.get(number, "")))
    return rows


def main() -> None:
    OUT.mkdir(parents=True, exist_ok=True)
    styles = getSampleStyleSheet()
    story = []
    for page in PROPOSAL:
        for head, body in page:
            story.append(Paragraph(head, styles["Title" if body is None else "Heading2"]))
            if body:
                story.append(Paragraph(body, styles["BodyText"]))
            story.append(Spacer(1, 8))
        story.append(PageBreak())
    SimpleDocTemplate(str(OUT / "clinic_proposal.pdf"), pagesize=A4, invariant=1).build(story)

    document = docx.Document()
    document.add_heading("Clinic Appointment Portal - Requirements", 0)
    for title, text, requirements in SRS:
        document.add_heading(title, 1)
        document.add_paragraph(text)
        table = document.add_table(rows=0, cols=2)
        for requirement in requirements:
            for cell, value in zip(table.add_row().cells, requirement):
                cell.text = value
    document.save(str(OUT / "clinic_requirements.docx"))
    (OUT / "review_notes.txt").write_text(NOTES, encoding="utf-8")
    with (OUT / "clinic_tasks.csv").open("w", newline="", encoding="utf-8") as file:
        csv.writer(file, lineterminator="\n").writerows(tasks())
    print("Created:", *sorted(p.name for p in OUT.iterdir()))


if __name__ == "__main__":
    main()
