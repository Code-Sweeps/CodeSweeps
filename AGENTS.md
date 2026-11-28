# AGENTS.md

Guidance for AI coding agents (Claude Code, Codex, Cursor, …) and people working in this repo.

## What this repo is

A classroom robotics kit: a retired Roomba, an old Android phone and an ESP32, programmed with code blocks on a smartboard. `OVERVIEW.md` and `architecture.svg` are the spec. The work of building it is split into workstreams that follow the diagram.

| File                       | What it is                                                                     |
| -------------------------- | ------------------------------------------------------------------------------ |
| `OVERVIEW.md`              | The system overview: hardware, components, the Teach and Run flows, interfaces |
| `architecture.svg`         | The diagram, hand-written SVG. **The source of truth for the picture.**        |
| `architecture.png`         | Generated from the SVG at 3840x2160 for slides. Never edit it by hand.         |
| `tools/diagram.py`         | Checks and renders the diagram (Python standard library only)                  |
| `tools/diagram_style.json` | The diagram's rules: size, palette, fonts, minimum font size                   |
| `workstreams.json`         | The work breakdown: workstreams, their tasks, who waits on whom                |
| `docs/workstreams.md`      | The same breakdown to read, generated from `workstreams.json`                  |
| `web/`                     | The smartboard web app (see Project structure below)                           |
| `tools/workstreams.py`     | Checks the breakdown against the diagram and syncs it to GitHub issues         |

## Project structure

Code lives in four folders, and every file in them belongs to one workstream ([docs/workstreams.md](docs/workstreams.md)). `python3 tools/workstreams.py check` fails if a file sits somewhere no workstream owns, so put new code in your task's "Works in" folder.

| Folder          | What runs there                                                                              | Workstream                                                                                                                                                                                       |
| --------------- | -------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `web/`          | The smartboard app: React 19, Vite, Blockly, JS-Interpreter ([web/README.md](web/README.md)) | entry point WS0; `src/app`, `src/setup` WS9; `src/sim` WS10; `src/levels` WS11; `src/frames` WS1; `src/vision` WS2; `src/teach` WS3; `src/blocks` WS4; `src/runtime`, `src/robot`, `src/run` WS5 |
| `web/capture/`  | The phone's capture page                                                                     | WS1                                                                                                                                                                                              |
| `relay/`        | The Node relay on the laptop                                                                 | WS1 (scaffold WS0)                                                                                                                                                                               |
| `firmware/`     | The ESP32-S3 firmware (PlatformIO, Arduino)                                                  | WS6 (scaffold WS0)                                                                                                                                                                               |
| `firmware-idf/` | The same bring-up in ESP-IDF; which one the team keeps is open                               | WS6                                                                                                                                                                                              |
| `shared/`       | Message schemas, fixtures and stubs                                                          | WS0                                                                                                                                                                                              |

Folders not built yet have a README naming the issues that fill them.

## Commands

```bash
python3 tools/diagram.py check          # diagram rules, diagram/doc sync, PNG, links
python3 tools/workstreams.py check      # the breakdown matches the diagram
python3 tools/workstreams.py md         # regenerate docs/workstreams.md
python3 tools/diagram.py render         # architecture.svg -> architecture.png (needs rsvg-convert)
python3 -m unittest discover -s tests   # tests for the tools
```

No `rsvg-convert`? Install librsvg (`apt install librsvg2-bin fonts-inter fonts-jetbrains-mono`, or `brew install librsvg` plus the Inter and JetBrains Mono fonts), or comment `/render` on your PR and CI commits the PNG for you.

## Workstreams: how the work is split

The diagram is the plan for dividing the work. Each workstream owns some of its parts and the steps (arrows) between them: Phone capture owns the Phone camera and steps T1, T3, R2; Vision owns the Image model, classifier and saved examples and T4, R3; and so on. See [docs/workstreams.md](docs/workstreams.md). The interfaces in `OVERVIEW.md` are the seams between workstreams, so each one can be built and tested against a stub.

- **Each task is a GitHub issue** titled `[WS2-1] …`, labelled `stream:<key>`, in its workstream's milestone. It lists what it owns in the diagram, where it works ("Works in"), what it waits on ("Depends on"), and "Done when".
- **Edit the plan in `workstreams.json`**, never in the issues: the `workstreams` workflow rewrites issue bodies from it when it changes on `main`.
- **CI keeps the plan tied to the diagram**: every step in the diagram must belong to exactly one workstream, and every part a workstream claims must be in the diagram. Rename or add something in the diagram and the breakdown has to follow.
- **Taking a task**: add `agent-ready:<your username>`. Build it yourself, or add `agent-queue` for the agent. Tasks labelled `human` need hardware or a decision, so the agent skips them, and it won't start a task whose dependencies are still open.
- **Stay in your lane**: a task PR changes only its "Works in" paths (and tests). If the spec is wrong, say so on the issue rather than changing `OVERVIEW.md` or the diagram in a task PR.

