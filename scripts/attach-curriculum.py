"""用私有的培养方案文本和专项清单补充学期数据，不修改原始教学班。"""
from collections import defaultdict
import argparse
import json
import re
import unicodedata
from pathlib import Path


def normalize(value):
    return re.sub(r"\s+", "", unicodedata.normalize("NFKC", value).upper())


def attach(data, folder):
    rules = json.loads((folder / "special.json").read_text(encoding="utf-8-sig"))
    if rules.pop("term") != data["term"]:
        raise ValueError("专项清单学期不符")
    codes = {row["code"] for row in data["courses"]}
    special = {}
    for kind in ("history", "ideology", "language", "foreign", "second"):
        keys = {normalize(code) for code in rules.get(kind, [])}
        for code in codes:
            if normalize(code) in keys:
                special[code] = kind
    plans = {}
    for path in sorted(folder.glob("*.txt")):
        if not re.fullmatch(r".+\d{2}", path.stem):
            raise ValueError(f"文件名应为专业简称和两位年级：{path.name}")
        text = path.read_text(encoding="utf-8-sig")
        # PDF 表格有时在课号内部插入空格；不能跨行拼接学期、序号和课号。
        text = re.sub(r"(?<=\d)[ \t]+(?=[A-Z]{2}\d{2}|[ⅠⅡⅢⅣⅤⅥⅦⅧ])", "", text)
        tokens = set(re.findall(r"[A-Z][A-Z0-9]+", unicodedata.normalize("NFKC", text).upper()))
        matched = sorted(code for code in codes if normalize(code) in tokens)
        if not matched:
            raise ValueError(f"培养方案未匹配任何课号：{path.name}")
        plans[path.stem] = matched
    data["curriculum"] = {"plans": plans, "special": dict(sorted(special.items()))}


def attach_tables(data, source, summary):
    import pandas as pd
    from openpyxl import load_workbook

    courses = {c["id"]: c for c in data["courses"]}
    raw = pd.read_excel(source, header=None, dtype=str, keep_default_na=False)
    if data["term"] not in raw.iloc[0, 0]:
        raise ValueError("原始清单学期不符")
    details = {}
    fields = {str(label).strip(): i for i, label in enumerate(raw.iloc[1])}
    for i, row in enumerate(raw.iloc[2:].itertuples(index=False, name=None), start=3):
        ident, code, name, audience, exam = (
            row[fields[key]].strip() for key in ("通知单号", "课程编码", "课程名称", "开课班级", "考核方式")
        )
        if not ident:
            continue
        c = courses.get(ident)
        if not c or (code, name, audience) != (c["code"], c["name"], c["openClass"]):
            raise ValueError(f"原始清单第 {i} 行与教学班不一致")
        details[ident] = {"exam": exam} if exam in ("考试", "考查") else {}
    if details.keys() != courses.keys():
        raise ValueError("原始清单缺少教学班")

    book = load_workbook(summary, read_only=True, data_only=True)
    try:
        def records(prefix):
            sheet, = [w for w in book if w.title.startswith(prefix)]
            if data["term"] not in str(sheet.cell(1, 1).value):
                raise ValueError(f"{prefix}学期不符")
            return sheet.iter_rows(min_row=3, values_only=True)

        # 课号、年级、面向专业同时匹配，避免同名课堂或开课院系误判。
        roster = defaultdict(set)
        for row in records("班级课表全量"):
            if row[17] in ("必修", "选修", "选择性必修"):
                roster[(row[5], str(row[2]), row[3])].add(row[17])
        seen = set()
        for r in records("全校教学班总表"):
            c = courses.get(r[7])
            if not c:
                continue
            if c["code"] != r[3] or re.sub(r"[\[\] ]", "", r[24] or "") != c["openClass"]:
                raise ValueError("汇总表课号或开课对象不一致")
            info = details[c["id"]]
            if c["id"] in seen:
                if info.get("attribute") and r[9] != info["attribute"]:
                    raise ValueError("同一教学班的课程属性存在冲突")
                continue
            seen.add(c["id"])
            if r[9] not in ("必修", "选修", "选择性必修"):
                continue
            info["attribute"] = r[9]
            audiences = [roster.get((c["code"], year, major), set())
                         for year in str(r[25] or "").split("/")
                         for major in str(r[26] or "").split("；")]
            if r[25] and r[26] and all(values == {r[9]} for values in audiences):
                info["verified"] = True

        modules = {"2024": {}, "2020": {}}
        for sheet in book:
            version = "2024" if sheet.title.startswith("通识-") else "2020" if sheet.title.startswith("2020模块-") else None
            if not version:
                continue
            for r in records(sheet.title):
                if not r[3] or not r[1]:
                    continue
                if modules[version].setdefault(r[3], r[1]) != r[1]:
                    raise ValueError("通识课程对应多个模块，请核对清单")
        for c in courses.values():
            if c["category"] == "通识选修":
                for version, mapping in modules.items():
                    if c["code"] in mapping:
                        details[c["id"]][version] = mapping[c["code"]]
        for r in records("体育课程"):
            if r[7] in details and r[3] == courses[r[7]]["code"]:
                sport = r[1].split("·")[-1].strip()
                if re.fullmatch(r"[\u4e00-\u9fffⅠⅡⅢⅣ（）()L]{1,24}", sport):
                    details[r[7]]["sport"] = sport
    finally:
        book.close()
    data["teaching"] = details


