"""Check and render the architecture diagram. Python standard library only.

    python3 tools/diagram.py check            all checks CI runs (SVG rules, doc sync, PNG, links)
    python3 tools/diagram.py render           architecture.svg -> architecture.png (needs rsvg-convert)
    python3 tools/diagram.py render --svg X --out Y --scale 1 --no-stamp
                                              render any SVG, e.g. a preview for the reviewer

`architecture.svg` is the source. `architecture.png` is generated from it; the PNG carries the
SHA-256 of the SVG it came from (a PNG tEXt chunk), so CI can tell when it is stale without
comparing pixels. Style rules live in tools/diagram_style.json.
"""

from __future__ import annotations

import argparse
import hashlib
import json
import os
import re
import shutil
import struct
import subprocess
import sys
import tempfile
import xml.etree.ElementTree as ET
import zlib
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
STYLE = ROOT / "tools" / "diagram_style.json"
NS = "{http://www.w3.org/2000/svg}"
XLINK = "{http://www.w3.org/1999/xlink}"
STAMP_KEY = "Source-SHA256"
PNG_SIG = b"\x89PNG\r\n\x1a\n"

# Elements and attributes that could run code, load outside files or hide styling from the checks.
FORBIDDEN_TAGS = {"script", "foreignObject", "image", "iframe", "style", "use", "a", "animate", "set"}
COLOR_ATTRS = ("fill", "stroke", "stop-color", "flood-color", "lighting-color", "color")
STEP_RE = re.compile(r"[TR][0-9]+")


def load_style(path: Path = STYLE) -> dict:
    return json.loads(path.read_text(encoding="utf-8"))


def svg_digest(svg: Path) -> str:
    """SHA-256 of the SVG with line endings normalised, so Windows checkouts hash the same."""
    return hashlib.sha256(svg.read_bytes().replace(b"\r\n", b"\n")).hexdigest()


# ---------- PNG chunks ----------

def png_chunks(data: bytes):
    if not data.startswith(PNG_SIG):
        raise ValueError("not a PNG file")
    i = len(PNG_SIG)
    while i < len(data):
        (length,) = struct.unpack(">I", data[i:i + 4])
        kind = data[i + 4:i + 8]
        yield kind, data[i + 8:i + 8 + length], i
        i += 12 + length


def png_info(path: Path) -> tuple[int, int, dict[str, str]]:
    data = path.read_bytes()
    width = height = 0
    text: dict[str, str] = {}
    for kind, body, _ in png_chunks(data):
        if kind == b"IHDR":
            width, height = struct.unpack(">II", body[:8])
        elif kind == b"tEXt" and b"\x00" in body:
            key, value = body.split(b"\x00", 1)
            text[key.decode("latin-1")] = value.decode("latin-1")
    return width, height, text


def stamp_png(data: bytes, key: str, value: str) -> bytes:
    """Return the PNG with a tEXt chunk added right after IHDR (replacing any with the same key)."""
    out = bytearray(PNG_SIG)
    for kind, body, _ in png_chunks(data):
        if kind == b"tEXt" and body.split(b"\x00", 1)[0] == key.encode("latin-1"):
            continue
        out += _chunk(kind, body)
        if kind == b"IHDR":
            out += _chunk(b"tEXt", key.encode("latin-1") + b"\x00" + value.encode("latin-1"))
    return bytes(out)


def _chunk(kind: bytes, body: bytes) -> bytes:
    return struct.pack(">I", len(body)) + kind + body + struct.pack(">I", zlib.crc32(kind + body) & 0xFFFFFFFF)


# ---------- SVG rules ----------

def _describe(el: ET.Element) -> str:
    tag = el.tag.replace(NS, "")
    text = "".join(el.itertext()).strip()
    hint = el.get("id") or (text[:40] if text else "")
    return f"<{tag}{' ' + repr(hint) if hint else ''}>"


def _texts(root: ET.Element) -> list[str]:
    return [" ".join("".join(t.itertext()).split()) for t in root.iter(NS + "text")]


