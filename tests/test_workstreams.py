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

    def test_decisions_need_reasons(self):
        d = copy.deepcopy(DATA)
        task(d, "WS6-4")["decisions"][0]["why"] = ""
        self.assertTrue(any("WS6-4 needs 'decisions'" in e for e in self.errors(d)))

    def test_guide_fields_are_required(self):
        d = copy.deepcopy(DATA)
        del task(d, "WS2-1")["runs_on"]
        task(d, "WS2-1")["steps"] = ["only one"]
        errors = self.errors(d)
        self.assertTrue(any("WS2-1 is missing 'runs_on'" in e for e in errors))
        self.assertTrue(any("WS2-1 needs at least two" in e for e in errors))

    def test_task_id_matches_stream(self):
        d = copy.deepcopy(DATA)
        task(d, "WS4-2")["id"] = "WS5-9"
        self.assertTrue(any("WS5-9" in e for e in self.errors(d)))


class Plan(unittest.TestCase):
    def errors(self, data):
        return ws.check(data, SVG)

    def test_task_needs_a_phase_and_owner(self):
        d = copy.deepcopy(DATA)
        task(d, "WS2-1")["phase"] = "someday"
        task(d, "WS2-1")["owner"] = ""
        errors = self.errors(d)
        self.assertTrue(any("WS2-1 phase must be" in e for e in errors))
        self.assertTrue(any("WS2-1 needs an 'owner'" in e for e in errors))

    def test_no_task_waits_on_a_later_phase(self):
        d = copy.deepcopy(DATA)
        task(d, "WS5-2")["depends"].append("WS8-1")
        self.assertTrue(any("later phase" in e for e in self.errors(d)))

    def test_planning_doc_gates_exist(self):
        self.assertEqual([p["key"] for p in DATA["phases"]], ["setup", "core", "vision", "polish", "ship"])
        self.assertEqual(task(DATA, "WS8-5")["phase"], "core")

    def test_issue_body_shows_phase_and_owner(self):
        t = task(DATA, "WS5-1")
        body = ws.issue_body(stream(DATA, "WS5"), t, {}, phase=ws.phase_of(DATA, t))
        self.assertIn("**Phase:** Vision (hours 12 to 24)", body)
        self.assertIn("**Owner (planning doc):** Barha", body)

    def test_stale_single_valued_labels_are_replaced(self):
        old = ["size:S", "phase:core", "stream:blocks", "agent-ready:KitheK", "area:code", "human"]
        new = ["stream:blocks", "area:code", "size:M", "phase:vision"]
        self.assertEqual(ws.stale_labels(old, new), ["size:S", "phase:core"])


class Layout(unittest.TestCase):
    def test_current_tree_fits_the_structure(self):
        self.assertEqual(ws.check_layout(DATA), [])

    def test_most_specific_owner_wins(self):
        self.assertEqual(ws.owner_of("relay/package.json", DATA), "WS0")
        self.assertEqual(ws.owner_of("relay/src/server.mjs", DATA), "WS1")
        self.assertEqual(ws.owner_of("web/public/models/m.json", DATA), "WS2")
        self.assertEqual(ws.owner_of("web/src/robot/types.ts", DATA), "WS5")

    def test_stray_file_is_reported(self):
        with tempfile.TemporaryDirectory() as d:
            root = Path(d)
            (root / "web" / "src" / "stray").mkdir(parents=True)
            (root / "web" / "src" / "stray" / "x.ts").write_text("", encoding="utf-8")
            (root / "web" / "node_modules" / "pkg").mkdir(parents=True)
            (root / "web" / "node_modules" / "pkg" / "i.js").write_text("", encoding="utf-8")
            errors = ws.check_layout(DATA, root)
        self.assertEqual(len(errors), 1, errors)
        self.assertIn("web/src/stray/x.ts", errors[0])

    def test_a_path_has_one_owner(self):
        d = copy.deepcopy(DATA)
        stream(d, "WS3")["paths"].append("web/src/blocks/")
        self.assertTrue(any("owned by both" in e for e in ws.check_layout(d)))


class Output(unittest.TestCase):
    def test_doc_is_up_to_date(self):
        self.assertEqual((ROOT / "docs" / "workstreams.md").read_text(encoding="utf-8"), ws.render_md(DATA))

    def test_issue_body_links_dependencies(self):
        s = stream(DATA, "WS2")
        body = ws.issue_body(s, task(DATA, "WS2-2"), {"WS0-1": 3, "WS2-1": 7})
        self.assertIn("**Depends on:** #3 (WS0-1), #7 (WS2-1)", body)
        self.assertIn("stream:vision", body)
        self.assertIn("steps T4, R3", body)

    def test_issue_body_is_a_guide(self):
        body = ws.issue_body(stream(DATA, "WS6"), task(DATA, "WS6-2"), {"WS6-1": 19, "WS6-3": 21, "WS6-4": 22},
                             ws.unblocks(DATA)["WS6-2"])
        for heading in ("## Where this sits in the system", "## Implementation guide", "## Why it's built this way",
                        "## Files", "## Done when", "## How to test it"):
            self.assertIn(heading, body)
        self.assertIn("**Unblocks:** #21 (WS6-3), #22 (WS6-4)", body)
        self.assertIn("1. ", body)
        self.assertIn("- [ ] ", body)

    def test_task_paths_override_stream_paths(self):
        body = ws.issue_body(stream(DATA, "WS0"), task(DATA, "WS0-5"), {})
        self.assertIn("**Works in:** `.github/workflows/ci.yml`", body)

    def test_resync_keeps_ticked_boxes(self):
        new = "## Done when\n\n- [ ] A\n- [ ] B\n- [ ] C\n"
        old = "- [x] A\n- [ ] B\n- [x] removed item\n"
        self.assertEqual(ws.keep_ticks(new, old), "## Done when\n\n- [x] A\n- [ ] B\n- [ ] C\n")

    def test_human_tasks_say_so(self):
        body = ws.issue_body(stream(DATA, "WS7"), task(DATA, "WS7-1"), {})
        self.assertIn("the agent skips this", body)


if __name__ == "__main__":
    unittest.main()
