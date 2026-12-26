import importlib.util
import unittest
from pathlib import Path

script = Path(__file__).resolve().parents[1] / "scripts" / "import-catalog.py"
spec = importlib.util.spec_from_file_location("import_catalog", script)
catalog = importlib.util.module_from_spec(spec)
spec.loader.exec_module(catalog)


class ImportCalendar(unittest.TestCase):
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
