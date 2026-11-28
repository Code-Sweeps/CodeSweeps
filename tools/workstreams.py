"""The work breakdown in workstreams.json: check it, write docs/workstreams.md, sync it to GitHub.

    python3 tools/workstreams.py check          rules CI enforces (see check())
    python3 tools/workstreams.py md             rewrite docs/workstreams.md
    python3 tools/workstreams.py sync --repo OWNER/NAME [--apply]
                                                create or update one issue per task, plus the
                                                stream labels and milestones. Dry run without --apply.

Each workstream owns parts of architecture.svg (its components) and the arrows between them (its
steps), so the diagram decides how work is split. Every step in the diagram belongs to exactly one
workstream, and every component a workstream names must be in the diagram: renaming or adding
something in the diagram means updating the breakdown too.
"""

from __future__ import annotations

import argparse
import fnmatch
import json
import re
import subprocess
import sys
import xml.etree.ElementTree as ET
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(Path(__file__).resolve().parent))
import diagram  # noqa: E402

DATA = ROOT / "workstreams.json"
DOC = ROOT / "docs" / "workstreams.md"
TASK_RE = re.compile(r"^WS[0-9]+-[0-9]+$")
STREAM_RE = re.compile(r"^WS[0-9]+$")
SIZES = {"S", "M", "L"}
AREAS = {"code", "infra", "hardware", "docs", "diagram"}
STREAM_COLOR = "d4c5f9"
# Every task is an implementation guide: where it sits in the system, what flows in and out, the
# steps, and the reasoning behind each design choice.
GUIDE_FIELDS = ("runs_on", "inputs", "outputs", "steps", "decisions", "files", "test_plan", "pitfalls", "out_of_scope")
GENERATED = "<!-- Generated from workstreams.json by tools/workstreams.py. Edit that file, not this one. -->"


def load(path: Path = DATA) -> dict:
    return json.loads(path.read_text(encoding="utf-8"))


def tasks(data: dict):
    for s in data["streams"]:
        for t in s["tasks"]:
            yield s, t


# ---------- check ----------

def check(data: dict, svg: Path) -> list[str]:
    errors: list[str] = []
    streams = data.get("streams", [])
    ids, keys, task_ids = set(), set(), {}
    for s in streams:
        for field in ("id", "key", "title", "goal", "diagram", "paths", "tasks"):
            if field not in s:
                errors.append(f"stream {s.get('id', '?')} is missing {field!r}")
        if not STREAM_RE.match(s.get("id", "")):
            errors.append(f"stream id {s.get('id')!r} must look like WS3")
        if s.get("id") in ids or s.get("key") in keys:
            errors.append(f"stream {s.get('id')} / {s.get('key')} is not unique")
        ids.add(s.get("id"))
        keys.add(s.get("key"))
        if not re.fullmatch(r"[a-z][a-z0-9-]*", s.get("key", "")):
            errors.append(f"stream key {s.get('key')!r} must be lowercase (it becomes the label stream:<key>)")
        for t in s.get("tasks", []):
            tid = t.get("id", "")
            if not TASK_RE.match(tid) or not tid.startswith(s.get("id", "") + "-"):
                errors.append(f"task id {tid!r} must look like {s.get('id')}-1")
            if tid in task_ids:
                errors.append(f"task id {tid} is used twice")
            task_ids[tid] = t
            for field in ("title", "summary", "done_when", "depends", "size", "area", *GUIDE_FIELDS):
                if field not in t:
                    errors.append(f"{tid} is missing {field!r}")
            if len(t.get("steps", [])) < 2:
                errors.append(f"{tid} needs at least two implementation 'steps'")
            decisions = t.get("decisions", [])
            if not decisions or any(not d.get("choice") or not d.get("why") for d in decisions):
                errors.append(f"{tid} needs 'decisions', each with a 'choice' and the 'why' behind it")
            if not t.get("test_plan"):
                errors.append(f"{tid} needs a 'test_plan'")
            if not t.get("runs_on"):
                errors.append(f"{tid} needs 'runs_on': where this part lives in the system")
            if not t.get("done_when"):
                errors.append(f"{tid} needs at least one 'done_when' item: it is the acceptance criteria")
            if t.get("size") not in SIZES:
                errors.append(f"{tid} size must be one of {sorted(SIZES)}")
            if t.get("area") not in AREAS:
                errors.append(f"{tid} area must be one of {sorted(AREAS)}")

    for tid, t in task_ids.items():
        for dep in t.get("depends", []):
            if dep not in task_ids:
                errors.append(f"{tid} depends on {dep}, which is not a task")
            elif dep == tid:
                errors.append(f"{tid} depends on itself")
    errors += _cycles(task_ids)
    errors += _phases(data, task_ids)

    # The diagram decides the split.
    try:
        texts = diagram._texts(ET.fromstring(svg.read_text(encoding="utf-8")))
    except (ET.ParseError, FileNotFoundError):
        return errors + [f"cannot read {svg.name}"]
    # Labels can wrap over several <text> lines ("Phone" / "camera"), so search all text in order.
    all_text = " " + " ".join(texts) + " "
    svg_steps = {t for t in texts if diagram.STEP_RE.fullmatch(t)}
    owner: dict[str, str] = {}
    for s in streams:
        for comp in s.get("diagram", {}).get("components", []):
            if f" {comp} " not in all_text and not any(t.startswith(comp + " ") for t in texts):
                errors.append(f"{s['id']} owns {comp!r}, but the diagram has no text {comp!r}")
        for step in s.get("diagram", {}).get("steps", []):
            if step not in svg_steps:
                errors.append(f"{s['id']} owns step {step}, which is not in the diagram")
            if step in owner:
                errors.append(f"step {step} is owned by both {owner[step]} and {s['id']}")
            owner[step] = s["id"]
    for step in sorted(svg_steps - set(owner)):
        errors.append(f"diagram step {step} is not owned by any workstream")
    return errors


