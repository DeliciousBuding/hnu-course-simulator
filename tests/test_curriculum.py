import json
import runpy
import tempfile
import unittest
from openpyxl import Workbook
from pathlib import Path

module = runpy.run_path(str(Path(__file__).resolve().parents[1] / "scripts" / "attach-curriculum.py"))
attach = module["attach"]


class Curriculum(unittest.TestCase):
    def test_codes_from_text_and_special_lists(self):
        with tempfile.TemporaryDirectory() as root:
            folder = Path(root)
            data = {"term": "demo", "courses": [{"code": c} for c in ("AB010CD24", "EF24Ⅱ", "GH24", "X001")]}
            (folder / "示例24.txt").write_text("AB010 CD24\nEF24 Ⅱ\nGH24Ⅲ\nX0012", encoding="utf8")
            (folder / "special.json").write_text(json.dumps({
                "term": "demo", "language": ["EF24II", "OTHER"], "foreign": ["EF24II"]
            }), encoding="utf8")
            attach(data, folder)
            self.assertEqual(data["curriculum"]["plans"]["示例24"], ["AB010CD24", "EF24Ⅱ"])
            self.assertEqual(data["curriculum"]["special"], {"EF24Ⅱ": "foreign"})
            with self.assertRaises(ValueError):
                attach({"term": "other", "courses": []}, folder)

    def test_excel_attributes_and_both_module_editions(self):
        with tempfile.TemporaryDirectory() as root:
            raw, summary = Path(root)/"source.xlsx", Path(root)/"summary.xlsx"
            book = Workbook()
            sheet = book.active
            sheet.append(["demo"])
            sheet.append(["通知单号", "课程编码", "开课班级", "课程名称", "考核方式"])
            sheet.append(["S1", "S", "甲2401班", " 示例一", "考试"])
            sheet.append(["T1", "T", "教学班", "示例二", "考查"])
            book.save(raw)
            book = Workbook()
            def table(name, row):
                tab = book.create_sheet(name)
                tab.append(["demo"])
                tab.append(["表头"])
                tab.append(row)
                return tab
            table("班级课表全量", [None,None,"2024","甲专业",None,"S"]+[None]*11+["必修"])
            row = [None]*27
            row[3], row[7], row[9] = "S", "S1", "必修"
            row[24:] = ["甲2401班","2024","甲专业"]
            sections = table("全校教学班总表", row)
            table("通识-模块一", [None,"新模块",None,"T"])
            table("2020模块-模块二", [None,"旧模块",None,"T"])
            table("体育课程", [None,"体育必修 · 排球",None,"V",None,None,None,"V1"])
            book.save(summary)
            data = {"term":"demo","courses":[
                dict(id="S1", code="S", category="专业选修", name="示例一", openClass="甲2401班"),
                dict(id="T1", code="T", category="通识选修", name="示例二", openClass="教学班")
            ]}
            module["attach_tables"](data, raw, summary)
            self.assertEqual(data["teaching"]["S1"],dict(exam="考试", attribute="必修", verified=True))
            self.assertEqual(data["teaching"]["T1"],{"exam":"考查","2024":"新模块","2020":"旧模块"})
            row[9] = "选修"
            sections.append(row)
            book.save(summary)
            with self.assertRaises(ValueError):
                module["attach_tables"](data, raw, summary)

    def test_review_requires_current_cohort_and_keeps_credits(self):
        with tempfile.TemporaryDirectory() as root:
            path = Path(root) / "index.json"
            item = {"version": 2020, "category": "通识必修", "semester": None, "series": True, "credits": 2}
            data = {"term": "abc", "courses": [{"code": "X", "openClass": "甲2301-2303班", "credit": 0.25}], "curriculum": {}}
            for term, group in [("xyz", "甲23"), ("abc", "甲24"), ("abc", "甲23")]:
                path.write_text(json.dumps({"term": term, "groups": {group: {"X": item}}}), encoding="utf8")
                if term != "abc" or group != "甲23":
                    with self.assertRaises(ValueError):
                        module["attach_review"](data, path)
                    continue
                module["attach_review"](data, path)
                self.assertEqual(data["courses"][0]["credit"], 0.25)
                self.assertEqual(data["curriculum"]["reviewed"][group]["X"], [2020, "通识必修", None, "series"])
