#!/usr/bin/env python3
"""将湖南大学教务处学期课程清单 Excel 转换为纯前端模拟站使用的 catalog.json。

用法:
    python scripts/import-catalog.py <课程清单.xls|xlsx> [--capacity 汇总表.xlsx] [--out data/catalog.json] [--term 2026-2027-2]

依赖:
    pandas + xlrd / openpyxl
"""
from __future__ import annotations

import argparse
import json
import os
import re
import sys
from collections import Counter, defaultdict
from pathlib import Path
from statistics import median

import pandas as pd

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from campus_rules import campus_of  # noqa: E402

WEEK_MAP = {"一": 1, "二": 2, "三": 3, "四": 4, "五": 5, "六": 6, "日": 7, "天": 7}

# 标准格式: "1:    研D204  周二第050607节第(1-16)周"
TIME_STD_RE = re.compile(
    r"^(?:\d+:\s*)?(.*?)\s*周([一二三四五六日天])第([0-9]+)节第[（(]([^）)]+)[）)]周\s*$"
)
# 变体格式: "周一第0102节第（1-16）周法学院303"
TIME_ALT_RE = re.compile(
    r"^(?:\d+:\s*)?周([一二三四五六日天])第([0-9]+)节第[（(]([^）)]+)[）)]周\s*(.*?)\s*$"
)

SISHI_KEYWORDS = ("四史", "党史", "新中国史", "改革开放史", "社会主义发展史", "中共党史")


def parse_weeks(text: str) -> list[int]:
    weeks: set[int] = set()
    cleaned = text.replace("，", ",").replace("、", ",")
    for part in cleaned.split(","):
        part = part.strip()
        if not part:
            continue
        match = re.fullmatch(r"(\d+)\s*(?:-\s*(\d+))?\s*([单双])?", part)
        if not match:
            raise ValueError("教学周格式无效")
        start = int(match[1])
        end = int(match[2] or start)
        if not 1 <= start <= end <= 53:
            raise ValueError("教学周应在 1 至 53 之间且起止有序")
        parity = match[3]
        if parity and start % 2 != int(parity == "单"):
            start += 1
        weeks.update(range(start, end + 1, 2 if parity else 1))
    return sorted(weeks)


def parse_periods(digits: str) -> list[int]:
    # 强智格式每 2 位一节: "0102" -> [1, 2], "050607" -> [5, 6, 7], "091011" -> [9, 10, 11]
    if len(digits) % 2 == 0 and len(digits) >= 2:
        nums = [int(digits[i : i + 2]) for i in range(0, len(digits), 2)]
        if all(1 <= n <= 12 for n in nums):
            return nums
    if len(digits) == 1 and digits.isdigit() and 1 <= int(digits) <= 9:
        return [int(digits)]
    raise ValueError("节次应在 1 至 12 之间")


def parse_time_place(raw: str) -> tuple[list[dict], str]:
    if not raw or raw.lower() == "nan":
        return [], ""
    slots: list[dict] = []
    places: list[str] = []
    for line in str(raw).splitlines():
        line = line.strip()
        if not line:
            continue
        place = ""
        m = TIME_STD_RE.match(line)
        if m:
            place, day_ch, period_str, week_str = m.groups()
        else:
            m2 = TIME_ALT_RE.match(line)
            if not m2:
                continue
            day_ch, period_str, week_str, place = m2.groups()
        day = WEEK_MAP.get(day_ch)
        periods = parse_periods(period_str)
        weeks = parse_weeks(week_str)
        if day and periods and weeks:
            for p in periods:
                slots.append({"day": day, "period": p, "weeks": weeks})
        place = place.strip()
        if place and place not in places:
            places.append(place)
    return slots, "; ".join(places)


def assign_tab(category: str, notice_type: str, name: str) -> str:
    if category == "通识选修" or notice_type == "通选":
        return "通识选修课"
    if category == "创新创业" or notice_type == "创新创业":
        return "四史、创新创业、二外选课"
    if any(k in name for k in SISHI_KEYWORDS):
        return "四史、创新创业、二外选课"
    if category in ("专业选修", "其它", "西方经典"):
        return "方案外选课"
    return "主修选课"


def clean_str(val) -> str:
    if pd.isna(val):
        return ""
    s = str(val).strip()
    return "" if s.lower() == "nan" else s


def safe_float(val, default: float = 0.0) -> float:
    try:
        if pd.isna(val):
            return default
        return round(float(val), 2)
    except (TypeError, ValueError):
        return default


def safe_int(val, default: int = 0) -> int:
    try:
        if pd.isna(val):
            return default
        return int(float(val))
    except (TypeError, ValueError):
        return default


def detect_header_row(path: Path) -> int:
    preview = pd.read_excel(path, header=None, nrows=5)
    for idx in range(len(preview)):
        row_vals = [str(x).strip() for x in preview.iloc[idx].tolist()]
        if "通知单号" in row_vals and "课程编码" in row_vals:
            return idx
    return 1


