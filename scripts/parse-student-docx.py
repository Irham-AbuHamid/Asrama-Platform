#!/usr/bin/env python3
"""
Parse Asrama Platform student roster DOCX (attached in workspace) into
normalized staging JSON & CSV files inside gitignored data/staging/.
Preserves exact Thai spelling & Unicode; never invents fake student_code values.
"""
import csv
import json
import os
import re
import sys
import zipfile
import xml.etree.ElementTree as ET
from collections import Counter

DEFAULT_DOCX = "/Users/irham/.gemini/antigravity/brain/337d7d1e-235c-48ba-86a0-3e22f68c13cb/.user_uploaded/media_1798054719562_1c36eecf.docx"
OUT_DIR = os.path.abspath("data/staging")
os.makedirs(OUT_DIR, exist_ok=True)

docx_path = sys.argv[1] if len(sys.argv) > 1 else DEFAULT_DOCX
with zipfile.ZipFile(docx_path) as z:
    xml_data = z.read("word/document.xml")

ns = {"w": "http://schemas.openxmlformats.org/wordprocessingml/2006/main"}
root = ET.fromstring(xml_data)

def cell_text(tc):
    parts = []
    for p in tc.findall(".//w:p", ns):
        txt = "".join(t.text or "" for t in p.findall(".//w:t", ns))
        if txt.strip():
            parts.append(txt.strip())
    return " ".join(parts).strip()

raw_rows = []
for tbl in root.findall(".//w:tbl", ns):
    for tr in tbl.findall("w:tr", ns):
        cells = [cell_text(tc) for tc in tr.findall("w:tc", ns)]
        raw_rows.append(cells)

room_re = re.compile(r"^([AB])\s*(\d+)(\s*Ch\.?)?$", re.IGNORECASE)

rooms = []
current_room = None
current_zone = None
current_room_note = None

students = []
supervisors = []
issues = []

for row_idx, cells in enumerate(raw_rows, start=1):
    # Check room header row: ['', 'A 1 Ch.', 'ส', 'ศ', 'บ้าน']
    if len(cells) >= 2:
        m = room_re.match(cells[1].strip())
        if m and (cells[0].strip() == "" or not cells[0].strip().isdigit()):
            prefix = m.group(1).upper()
            num = m.group(2)
            note = (m.group(3) or "").strip()
            current_room = f"{prefix}{num}"
            current_zone = f"อาคาร {prefix}"
            current_room_note = note or None
            rooms.append({
                "room_code": current_room,
                "zone": current_zone,
                "note": current_room_note,
            })
            continue

    slot = cells[0].strip() if len(cells) >= 1 else ""
    raw_name = cells[1].strip() if len(cells) >= 2 else ""
    academic_grade = cells[2].strip() if len(cells) >= 3 else ""
    religious_grade = cells[3].strip() if len(cells) >= 4 else ""
    address = cells[4].strip() if len(cells) >= 5 else ""

    # Skip blank template rows
    if not raw_name and not academic_grade and not religious_grade and not address:
        continue

    # Collapse multiple spaces cleanly while preserving exact Thai spelling
    clean_name = re.sub(r"\s+", " ", raw_name).strip()

    # Check supervisor (อุสตาซ)
    if clean_name.startswith("อุสตาซ"):
        supervisors.append({
            "source_row": row_idx,
            "room_code": current_room,
            "slot": slot,
            "full_name": clean_name,
            "note": "แยกจากรายชื่อนักเรียน (ครู/ผู้ดูแลห้อง)",
        })
        continue

    # Split first_name / last_name when confidently 2+ tokens
    tokens = clean_name.split(" ") if clean_name else []
    if len(tokens) == 2:
        first_name, last_name = tokens[0], tokens[1]
    elif len(tokens) > 2:
        first_name, last_name = tokens[0], " ".join(tokens[1:])
        issues.append({
            "source_row": row_idx,
            "room_code": current_room,
            "slot": slot,
            "issue_type": "multi_token_name",
            "detail": f"ชื่อมีมากกว่า 2 คำ ({len(tokens)} คำ) ควรตรวจสอบการแยกชื่อ-นามสกุล",
        })
    elif len(tokens) == 1:
        first_name, last_name = tokens[0], ""
        issues.append({
            "source_row": row_idx,
            "room_code": current_room,
            "slot": slot,
            "issue_type": "missing_last_name",
            "detail": "พบเพียง 1 คำ ไม่มีนามสกุล",
        })
    else:
        first_name, last_name = "", ""
        issues.append({
            "source_row": row_idx,
            "room_code": current_room,
            "slot": slot,
            "issue_type": "missing_name",
            "detail": "ไม่มีชื่อ-นามสกุล แต่มีข้อมูลชั้นหรือที่อยู่",
        })

    # Split academic_grade into grade_level and classroom if "X/Y"
    grade_level = None
    classroom = None
    if academic_grade:
        if "/" in academic_grade:
            gp = academic_grade.split("/", 1)
            grade_level = gp[0].strip() or None
            classroom = gp[1].strip() or None
            if not classroom:
                issues.append({
                    "source_row": row_idx,
                    "room_code": current_room,
                    "slot": slot,
                    "issue_type": "incomplete_academic_grade",
                    "detail": f"ชั้นสามัญ '{academic_grade}' ไม่ระบุห้อง",
                })
        else:
            grade_level = academic_grade

    if not academic_grade:
        issues.append({
            "source_row": row_idx,
            "room_code": current_room,
            "slot": slot,
            "issue_type": "missing_academic_grade",
            "detail": "ไม่มีข้อมูลชั้นสามัญ",
        })

    if not religious_grade:
        issues.append({
            "source_row": row_idx,
            "room_code": current_room,
            "slot": slot,
            "issue_type": "missing_religious_grade",
            "detail": "ไม่มีข้อมูลชั้นศาสนา",
        })
    elif religious_grade.endswith("/"):
        issues.append({
            "source_row": row_idx,
            "room_code": current_room,
            "slot": slot,
            "issue_type": "incomplete_religious_grade",
            "detail": f"ชั้นศาสนา '{religious_grade}' ไม่ระบุห้อง",
        })

    if not address:
        issues.append({
            "source_row": row_idx,
            "room_code": current_room,
            "slot": slot,
            "issue_type": "missing_address",
            "detail": "ไม่มีข้อมูลที่อยู่/บ้าน",
        })

    students.append({
        "source_row": row_idx,
        "room_code": current_room,
        "zone": current_zone,
        "slot": slot,
        "student_code": None,  # NEVER invent fake student codes
        "first_name": first_name,
        "last_name": last_name,
        "full_name_raw": clean_name,
        "academic_grade_raw": academic_grade or None,
        "grade_level": grade_level,
        "classroom": classroom,
        "religious_grade": religious_grade or None,
        "address": address or None,
    })