def check_svg(svg: Path, style: dict) -> list[str]:
    errors: list[str] = []
    raw = svg.read_text(encoding="utf-8")
    if "<!DOCTYPE" in raw or "<!ENTITY" in raw:
        return ["DOCTYPE and ENTITY declarations are not allowed"]
    try:
        root = ET.fromstring(raw)
    except ET.ParseError as e:
        return [f"not well-formed XML: {e}"]

    if root.tag != NS + "svg":
        errors.append("root element must be <svg> in the SVG namespace")
    vb = [float(x) for x in (root.get("viewBox") or "").split()]
    want = [float(x) for x in style["viewBox"]]
    if vb != want:
        errors.append(f"viewBox must be {' '.join(str(int(x)) for x in want)} (16:9 slide), got {root.get('viewBox')!r}")
    if root.get("width") != str(int(want[2])) or root.get("height") != str(int(want[3])):
        errors.append(f"width/height must be {int(want[2])}/{int(want[3])}")

    # Accessibility: role="img", aria-labelledby naming a non-empty <title> and <desc>.
    ids = {el.get("id"): el for el in root.iter() if el.get("id")}
    if root.get("role") != "img":
        errors.append('<svg> needs role="img"')
    labelled = (root.get("aria-labelledby") or "").split()
    for tag in ("title", "desc"):
        el = root.find(NS + tag)
        if el is None or not (el.text or "").strip():
            errors.append(f"<svg> needs a non-empty <{tag}> as a direct child")
        elif el.get("id") not in labelled:
            errors.append(f'aria-labelledby on <svg> must include the id of <{tag}>')

    palette = {c.upper() for c in style["palette"]}
    fonts = set(style["fonts"])
    for el in root.iter():
        tag = el.tag.replace(NS, "")
        if tag in FORBIDDEN_TAGS:
            errors.append(f"{_describe(el)} is not allowed (no scripts, embedded HTML, images, CSS or links)")
        for name, value in el.attrib.items():
            local = name.replace(XLINK, "")
            if local.lower().startswith("on"):
                errors.append(f"{_describe(el)} has event handler {local!r}")
            if local == "style":
                errors.append(f"{_describe(el)} uses style=; set presentation attributes instead")
            if local == "href" and not value.startswith("#"):
                errors.append(f"{_describe(el)} links outside the file: {value!r}")
            for ref in re.findall(r"url\(([^)]*)\)", value):
                ref = ref.strip("'\" ")
                if not ref.startswith("#") or ref[1:] not in ids:
                    errors.append(f"{_describe(el)} {local}= refers to {ref!r}, which is not an id in this file")
        for attr in COLOR_ATTRS:
            value = el.get(attr)
            if value is None or value == "none" or value.startswith("url("):
                continue
            if value.upper() not in palette:
                errors.append(f"{_describe(el)} {attr}={value!r} is not in the palette (tools/diagram_style.json)")
        family = el.get("font-family")
        if family is not None and family not in fonts:
            errors.append(f"{_describe(el)} font-family {family!r} is not one of the allowed font stacks")
        size = el.get("font-size")
        if size is not None:
            try:
                if float(size) < style["min_font_size"]:
                    errors.append(f"{_describe(el)} font-size {size} is below {style['min_font_size']} (unreadable on a slide)")
            except ValueError:
                errors.append(f"{_describe(el)} font-size {size!r} must be a plain number")
    return errors


# ---------- Diagram and doc stay in sync ----------

def _section(md: str, heading: str) -> str:
    m = re.search(rf"^##\s+{re.escape(heading)}\s*$(.*?)(?=^##\s|\Z)", md, re.M | re.S)
    return m.group(1) if m else ""


def _plain(s: str) -> str:
    return " ".join(re.sub(r"[*_`]", "", s).split())


def check_sync(svg: Path, doc: Path, style: dict) -> list[str]:
    errors: list[str] = []
    try:
        texts = _texts(ET.fromstring(svg.read_text(encoding="utf-8")))
    except ET.ParseError:
        return []  # reported by check_svg
    md = doc.read_text(encoding="utf-8")

    svg_steps = [t for t in texts if STEP_RE.fullmatch(t)]
    doc_steps = re.findall(r"^\|\s*([TR][0-9]+)\s*\|", md, re.M)
    for step in sorted(set(svg_steps)):
        if svg_steps.count(step) > 1:
            errors.append(f"step {step} is labelled {svg_steps.count(step)} times in the diagram")
    for step in sorted(set(doc_steps) - set(svg_steps)):
        errors.append(f"step {step} is in {doc.name}'s flow tables but not in the diagram")
    for step in sorted(set(svg_steps) - set(doc_steps)):
        errors.append(f"step {step} is in the diagram but not in {doc.name}'s flow tables")

    # The diagram's privacy claims must be stated word for word in the doc's Privacy section.
    heading = style.get("privacy_heading")
    if heading:
        if heading not in texts:
            errors.append(f"the diagram has no {heading!r} block")
        else:
            section = _plain(_section(md, style["doc_privacy_section"]))
            if not section:
                errors.append(f"{doc.name} has no '## {style['doc_privacy_section']}' section")
            for claim in texts[texts.index(heading) + 1:]:
                if _plain(claim) not in section:
                    errors.append(f"diagram privacy text {claim!r} is not in {doc.name}'s Privacy section")
    return errors