def capacity_snapshot(path: Path, courses: list[dict], term: str) -> dict:
    """只读取教学班标识和人数。跨表或跨时段重复出现的教学班只计一次。"""
    from openpyxl import load_workbook

    known = {c["id"]: c for c in courses}
    seen = {}
    book = load_workbook(path, read_only=True, data_only=True)
    try:
        for sheet in book:
            rows = iter(sheet.values)
            title = " ".join(str(x) for x in next(rows, ()) if x)
            terms = re.findall(r"\d{4}-\d{4}-\d+", title)
            if terms and term not in terms:
                raise ValueError("容量汇总表的学期与课程清单不一致")
            headers = next(rows, ())
            columns = ("教学班号", "课程编号", "容量人数", "已选人数")
            if not all(k in headers for k in columns):
                continue
            indices = [headers.index(k) for k in columns]
            for row in rows:
                ident, code, limit, taken = (row[i] for i in indices)
                ident = clean_str(ident)
                if ident not in known or limit is None:
                    continue
                course = known[ident]
                if clean_str(code) != course["code"] or taken != course["enrolled"]:
                    raise ValueError("教学班课程编号或已选人数与原始清单不一致")
                if any(type(v) not in (int, float) or v < 0 or not float(v).is_integer()
                       for v in (limit, taken)):
                    raise ValueError("容量和已选人数必须是非负整数")
                if seen.setdefault(ident, int(limit)) != limit:
                    raise ValueError("同一教学班存在冲突的容量记录")
    finally:
        book.close()
    if not seen:
        raise ValueError("没有可匹配的容量记录，请检查学期、教学班号和表头")

    # 样本稀少的分组不外推。估算值不参与下一次估算。
    groups = defaultdict(list)

    def group(c):
        return c["category"], c["noticeType"]

    for ident, limit in seen.items():
        groups[group(known[ident])].append(limit)
    typical = {key: int(median(values) + 0.5) for key, values in groups.items() if len(values) >= 10}
    estimates = {c["id"]: typical[group(c)] for c in courses
                 if c["id"] not in seen and group(c) in typical}
    return {"reference": seen, "estimated": estimates}


def import_catalog(excel_path: Path, out_path: Path, term: str, capacity_path: Path | None = None) -> dict:
    header_row = detect_header_row(excel_path)
    df = pd.read_excel(excel_path, header=header_row)

    courses: list[dict] = []
    tab_counts: Counter[str] = Counter()
    campus_counts: Counter[str] = Counter()
    seen_ids: set[str] = set()

    for _, row in df.iterrows():
        notice_id = clean_str(row.get("通知单号"))
        code = clean_str(row.get("课程编码"))
        name = clean_str(row.get("课程名称"))
        if not notice_id or not code or not name or notice_id in seen_ids:
            continue
        seen_ids.add(notice_id)

        notice_type = clean_str(row.get("通知单类别"))
        category = clean_str(row.get("课程分类"))
        teacher = clean_str(row.get("授课教师"))
        open_class = clean_str(row.get("开课班级"))
        dept = clean_str(row.get("开课院系"))
        credit = safe_float(row.get("学分"), 0.0)
        enrolled = safe_int(row.get("上课人数"), 0)
        note = clean_str(row.get("备注"))
        lecture_h = safe_int(row.get("讲课学时"), 0)
        guide_h = safe_int(row.get("指导学时"), 0)

        raw_tp = clean_str(row.get("开课时间地点"))
        slots, place = parse_time_place(raw_tp)
        campus = campus_of(place) if place else ""

        # 学时拆分标记：仅当通知单类别为「指导」或仅有指导学时时标 '2'；普通为 'null'
        cfbs = "2" if (notice_type == "指导" or (guide_h > 0 and lecture_h == 0)) else "null"
        tab = assign_tab(category, notice_type, name)

        tab_counts[tab] += 1
        campus_counts[campus or "(待定/未映射)"] += 1

        courses.append(
            {
                "id": notice_id,
                "code": code,
                "name": name,
                "tab": tab,
                "category": category,
                "noticeType": notice_type,
                "dept": dept,
                "openClass": open_class,
                "credit": credit,
                "teacher": teacher,
                "slots": slots,
                "place": place,
                "campus": campus,
                "enrolled": enrolled,
                "cfbs": cfbs,
                "note": note,
            }
        )

    if not courses:
        raise ValueError('未找到有效课程，请检查通知单号、课程编码和课程名称列')
    payload = {
        "term": term,
        "count": len(courses),
        "courses": courses,
    }
    counts = {}
    if capacity_path:
        payload["capacity"] = capacity_snapshot(capacity_path, courses, term)
        counts = {source: len(values) for source, values in payload["capacity"].items()}
        counts["simulated"] = len(courses) - sum(counts.values())
    out_path.parent.mkdir(parents=True, exist_ok=True)
    out_path.write_text(json.dumps(payload, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")

    return {
        "term": term,
        "count": len(courses),
        "capacity": counts,
        "tabs": dict(tab_counts),
        "campuses": dict(campus_counts),
        "bytes": out_path.stat().st_size,
    }


def main() -> None:
    parser = argparse.ArgumentParser(description="导入湖南大学学期课程清单 Excel 为 catalog.json")
    parser.add_argument("excel", help="教务处课程清单 .xls / .xlsx 路径")
    parser.add_argument("--out", default="data/catalog.json", help="输出 JSON 路径")
    parser.add_argument("--term", default="2026-2027-2", help="学期标识")
    parser.add_argument("--capacity", type=Path, help="可选的按栏目分类汇总表（xlsx）")
    args = parser.parse_args()

    repo = Path(__file__).resolve().parent.parent
    out_path = Path(args.out)
    if not out_path.is_absolute():
        out_path = repo / out_path

    stats = import_catalog(Path(args.excel), out_path, args.term, args.capacity)
    print(json.dumps(stats, ensure_ascii=False, indent=2))


if __name__ == "__main__":
    main()