# ---------- project structure: every code file belongs to one workstream ----------

CODE_ROOTS = ("web", "relay", "firmware", "firmware-idf", "shared")
SKIP_DIRS = {"node_modules", "dist", ".tmp", ".pio", "__pycache__", ".vite"}


def owner_of(path: str, data: dict) -> str | None:
    """The stream whose most specific path matches `path` (a POSIX path relative to the repo root)."""
    best, best_len = None, -1
    for s in data["streams"]:
        for pattern in s["paths"]:
            if pattern.endswith("/"):
                hit = path.startswith(pattern)
            else:
                hit = fnmatch.fnmatchcase(path, pattern)
            if hit and len(pattern) > best_len:
                best, best_len = s["id"], len(pattern)
    return best


def check_layout(data: dict, root: Path = ROOT) -> list[str]:
    """Every file under the code folders sits in a path some workstream owns, so work lands where its
    owner expects it and parallel pull requests don't collide."""
    errors = []
    for top in CODE_ROOTS:
        base = root / top
        if not base.exists():
            continue
        for p in sorted(base.rglob("*")):
            if p.is_dir() or SKIP_DIRS.intersection(p.relative_to(root).parts):
                continue
            rel = p.relative_to(root).as_posix()
            if owner_of(rel, data) is None:
                errors.append(f"{rel} is not in any workstream's paths: move it into an owned folder "
                              "or add its folder to a workstream in workstreams.json")
    seen: dict[str, str] = {}
    for s in data["streams"]:
        for pattern in s["paths"]:
            if pattern in seen and seen[pattern] != s["id"]:
                errors.append(f"path {pattern!r} is owned by both {seen[pattern]} and {s['id']}")
            seen[pattern] = s["id"]
    return errors


def _phases(data: dict, task_ids: dict) -> list[str]:
    """Every task sits in one phase of the plan's timeline, and never waits on a later phase."""
    order = {p["key"]: i for i, p in enumerate(data.get("phases", []))}
    if not order:
        return ["workstreams.json needs 'phases', the timeline tasks are scheduled in"]
    errors = []
    for tid, t in task_ids.items():
        if t.get("phase") not in order:
            errors.append(f"{tid} phase must be one of {list(order)}")
        if not t.get("owner"):
            errors.append(f"{tid} needs an 'owner': the role that does it in the planning doc")
    for tid, t in task_ids.items():
        for dep in t.get("depends", []):
            mine, theirs = order.get(t.get("phase")), order.get(task_ids.get(dep, {}).get("phase"))
            if mine is not None and theirs is not None and theirs > mine:
                errors.append(f"{tid} is in phase {t['phase']} but depends on {dep} from the later phase "
                              f"{task_ids[dep]['phase']}")
    return errors


def phase_of(data: dict, t: dict) -> dict:
    return next((p for p in data.get("phases", []) if p["key"] == t.get("phase")), {})