# Duplicate name detection
name_counts = Counter(s["full_name_raw"] for s in students if s["full_name_raw"])
duplicates = [
    {"full_name": name, "count": cnt, "rooms": [s["room_code"] for s in students if s["full_name_raw"] == name]}
    for name, cnt in name_counts.items()
    if cnt > 1
]

# Room counts
room_counts = Counter(s["room_code"] for s in students)

summary = {
    "source_file": os.path.basename(docx_path),
    "total_raw_table_rows": len(raw_rows),
    "rooms_found": len(rooms),
    "room_codes": [r["room_code"] for r in rooms],
    "total_student_records": len(students),
    "total_supervisor_records": len(supervisors),
    "missing_student_code_count": sum(1 for s in students if not s["student_code"]),
    "duplicate_full_name_groups": len(duplicates),
    "duplicates": duplicates,
    "issue_counts": dict(Counter(i["issue_type"] for i in issues)),
    "total_issues": len(issues),
    "students_per_room": {r["room_code"]: room_counts.get(r["room_code"], 0) for r in rooms},
}

with open(os.path.join(OUT_DIR, "students_parsed.json"), "w", encoding="utf-8") as f:
    json.dump({"summary": summary, "rooms": rooms, "supervisors": supervisors, "students": students, "issues": issues}, f, ensure_ascii=False, indent=2)

with open(os.path.join(OUT_DIR, "students_import_ready.csv"), "w", encoding="utf-8-sig", newline="") as f:
    writer = csv.DictWriter(f, fieldnames=[
        "room_code", "zone", "slot", "student_code", "first_name", "last_name",
        "academic_grade_raw", "grade_level", "classroom", "religious_grade", "address"
    ])
    writer.writeheader()
    for s in students:
        writer.writerow({k: "" if s[k] is None else s[k] for k in writer.fieldnames})

print(json.dumps(summary, ensure_ascii=False, indent=2))
