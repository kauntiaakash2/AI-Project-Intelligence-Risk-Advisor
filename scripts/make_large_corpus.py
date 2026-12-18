"""Create a reproducible project and exact-source answer key."""
import argparse
import csv
import json
from pathlib import Path
from textwrap import wrap
from zipfile import ZipFile, ZipInfo

from docx import Document
from reportlab.pdfgen.canvas import Canvas

FILL = ("The archive contains a catalogue of regional artwork. Each display includes "
        "a landscape, a portrait and a short description of the collection. The visitor "
        "guide describes colour, materials and the history of the exhibition. ")


def generate(folder):
    folder.mkdir(parents=True, exist_ok=True)
    truth = {}

    def plant(section, file, quote, **fields):
        truth.setdefault(section, []).append(dict(source=file, evidence=quote, **fields))
        return quote

    pdf = "proposal.pdf"
    canvas = Canvas(str(folder / pdf), invariant=1)
    for i in range(1, 26):
        text = canvas.beginText(40, 790)
        text.setFont("Helvetica", 10)
        text.textLine(f"Archive proposal / catalogue {i}")
        for line in wrap(FILL * 6, 92):
            text.textLine(line)
        if i == 1:
            text.textLine(plant("goals", pdf, "The project goal is to serve 900 museum visitors per day."))
        if i == 13:
            text.textLine(plant("responsibilities", pdf, "Sana owns the archive migration.", person="Sana"))
        if i == 25:
            text.textLine(plant("milestones", pdf, "Public launch is due 2027-03-15.",
                                due_date="2027-03-15", conflict=True))
        canvas.drawText(text)
        canvas.showPage()
    canvas.save()
    doc = Document()
    doc.add_heading("Software Requirements Specification", 1)
    for i in range(16):
        doc.add_paragraph(FILL * 3)
        if i in (2, 14):
            feature = "searchable catalogue" if i == 2 else "visitor map"
            doc.add_paragraph(plant("deliverables", "srs.docx", f"The project will deliver a {feature}."))
    import io
    buf = io.BytesIO()
    doc.save(buf)
    with ZipFile(buf) as src, ZipFile(folder / "srs.docx", "w") as dst:
        for name in src.namelist():
            dst.writestr(ZipInfo(name), src.read(name))
    for i, topic in enumerate(("maps", "images", "audio", "labels", "signage", "tickets"), 1):
        file = f"meeting-{i}.txt"
        fact = plant("action_items", file, f"Niko will review {topic} by 2027-02-0{i}.",
                     owner="Niko", due_date=f"2027-02-0{i}")
        other = (plant("pending_decisions", file, "Decision pending: choose local or cloud storage.")
                 if i == 2 else "")
        (folder / file).write_text(f"Attendees: Niko\n\n{FILL*4}\n\nAction items: {fact} {other}\n\n{FILL*3}")
    for i, (section, quote) in enumerate([
        ("risks", "Scanner failures may delay the dated launch milestone."),
        ("blockers", "Map publication is blocked by missing copyright clearance."),
        ("milestones", "Public launch is due 2027-03-12.")], 1):
        file = f"sprint-{i}.txt"
        fact = plant(section, file, quote, **({"conflict": True, "due_date": "2027-03-12"} if i == 3 else {}))
        (folder / file).write_text(f"Sprint update {i}\n\n{FILL*5}\n\n{fact}\n\n{FILL*2}")
    with (folder / "tasks.csv").open("w", newline="") as f:
        writer = csv.writer(f)
        writer.writerow(["Task", "Owner", "Status", "Due"])
        for i in range(40):
            owner = "Sana" if i % 10 else ""
            status = "Done" if i % 2 else "Not Started"
            task = f"Archive exhibit {i}"
            writer.writerow([task, owner, status, "2027-03-01"])
            if not owner:
                plant("risks", "tasks.csv", f"Task: {task} | Owner: (blank) | Status: Not Started", owner=None)
    (folder / "truth.json").write_text(json.dumps(truth, indent=2) + "\n")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--out", type=Path, default=Path("sample_docs_large"))
    generate(parser.parse_args().out)