def _cycles(task_ids: dict) -> list[str]:
    state: dict[str, int] = {}
    errors: list[str] = []

    def visit(tid, path):
        if state.get(tid) == 1:
            errors.append("dependency cycle: " + " -> ".join(path[path.index(tid):] + [tid]))
            return
        if state.get(tid) == 2 or tid not in task_ids:
            return
        state[tid] = 1
        for dep in task_ids[tid].get("depends", []):
            visit(dep, path + [tid])
        state[tid] = 2

    for tid in task_ids:
        visit(tid, [])
    return errors


# ---------- docs/workstreams.md ----------

def render_md(data: dict) -> str:
    by_task = {t["id"]: s for s, t in tasks(data)}
    out = [GENERATED, "", "# Workstreams", "",
           "The work, split along the parts of [the architecture diagram](../architecture.svg). "
           "Each workstream owns some of the diagram's components and the steps between them; each "
           "task is a GitHub issue titled `[ID]`, labelled `stream:<key>`, in the workstream's "
           "milestone. To change the plan, edit `workstreams.json` and the issues follow.", "",
           "Pick up a task by adding `agent-ready:<your username>` to its issue. Then build it "
           "yourself, or add `agent-queue` to have the agent build it. Tasks marked **person** "
           "need hardware or a decision, so the agent skips them.", "",
           "## The system, end to end", "", data.get("topology", ""), "",
           "## Overview", "",
           "| Workstream | Owns in the diagram | Steps | Tasks | Works in |",
           "| --- | --- | --- | --- | --- |"]
    for s in data["streams"]:
        comps = ", ".join(s["diagram"]["components"]) or "—"
        steps = ", ".join(s["diagram"]["steps"]) or "—"
        paths = ", ".join(f"`{p}`" for p in s["paths"])
        out.append(f"| **{s['id']} {s['title']}** (`stream:{s['key']}`) | {comps} | {steps} | {len(s['tasks'])} | {paths} |")

    out += ["", "## Timeline", "", f"From the planning doc: {data.get('source', '')}. If a gate slips, cut scope "
            "rather than push the next phase.", "",
            "| Phase | Hours | Gate | Tasks |", "| --- | --- | --- | --- |"]
    for ph in data.get("phases", []):
        ids = ", ".join(t["id"] for _, t in tasks(data) if t.get("phase") == ph["key"]) or "—"
        out.append(f"| {ph['name']} | {ph['hours']} | {ph['gate']} | {ids} |")

    out += ["", "## Which workstreams wait on which", "",
            "An arrow means a task in the second workstream needs a task in the first to be done.", "",
            "```mermaid", "flowchart LR"]
    for s in data["streams"]:
        out.append(f'  {s["id"]}["{s["id"]} {s["title"]}"]')
    edges = sorted({(by_task[d]["id"], s["id"]) for s, t in tasks(data) for d in t["depends"]
                    if by_task[d]["id"] != s["id"]})
    out += [f"  {a} --> {b}" for a, b in edges]
    out += ["```", "", "Tasks with no dependencies can start today: "
            + ", ".join(f"`{t['id']}`" for _, t in tasks(data) if not t["depends"]) + ".", ""]

    for s in data["streams"]:
        out += [f"## {s['id']} {s['title']}", "", s["goal"], ""]
        out += [f"- **Owns:** {', '.join(s['diagram']['components']) or '—'}"
                + (f"; steps {', '.join(s['diagram']['steps'])}" if s["diagram"]["steps"] else ""),
                f"- **Works in:** {', '.join(f'`{p}`' for p in s['paths'])}", ""]
        if not s["tasks"]:
            continue
        out += ["| Task | Phase | Owner (planning doc) | Size | Who | Needs |", "| --- | --- | --- | --- | --- | --- |"]
        for t in s["tasks"]:
            who = "person" if t.get("human") else "anyone or the agent"
            needs = ", ".join(t["depends"]) or "—"
            out.append(f"| **{t['id']}** {t['title']} | {phase_of(data, t).get('name', '—')} | {t.get('owner', '—')} "
                       f"| {t['size']} | {who} | {needs} |")
        out.append("")
    return "\n".join(out)


# ---------- GitHub sync ----------

def task_paths(s: dict, t: dict) -> list[str]:
    return t.get("paths") or s["paths"]


def unblocks(data: dict) -> dict[str, list[str]]:
    out: dict[str, list[str]] = {}
    for _, t in tasks(data):
        for d in t["depends"]:
            out.setdefault(d, []).append(t["id"])
    return out


def issue_title(t: dict) -> str:
    return f"[{t['id']}] {t['title']}"


