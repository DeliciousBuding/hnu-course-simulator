import json
import runpy
import tempfile
import unittest
from pathlib import Path

attach = runpy.run_path(str(Path(__file__).resolve().parents[1] / "scripts" / "attach-curriculum.py"))["attach"]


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
