"""用私有的培养方案文本和专项清单补充学期数据，不修改原始教学班。"""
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


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("catalog", type=Path)
    parser.add_argument("folder", type=Path)
    parser.add_argument("output", type=Path)
    args = parser.parse_args()
    if args.catalog.resolve() == args.output.resolve():
        parser.error("请保留原始课表，另选输出文件")
    data = json.loads(args.catalog.read_text(encoding="utf-8"))
    attach(data, args.folder)
    args.output.write_text(json.dumps(data, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
    print("方案数", len(data["curriculum"]["plans"]), "专项课号", len(data["curriculum"]["special"]))