def attach_review(data, path):
    """只附加已核对的展示信息，不改学期课表、资格或学分。"""
    review = json.loads(path.read_text(encoding="utf-8"))
    if review["term"] != data["term"]:
        raise ValueError("复核索引学期不符")
    scheduled = defaultdict(set)
    for course in data["courses"]:
        for group in re.split(r"[,，、;；]", course["openClass"]):
            match = re.fullmatch(r"(.+?\d\d)\d\d(?:[-~至—]\d{4})?班?", group.strip())
            if match:
                scheduled[match[1]].add(course["code"])
    result = {}
    for group, entries in review["groups"].items():
        result[group] = {}
        for code, item in entries.items():
            semester = item.get("semester")
            version = item["version"]
            category = item["category"]
            if (code not in scheduled[group] or type(version) is not int or not 2000 <= version <= 2099
                    or (semester is not None and (type(semester) is not int or not 1 <= semester <= 12))
                    or category not in {"通识必修", "专业基础", "学门核心", "学类核心", "专业核心",
                                        "专业选修", "个性培养", "实践环节", "其他实践"}):
                raise ValueError("复核记录与本学期开课范围不符")
            kind = "series" if item.get("series") else "alias" if item.get("alias") else ""
            result[group][code] = [version, category, semester, kind]
    data["curriculum"]["reviewed"] = result


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("catalog", type=Path)
    parser.add_argument("folder", type=Path)
    parser.add_argument("output", type=Path)
    parser.add_argument("--source", type=Path, help="原始课程清单 xls")
    parser.add_argument("--summary", type=Path, help="分类汇总表 xlsx")
    parser.add_argument("--reviewed", type=Path, help="可选，已复核并匹配到学期的方案索引")
    args = parser.parse_args()
    if bool(args.source) != bool(args.summary):
        parser.error("--source 和 --summary 需要同时提供")
    if args.output.resolve() in {f.resolve() for f in (args.catalog, args.source, args.summary, args.reviewed) if f}:
        parser.error("请保留原始课表，另选输出文件")
    data = json.loads(args.catalog.read_text(encoding="utf-8"))
    attach(data, args.folder)
    if args.source:
        attach_tables(data, args.source, args.summary)
    if args.reviewed:
        attach_review(data, args.reviewed)
    args.output.write_text(json.dumps(data, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
    print("方案数", len(data["curriculum"]["plans"]), "专项课号", len(data["curriculum"]["special"]))
