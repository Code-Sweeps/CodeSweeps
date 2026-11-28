"""Tests for tools/diagram.py. Run: python3 -m unittest discover -s tests"""

import struct
import sys
import tempfile
import unittest
import zlib
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT / "tools"))

import diagram  # noqa: E402

STYLE = diagram.load_style()
SVG = (ROOT / "architecture.svg").read_text(encoding="utf-8")
DOC = (ROOT / "OVERVIEW.md").read_text(encoding="utf-8")


def tiny_png(width=4, height=2) -> bytes:
    ihdr = struct.pack(">IIBBBBB", width, height, 8, 2, 0, 0, 0)
    raw = b"".join(b"\x00" + b"\xff\xff\xff" * width for _ in range(height))
    return (diagram.PNG_SIG + diagram._chunk(b"IHDR", ihdr) + diagram._chunk(b"IDAT", zlib.compress(raw))
            + diagram._chunk(b"IEND", b""))


class Base(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.dir = Path(self.tmp.name)

    def tearDown(self):
        self.tmp.cleanup()

    def write(self, name, text):
        p = self.dir / name
        p.write_text(text, encoding="utf-8", newline="\n")
        return p

    def svg_errors(self, text):
        return diagram.check_svg(self.write("a.svg", text), STYLE)

    def sync_errors(self, svg=SVG, doc=DOC):
        return diagram.check_sync(self.write("a.svg", svg), self.write("OVERVIEW.md", doc), STYLE)


class SvgRules(Base):
    def test_current_diagram_passes(self):
        self.assertEqual(self.svg_errors(SVG), [])

    def test_script_is_rejected(self):
        bad = SVG.replace("</svg>", "<script>alert(1)</script></svg>")
        self.assertTrue(any("not allowed" in e for e in self.svg_errors(bad)))

    def test_event_handler_is_rejected(self):
        bad = SVG.replace('<rect width="1920"', '<rect onclick="x()" width="1920"', 1)
        self.assertTrue(any("event handler" in e for e in self.svg_errors(bad)))

    def test_external_href_is_rejected(self):
        bad = SVG.replace("</defs>", '<linearGradient id="g" href="https://example.com/x.svg#g"/></defs>')
        self.assertTrue(any("links outside" in e for e in self.svg_errors(bad)))

    def test_color_outside_palette_is_rejected(self):
        bad = SVG.replace('fill="#C2410C"', 'fill="#FF00FF"', 1)
        self.assertTrue(any("#FF00FF" in e for e in self.svg_errors(bad)))

    def test_palette_is_case_insensitive(self):
        self.assertEqual(self.svg_errors(SVG.replace('fill="#C2410C"', 'fill="#c2410c"', 1)), [])

    def test_unknown_font_is_rejected(self):
        bad = SVG.replace("Inter, 'Helvetica Neue', Arial, sans-serif", "Comic Sans MS", 1)
        self.assertTrue(any("font-family" in e for e in self.svg_errors(bad)))

    def test_small_font_is_rejected(self):
        bad = SVG.replace('font-size="42"', 'font-size="9"', 1)
        self.assertTrue(any("below" in e for e in self.svg_errors(bad)))

    def test_style_attribute_is_rejected(self):
        bad = SVG.replace('<rect width="1920"', '<rect style="fill:red" width="1920"', 1)
        self.assertTrue(any("style=" in e for e in self.svg_errors(bad)))

    def test_wrong_viewbox_is_rejected(self):
        bad = SVG.replace('viewBox="0 0 1920 1080"', 'viewBox="0 0 1600 1200"', 1)
        self.assertTrue(any("viewBox" in e for e in self.svg_errors(bad)))

    def test_missing_title_is_rejected(self):
        start = SVG.index("<title")
        bad = SVG[:start] + SVG[SVG.index("</title>") + len("</title>"):]
        self.assertTrue(any("<title>" in e for e in self.svg_errors(bad)))

    def test_dangling_url_reference_is_rejected(self):
        bad = SVG.replace('marker-end="url(#ah-o)"', 'marker-end="url(#nope)"', 1)
        self.assertTrue(any("#nope" in e for e in self.svg_errors(bad)))

    def test_doctype_is_rejected(self):
        self.assertTrue(self.svg_errors('<!DOCTYPE svg [<!ENTITY x "y">]>' + SVG))

    def test_broken_xml_is_reported(self):
        self.assertTrue(any("well-formed" in e for e in self.svg_errors(SVG.replace("</svg>", ""))))


class DocSync(Base):
    def test_current_diagram_and_doc_agree(self):
        self.assertEqual(self.sync_errors(), [])

    def test_step_missing_from_diagram(self):
        bad = SVG.replace(">T4<", ">TX<", 1)
        self.assertTrue(any("T4" in e and "not in the diagram" in e for e in self.sync_errors(svg=bad)))

    def test_step_missing_from_doc(self):
        bad = DOC.replace("| T5 |", "| T9 |", 1)
        errors = self.sync_errors(doc=bad)
        self.assertTrue(any("T5" in e and "not in OVERVIEW.md" in e for e in errors))
        self.assertTrue(any("T9" in e and "not in the diagram" in e for e in errors))

    def test_duplicate_step_label(self):
        bad = SVG.replace(">T4<", ">T3<", 1)
        self.assertTrue(any("T3 is labelled 2 times" in e for e in self.sync_errors(svg=bad)))

    def test_privacy_claim_must_be_in_doc(self):
        bad = SVG.replace("Camera frames are processed locally.", "Camera frames are uploaded to the cloud.")
        self.assertTrue(any("Privacy section" in e for e in self.sync_errors(svg=bad)))


class Png(Base):
    def test_stamp_round_trip(self):
        stamped = diagram.stamp_png(tiny_png(), "Source-SHA256", "abc")
        restamped = diagram.stamp_png(stamped, "Source-SHA256", "def")
        p = self.dir / "x.png"
        p.write_bytes(restamped)
        width, height, text = diagram.png_info(p)
        self.assertEqual((width, height, text), (4, 2, {"Source-SHA256": "def"}))

    def test_fresh_png_passes_and_stale_png_fails(self):
        svg = self.write("a.svg", SVG)
        png = self.dir / "a.png"
        png.write_bytes(diagram.stamp_png(tiny_png(3840, 2160), diagram.STAMP_KEY, diagram.svg_digest(svg)))
        self.assertEqual(diagram.check_png(svg, png, STYLE), [])
        self.write("a.svg", SVG.replace("Student", "Pupil"))
        self.assertTrue(any("not rendered from the current" in e for e in diagram.check_png(svg, png, STYLE)))

    def test_digest_ignores_line_endings(self):
        lf = self.write("lf.svg", SVG)
        crlf = self.dir / "crlf.svg"
        crlf.write_bytes(SVG.replace("\n", "\r\n").encode("utf-8"))
        self.assertEqual(diagram.svg_digest(lf), diagram.svg_digest(crlf))

    def test_wrong_size_fails(self):
        svg = self.write("a.svg", SVG)
        png = self.dir / "a.png"
        png.write_bytes(diagram.stamp_png(tiny_png(1920, 1080), diagram.STAMP_KEY, diagram.svg_digest(svg)))
        self.assertTrue(any("3840x2160" in e for e in diagram.check_png(svg, png, STYLE)))

    def test_missing_png_fails(self):
        self.assertTrue(any("missing" in e for e in diagram.check_png(self.write("a.svg", SVG), self.dir / "no.png", STYLE)))


class Links(Base):
    def test_missing_file_and_anchor(self):
        self.write("a.md", "# Title\n\n## Real heading\n\n[ok](#real-heading) [bad](#nope) "
                           "![img](missing.png) [web](https://example.com)\n```\n[ignored](gone.md)\n```\n")
        errors = diagram.check_links(self.dir)
        self.assertEqual(len(errors), 2, errors)
        self.assertTrue(any("#nope" in e for e in errors))
        self.assertTrue(any("missing.png" in e for e in errors))

    def test_overview_anchor_resolves(self):
        self.write("OVERVIEW.md", DOC)
        (self.dir / "architecture.png").write_bytes(tiny_png())
        self.assertEqual(diagram.check_links(self.dir), [])


if __name__ == "__main__":
    unittest.main()
