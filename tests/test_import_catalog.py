import importlib.util
import json
import unittest
import tempfile
from openpyxl import Workbook
from pathlib import Path

script = Path(__file__).resolve().parents[1] / "scripts" / "import-catalog.py"
spec = importlib.util.spec_from_file_location("import_catalog", script)
catalog = importlib.util.module_from_spec(spec)
spec.loader.exec_module(catalog)


class ImportCalendar(unittest.TestCase):
    def test_invalid_ranges(self):
        for weeks in ['0', '0-2单', '3-1', '1-54', '1,abc']:
            with self.assertRaises(ValueError):
                catalog.parse_weeks(weeks)
        for periods in ['0', '00', '13', '0113', '101']:
            with self.assertRaises(ValueError):
                catalog.parse_periods(periods)
        self.assertEqual(catalog.parse_weeks('53'), [53])
        self.assertEqual(catalog.parse_periods('0112'), [1, 12])

    def test_parity(self):
        for text, expected in [
            ("1-8双", [2, 4, 6, 8]),
            ("2-8单", [3, 5, 7]),
            ("2-8双", [2, 4, 6, 8]),
            ("1-5单，6、8", [1, 3, 5, 6, 8]),
            ("1-1双", []),
        ]:
            with self.subTest(text=text):
                self.assertEqual(catalog.parse_weeks(text), expected)

    def test_time_and_place(self):
        slots, place = catalog.parse_time_place("研D204 周三第091011节第(1-6双)周")
        self.assertEqual(place, "研D204")
        self.assertEqual(slots, [
            {"day": 3, "period": p, "weeks": [2, 4, 6]} for p in [9, 10, 11]
        ])

    def test_import_catalog_emits_only_used_fields(self):
        with tempfile.TemporaryDirectory() as root:
            src, out = Path(root) / "raw.xlsx", Path(root) / "out.json"
            book = Workbook()
            ws = book.active
            ws.append(["2026-2027-2 学期课程清单"])
            ws.append(["通知单号", "课程编码", "课程名称", "通知单类别", "课程分类", "授课教师", "开课班级", "开课院系", "学分", "上课人数", "讲课学时", "指导学时", "开课时间地点", "备注"])
            ws.append(["N1", "C1", "示例课", "正常", "专业核心", "教师甲", "计科2401班", "计科院", 3, 40, 48, 0, "研D204 周二第0102节第(1-16)周", ""])
            book.save(src)
            book.close()
            stats = catalog.import_catalog(src, out, "2026-2027-2")
            self.assertEqual(stats["count"], 1)
            payload = json.loads(out.read_text(encoding="utf-8"))
            self.assertEqual(set(payload.keys()), {"term", "courses"})
            self.assertNotIn("dept", payload["courses"][0])
            self.assertNotIn("cfbs", payload["courses"][0])
            self.assertEqual(payload["courses"][0]["campus"], "南校区")


class CapacitySnapshot(unittest.TestCase):
    def setUp(self):
        folder = tempfile.TemporaryDirectory()
        self.addCleanup(folder.cleanup)
        self.path = Path(folder.name) / "sample.xlsx"
        self.courses = [
            dict(id=f"T{i}", code="T", enrolled=10, category="专业基础", noticeType="正常")
            for i in range(12)
        ]
        self.courses[-1]["noticeType"] = "体育课"

    def load(self, rows, term="2026-2027-2"):
        book = Workbook()
        ws = book.active
        ws.append(["学期 2026-2027-2"])
        ws.append(["教学班号", "课程编号", "容量人数", "已选人数", "备注"])
        for row in rows:
            ws.append(row)
        book.save(self.path)
        book.close()
        return catalog.capacity_snapshot(self.path, self.courses, term)

    def test_snapshot_and_median(self):
        rows = [[f"T{i}", "T", i*10, 10, "不导入"] for i in range(10)]
        result = self.load(rows + rows[:2] + [["T10", "T", None, 10]])
        self.assertEqual(result["reference"], {f"T{i}": i*10 for i in range(10)})
        self.assertEqual(result["estimated"], {"T10": 45})
        self.assertEqual(self.load(rows[:9] * 2)["estimated"], {})

    def test_conflicts_and_invalid_data(self):
        valid = ["T1", "T", 30, 10]
        for bad in [["T1", "T", 31, 10], ["T1", "T", 30, 11], ["T1", "X", 30, 10],
                    ["T2", "T", -1, 10], ["T2", "T", 10.5, 10]]:
            with self.subTest(row=bad), self.assertRaises(ValueError):
                self.load([valid, bad])
        with self.assertRaises(ValueError):
            self.load([valid], "2027-2028-1")
        with self.assertRaises(ValueError):
            self.load([["UNKNOWN", "T", 30, 10]])
