"""Tests for tools/workstreams.py. Run: python3 -m unittest discover -s tests"""

import copy
import sys
import tempfile
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT / "tools"))

import workstreams as ws  # noqa: E402

DATA = ws.load()
SVG = ROOT / "architecture.svg"


def stream(data, sid):
    return next(s for s in data["streams"] if s["id"] == sid)


def task(data, tid):
    return next(t for _, t in ws.tasks(data) if t["id"] == tid)


class Check(unittest.TestCase):
    def errors(self, data, svg_text=None):
        if svg_text is None:
            return ws.check(data, SVG)
        with tempfile.TemporaryDirectory() as d:
            p = Path(d) / "a.svg"
            p.write_text(svg_text, encoding="utf-8")
            return ws.check(data, p)

    def test_current_breakdown_passes(self):
        self.assertEqual(self.errors(DATA), [])

    def test_every_diagram_step_needs_an_owner(self):
        d = copy.deepcopy(DATA)
        stream(d, "WS6")["diagram"]["steps"].remove("R5")
        self.assertIn("diagram step R5 is not owned by any workstream", self.errors(d))

    def test_a_step_has_one_owner(self):
        d = copy.deepcopy(DATA)
        stream(d, "WS5")["diagram"]["steps"].append("R5")
        self.assertTrue(any("owned by both" in e for e in self.errors(d)))

    def test_owned_component_must_be_in_the_diagram(self):
        d = copy.deepcopy(DATA)
        stream(d, "WS6")["diagram"]["components"].append("Lidar")
        self.assertTrue(any("'Lidar'" in e for e in self.errors(d)))

    def test_renaming_in_the_diagram_breaks_the_breakdown(self):
        svg = SVG.read_text(encoding="utf-8").replace(">ESP32<", ">Bridge board<")
        self.assertTrue(any("'ESP32'" in e for e in self.errors(DATA, svg)))

    def test_wrapped_label_is_found(self):
        # "Phone" and "camera" are separate <text> lines in the diagram.
        self.assertIn("Phone camera", stream(DATA, "WS1")["diagram"]["components"])
        self.assertEqual(self.errors(DATA), [])

    def test_unknown_dependency(self):
        d = copy.deepcopy(DATA)
        task(d, "WS2-2")["depends"].append("WS9-9")
        self.assertTrue(any("WS9-9" in e for e in self.errors(d)))

    def test_dependency_cycle(self):
        d = copy.deepcopy(DATA)
        task(d, "WS0-1")["depends"].append("WS0-3")
        self.assertTrue(any("cycle" in e for e in self.errors(d)))

    def test_task_needs_done_when(self):
        d = copy.deepcopy(DATA)
        task(d, "WS4-2")["done_when"] = []
        self.assertTrue(any("WS4-2 needs at least one" in e for e in self.errors(d)))

    def test_task_id_matches_stream(self):
        d = copy.deepcopy(DATA)
        task(d, "WS4-2")["id"] = "WS5-9"
        self.assertTrue(any("WS5-9" in e for e in self.errors(d)))


class Output(unittest.TestCase):
    def test_doc_is_up_to_date(self):
        self.assertEqual((ROOT / "docs" / "workstreams.md").read_text(encoding="utf-8"), ws.render_md(DATA))

    def test_issue_body_links_dependencies(self):
        s = stream(DATA, "WS2")
        body = ws.issue_body(s, task(DATA, "WS2-2"), {"WS0-1": 3, "WS2-1": 7})
        self.assertIn("**Depends on:** #3, #7", body)
        self.assertIn("stream:vision", body)
        self.assertIn("steps T4, R3", body)

    def test_human_tasks_say_so(self):
        body = ws.issue_body(stream(DATA, "WS7"), task(DATA, "WS7-1"), {})
        self.assertIn("the agent skips this", body)


if __name__ == "__main__":
    unittest.main()