def issue_body(s: dict, t: dict, numbers: dict[str, int], after: list[str] | None = None,
               phase: dict | None = None) -> str:
    def ref(tid: str) -> str:
        return f"#{numbers[tid]} ({tid})" if tid in numbers else tid

    deps = ", ".join(ref(d) for d in t["depends"]) or "none, can start now"
    nxt = ", ".join(ref(d) for d in (after or [])) or "nothing directly"
    comps = ", ".join(s["diagram"]["components"]) or "—"
    steps = ", ".join(s["diagram"]["steps"])
    bullets = lambda items: [f"- {i}" for i in items] or ["- none"]
    when = ([f"**Phase:** {phase['name']} ({phase['hours']}) · **Gate:** {phase['gate']}",
             f"**Owner (planning doc):** {t.get('owner', '—')}"] if phase else [])
    lines = [
        *when,
        f"**Workstream:** {s['id']} {s['title']} · `stream:{s['key']}`",
        f"**Diagram:** {comps}" + (f" · steps {steps}" if steps else ""),
        f"**Works in:** {', '.join(f'`{p}`' for p in task_paths(s, t))}",
        f"**Depends on:** {deps}",
        f"**Unblocks:** {nxt}",
        f"**Who:** {'a person (hardware or a decision; the agent skips this)' if t.get('human') else 'anyone, or the agent'}"
        f" · **Size:** {t['size']}",
        "",
        "## Task", "", t["summary"], "",
        "## Where this sits in the system", "",
        f"**Runs on:** {t['runs_on']}", "",
        "**Receives:**", *bullets(t["inputs"]), "",
        "**Sends or produces:**", *bullets(t["outputs"]), "",
        "## Implementation guide", "",
        *[f"{i}. {step}" for i, step in enumerate(t["steps"], 1)], "",
        "## Why it's built this way", "",
        *[f"- **{d['choice']}.** {d['why']}" for d in t["decisions"]], "",
        "## Files", "", *bullets(f"`{f}`" if " " not in f else f for f in t["files"]), "",
        "## Done when", "", *[f"- [ ] {d}" for d in t["done_when"]], "",
        "## How to test it", "", *bullets(t["test_plan"]), "",
    ]
    if t["pitfalls"]:
        lines += ["## Watch out for", "", *bullets(t["pitfalls"]), ""]
    if t["out_of_scope"]:
        lines += ["## Not part of this task", "", *bullets(t["out_of_scope"]), ""]
    lines += [
        "<details>", "<summary>Agent context</summary>", "",
        f"Generated from `workstreams.json` ({t['id']}). Edit it there, not here: syncing rewrites this body.",
        "",
        "The contracts, block list and timeline come from the team's planning doc, summarised in this issue. "
        "The spec is `OVERVIEW.md` and `architecture.svg`; message shapes are in OVERVIEW.md's "
        "Interfaces section and `shared/schemas/` (WS0-1). Stay inside \"Works in\". Follow the guide's "
        "steps and decisions; if one turns out wrong, say why in the PR. If the spec looks wrong, "
        "comment and add `needs-human` instead of changing it.",
        "",
        "</details>", "",
    ]
    return "\n".join(lines)


def keep_ticks(new: str, old: str) -> str:
    """Keep the boxes people ticked: a "- [x] item" in the old body stays ticked if the item is unchanged."""
    ticked = {line[6:] for line in old.splitlines() if line.startswith(("- [x] ", "- [X] "))}
    lines = ["- [x] " + line[6:] if line.startswith("- [ ] ") and line[6:] in ticked else line
             for line in new.splitlines()]
    return "\n".join(lines) + ("\n" if new.endswith("\n") else "")


def task_labels(s: dict, t: dict) -> list[str]:
    labels = [f"stream:{s['key']}", f"area:{t['area']}", f"size:{t['size']}"]
    if t.get("phase"):
        labels.append(f"phase:{t['phase']}")
    return labels + (["human"] if t.get("human") else [])


def stale_labels(old: list[str], new: list[str]) -> list[str]:
    """Outdated labels of the kinds an issue can only have one of."""
    return [x for x in old if x.startswith(("stream:", "size:", "phase:")) and x not in new]


def gh(*args: str, input: str | None = None) -> str:
    # Always UTF-8: on Windows the default codepage would garble characters such as "·".
    return subprocess.run(["gh", *args], check=True, capture_output=True, text=True, encoding="utf-8",
                          input=input).stdout