def check_png(svg: Path, png: Path, style: dict) -> list[str]:
    if not png.exists():
        return [f"{png.name} is missing; run `python3 tools/diagram.py render` or comment /render on the PR"]
    try:
        width, height, text = png_info(png)
    except (ValueError, struct.error) as e:
        return [f"{png.name} is not a valid PNG: {e}"]
    errors = []
    w, h = (int(style["viewBox"][2] * style["png_scale"]), int(style["viewBox"][3] * style["png_scale"]))
    if (width, height) != (w, h):
        errors.append(f"{png.name} is {width}x{height}; it must be {w}x{h}")
    if text.get(STAMP_KEY) != svg_digest(svg):
        errors.append(f"{png.name} was not rendered from the current {svg.name}; run "
                      "`python3 tools/diagram.py render` or comment /render on the PR")
    return errors


# ---------- Markdown links ----------

def _slug(heading: str) -> str:
    s = re.sub(r"[*_`\[\]()]", "", heading).strip().lower()
    s = re.sub(r"[^\w\- ]", "", s)
    return s.replace(" ", "-")


def check_links(root: Path) -> list[str]:
    errors = []
    mds = [p for p in root.rglob("*.md") if ".git" not in p.parts and "node_modules" not in p.parts]
    anchors = {}
    for md in mds:
        body = re.sub(r"```.*?```", "", md.read_text(encoding="utf-8"), flags=re.S)
        anchors[md.resolve()] = {_slug(h) for h in re.findall(r"^#{1,6}\s+(.+?)\s*#*\s*$", body, re.M)}
    for md in mds:
        body = re.sub(r"```.*?```", "", md.read_text(encoding="utf-8"), flags=re.S)
        for target in re.findall(r"!?\[[^\]]*\]\(\s*<?([^)\s>]+)>?(?:\s+\"[^\"]*\")?\s*\)", body):
            if re.match(r"^[a-z][a-z0-9+.-]*:", target, re.I):
                continue  # http:, https:, mailto:
            path, _, anchor = target.partition("#")
            dest = (md.parent / path).resolve() if path else md.resolve()
            rel = md.relative_to(root).as_posix()
            if not dest.exists():
                errors.append(f"{rel}: link to {target!r}, which does not exist")
            elif anchor and dest.suffix == ".md" and anchor not in anchors.get(dest, set()):
                errors.append(f"{rel}: link to {target!r}, but there is no heading #{anchor}")
    return errors


# ---------- Commands ----------

def cmd_check(args) -> int:
    style = load_style()
    svg, png, doc = ROOT / style["svg"], ROOT / style["png"], ROOT / style["doc"]
    groups = {
        style["svg"]: check_svg(svg, style),
        style["doc"]: check_sync(svg, doc, style),
        style["png"]: check_png(svg, png, style),
        "links": check_links(ROOT),
    }
    failed = 0
    in_actions = os.environ.get("GITHUB_ACTIONS") == "true"
    for name, errors in groups.items():
        if args.skip_png and name == style["png"]:
            continue
        print(f"{'FAIL' if errors else 'ok  '} {name}")
        for e in errors:
            failed += 1
            print(f"::error file={name if name != 'links' else style['doc']}::{e}" if in_actions else f"     - {e}")
    return 1 if failed else 0


def cmd_render(args) -> int:
    style = load_style()
    svg = Path(args.svg) if args.svg else ROOT / style["svg"]
    out = Path(args.out) if args.out else ROOT / style["png"]
    scale = args.scale if args.scale is not None else style["png_scale"]
    if check_svg(svg, style):
        print("The SVG breaks the rules; fix it first (`python3 tools/diagram.py check`).", file=sys.stderr)
        return 1
    exe = shutil.which("rsvg-convert")
    if not exe:
        print("rsvg-convert not found. Install librsvg (apt install librsvg2-bin fonts-inter "
              "fonts-jetbrains-mono, brew install librsvg) or comment /render on the PR.", file=sys.stderr)
        return 1
    w, h = int(style["viewBox"][2] * scale), int(style["viewBox"][3] * scale)
    with tempfile.TemporaryDirectory() as tmp:
        raw = Path(tmp) / "out.png"
        subprocess.run([exe, "--width", str(w), "--height", str(h), "--background-color", "white",
                        "--output", str(raw), str(svg)], check=True)
        data = raw.read_bytes()
    if not args.no_stamp:
        data = stamp_png(data, STAMP_KEY, svg_digest(svg))
    out.write_bytes(data)
    print(f"wrote {out} ({w}x{h})")
    return 0


def main(argv=None) -> int:
    p = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    sub = p.add_subparsers(dest="cmd", required=True)
    c = sub.add_parser("check")
    c.add_argument("--skip-png", action="store_true", help="skip the PNG freshness check")
    r = sub.add_parser("render")
    r.add_argument("--svg")
    r.add_argument("--out")
    r.add_argument("--scale", type=float)
    r.add_argument("--no-stamp", action="store_true")
    args = p.parse_args(argv)
    return {"check": cmd_check, "render": cmd_render}[args.cmd](args)


if __name__ == "__main__":
    sys.exit(main())