## Changing the spec (the diagram)

Most PRs build a task and leave the diagram alone. When the design itself changes, edit `architecture.svg` and `OVERVIEW.md` together in their own PR, and update `workstreams.json` if what a workstream owns changes.

Edit `architecture.svg` directly, as text, keeping its style:

- **Canvas**: `viewBox="0 0 1920 1080"`, `width="1920" height="1080"`, a 16:9 slide. Keep `role="img"` and the `<title>` and `<desc>` that `aria-labelledby` points to, and update `<desc>` when the picture changes.
- **Colour has meaning**: orange `#C2410C` is Flow A, Teach; blue `#1D4ED8` is Flow B, Run. Dashed regions show where things run (stone for the Roomba, slate for the laptop and smartboard). Only colours in `tools/diagram_style.json` are allowed; adding one means adding it there with what it is for.
- **Text**: Inter for prose, JetBrains Mono for code such as `water_bottle`. Font size 13 or more (it is shown on a projector). Presentation attributes (`fill=`, `font-size=`), never `style=` or `<style>`.
- **Arrows**: `marker-end="url(#ah-o)"` for Teach, `url(#ah-b)` for Run. Each step label (T1 to T5, R1 to R5) appears once, next to its arrow.
- **Nothing outside the file**: no `<script>`, event handlers, `<image>`, `<foreignObject>`, `<use>`, links, or `href` other than `#id`.
- After editing, run `python3 tools/diagram.py render` and look at `architecture.png`: no overlaps, no text running out of its box, arrows landing on their boxes.

## Keep the diagram and the doc in step

Every component, step, label and message shape appears the same way in `architecture.svg` and `OVERVIEW.md`. Change both in the same PR. CI checks the step IDs and that every sentence in the diagram's PRIVACY block is in the doc's Privacy section, word for word; reviewers check the rest.

## Hard rules

- **Privacy**: camera frames stay on the local Wi-Fi, recognition runs in the browser, only feature vectors are kept, in memory, and nothing is stored or uploaded. Don't weaken this. If a change must touch it, label the issue `safety:privacy` and update the Privacy section and the diagram together.
- **Hardware facts**: Roomba Open Interface opcodes, pins, serial settings and units come from the spec linked in `OVERVIEW.md`. Don't change them from memory. Keep the safety advice (Safe mode, the voltage divider, the watchdog, power limits).
- **Assumptions**: mark anything not confirmed **[assumed]** (from the brief) or **[suggested]** (added here), and list it under "Assumptions to confirm".
- **Writing**: plain, short sentences. No marketing language. No secrets or personal data.
- Agents never edit `.github/`, `tools/`, `workstreams.json` or `architecture.png` by hand, never merge, and never mark their own PR ready.

## Agent review and agent labels

Every ready PR gets an independent review from Claude (`.github/workflows/agent-review.yml`, rubric in `.github/review-prompt.md`). When the PR changes the diagram, the reviewer also looks at before and after renders. It **approves** the PR or **requests changes**, and sets `review:pass` or `review:changes`. After fixing what it found, comment `/rereview`.

Issues the coding agent may build carry an `agent-ready:<username>` label naming the teammate who owns the result. The agent builds the part of the system the task describes, never the diagram, unless the task says so. Adding `agent-queue` starts a build now, and `agent-night` queues it for the nightly run (`.github/workflows/agent-build.yml`). Claude opens a draft PR from `claude/issue-<N>`, assigned to that teammate, with a review request. Each run uses the Claude token of the teammate who asked for it. Label rules and setup are in [docs/github-setup.md](docs/github-setup.md).

## GitHub issues

- Use the Task template. Its "Done when" list is the acceptance criteria.
- Link PRs with `Closes #NN` in the body.
- File, don't fix, what's out of scope.

## Branch and PR conventions

Branches: `docs/*`, `fix/*`, `feature/*`, `chore/*`, `ci/*` (`claude/*` is for the agent). PR titles and commits follow [Conventional Commits](https://www.conventionalcommits.org): `type(scope): summary`, lowercase, imperative, no trailing period. For example `docs(overview): add the watchdog to risks` or `feat(diagram): show the travel router`.

Never claim a check passed without running it.
