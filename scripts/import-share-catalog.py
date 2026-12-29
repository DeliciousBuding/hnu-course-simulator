#!/usr/bin/env python3
"""Extract the embedded HNU catalog from the offline share HTML."""
from __future__ import annotations

import argparse
import json
import re
from pathlib import Path

from campus_rules import campus_of

LABELS = ("主修选课", "四史、创新创业、二外选课", "通识选修课", "方案外选课")
SISHI = ("四史", "党史", "新中国史", "改革开放史", "社会主义发展史", "中共党史")


def tab_for(category: str, name: str, notice_type: str) -> str:
    if category == "通识选修":
        return LABELS[2]
    if category == "创新创业" or notice_type == "创新创业" or any(k in name for k in SISHI):
        return LABELS[1]
    if category in {"专业选修", "其它", "西方经典"}:
        return LABELS[3]
    return LABELS[0]


def extract(source: Path, term: str | None) -> dict:
    html = source.read_text(encoding="utf-8")
    match = re.search(r"const\s+builtIn\s*=\s*({.*?});", html, re.S)
    if not match:
        raise ValueError("没有找到离线助手内置课程清单")
    built_in = json.loads(match.group(1))
    rows = built_in.get("raw")
    if not isinstance(rows, list) or not rows:
        raise ValueError("内置课程清单为空")

    courses = []
    seen = set()
    for raw in rows:
        if not isinstance(raw, list) or len(raw) < 16:
            continue
        course_id, code, name = (str(raw[i]).strip() for i in (0, 1, 2))
        if not course_id or course_id in seen or not code or not name:
            continue
        seen.add(course_id)
        category = str(raw[3] or "").strip()
        teacher = str(raw[4] or "").strip()
        open_class = str(raw[5] or "").strip()
        if open_class in {"", "教学班", "班级"}:
            open_class = f"教学班 {course_id}"
        dept = str(raw[6] or "").strip()
        credit = float(raw[7] or 0)
        note = str(raw[13] or "").strip()
        notice_type = str(raw[14] or "").strip()
        slots = []
        places = []
        for item in raw[9] or []:
            if not isinstance(item, list) or len(item) < 4:
                continue
            day, periods, weeks, place = item[:4]
            place = str(place or "").strip()
            if place and place not in places:
                places.append(place)
            for period in periods or []:
                if isinstance(day, int) and 1 <= day <= 7 and isinstance(period, int) and 1 <= period <= 12:
                    valid_weeks = [w for w in weeks or [] if isinstance(w, int) and 1 <= w <= 53]
                    if valid_weeks:
                        slots.append({"day": day, "period": period, "weeks": valid_weeks})
        place = "; ".join(places)
        courses.append({
            "id": course_id,
            "code": code,
            "name": name,
            "tab": tab_for(category, name, notice_type),
            "category": category,
            "noticeType": notice_type,
            "dept": dept,
            "openClass": open_class,
            "credit": round(credit, 2),
            "teacher": teacher,
            "slots": slots,
            "place": place,
            "campus": campus_of(place),
            "enrolled": 0,
            "cfbs": "2" if note == "指导" else "null",
            "note": note,
        })
    return {"term": term or built_in.get("term", "2026-2027-2"), "count": len(courses), "courses": courses}


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("source", type=Path)
    parser.add_argument("--out", type=Path, default=Path("data/2026-2027-2.json"))
    parser.add_argument("--term")
    args = parser.parse_args()
    payload = extract(args.source, args.term)
    args.out.parent.mkdir(parents=True, exist_ok=True)
    args.out.write_text(json.dumps(payload, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
    print(json.dumps({"term": payload["term"], "count": payload["count"], "bytes": args.out.stat().st_size}, ensure_ascii=False))


if __name__ == "__main__":
    main()