def sync(data: dict, repo: str, apply: bool) -> int:
    def do(desc: str, *args: str, input: str | None = None) -> str:
        print(("" if apply else "[dry run] ") + desc)
        return gh(*args, input=input) if apply else ""

    for s in data["streams"]:
        do(f"label stream:{s['key']}", "label", "create", f"stream:{s['key']}", "--force", "-R", repo,
           "--color", STREAM_COLOR, "--description", f"{s['id']} {s['title']}"[:100])
    for name, color, desc in [("human", "5319e7", "Needs a person: hardware or a decision; the agent skips it"),
                              ("area:code", "0e8a16", "Application or firmware code"),
                              ("area:hardware", "fbca04", "Wiring, power, mounting, devices"),
                              *[(f"phase:{p['key']}", "bfd4f2", f"{p['name']}, {p['hours']}") for p in data.get("phases", [])],
                              ("size:S", "c5def5", "Small"), ("size:M", "c5def5", "Medium"), ("size:L", "c5def5", "Large")]:
        do(f"label {name}", "label", "create", name, "--force", "-R", repo, "--color", color, "--description", desc)

    milestones = {m["title"]: m["number"] for m in json.loads(
        gh("api", f"repos/{repo}/milestones?state=all&per_page=100") or "[]")}
    for s in data["streams"]:
        title = f"{s['id']} {s['title']}"
        if title not in milestones:
            out = do(f"milestone {title}", "api", f"repos/{repo}/milestones", "-f", f"title={title}",
                     "-f", f"description={s['goal']}")
            if out:
                milestones[title] = json.loads(out)["number"]

    existing, old_bodies, old_labels = {}, {}, {}
    for i in json.loads(gh("issue", "list", "-R", repo, "--state", "all", "--limit", "500",
                           "--json", "number,title,body,labels")):
        m = re.match(r"^\[(WS[0-9]+-[0-9]+)\]", i["title"])
        if m:
            existing[m.group(1)] = i["number"]
            old_bodies[m.group(1)] = i.get("body") or ""
            old_labels[m.group(1)] = [lb["name"] for lb in i.get("labels") or []]

    # Pass 1: create missing issues so dependencies can link to them.
    numbers = dict(existing)
    for s, t in tasks(data):
        if t["id"] in numbers:
            continue
        labels = task_labels(s, t)
        url = do(f"create {issue_title(t)}", "issue", "create", "-R", repo, "--title", issue_title(t),
                 "--body", "(syncing)", "--label", ",".join(labels), "--milestone", f"{s['id']} {s['title']}")
        if url:
            numbers[t["id"]] = int(url.strip().rsplit("/", 1)[1])

    # Pass 2: write every body with dependency links. Labels are only added, except an outdated
    # stream, size or phase label, which the new one replaces. Owner and queue labels stay.
    after = unblocks(data)
    for s, t in tasks(data):
        n = numbers.get(t["id"])
        if n is None:
            continue
        labels = task_labels(s, t)
        stale = stale_labels(old_labels.get(t["id"], []), labels)
        body = issue_body(s, t, numbers, after.get(t["id"]), phase_of(data, t))
        do(f"update #{n} {issue_title(t)}", "issue", "edit", str(n), "-R", repo, "--title", issue_title(t),
           "--body-file", "-", "--add-label", ",".join(labels), "--milestone", f"{s['id']} {s['title']}",
           *(["--remove-label", ",".join(stale)] if stale else []),
           input=keep_ticks(body, old_bodies.get(t["id"], "")))
    return 0


# ---------- main ----------

def main(argv=None) -> int:
    p = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    sub = p.add_subparsers(dest="cmd", required=True)
    sub.add_parser("check")
    sub.add_parser("md")
    sy = sub.add_parser("sync")
    sy.add_argument("--repo", required=True)
    sy.add_argument("--apply", action="store_true")
    args = p.parse_args(argv)
    data = load()
    style = diagram.load_style()
    if args.cmd == "md":
        DOC.write_text(render_md(data), encoding="utf-8", newline="\n")
        print(f"wrote {DOC.relative_to(ROOT)}")
        return 0
    errors = check(data, ROOT / style["svg"])
    if args.cmd == "check":
        errors += check_layout(data)
        if not DOC.exists() or DOC.read_text(encoding="utf-8") != render_md(data):
            errors.append("docs/workstreams.md is out of date; run `python3 tools/workstreams.py md`")
        print(f"{'FAIL' if errors else 'ok  '} workstreams.json")
        for e in errors:
            print(f"     - {e}")
        return 1 if errors else 0
    if errors:
        print("\n".join(errors), file=sys.stderr)
        return 1
    return sync(data, args.repo, args.apply)


if __name__ == "__main__":
    sys.exit(main())
