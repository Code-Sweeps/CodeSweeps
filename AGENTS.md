# AGENTS.md

Guidance for AI coding agents (Claude Code, Codex, Cursor, …) and people working in this repo.

## What this repo is

The design for a classroom robotics kit: a retired Roomba, an old Android phone and an ESP32, programmed with code blocks on a smartboard. There is no application code yet.

| File                       | What it is                                                                     |
| -------------------------- | ------------------------------------------------------------------------------ |
| `OVERVIEW.md`              | The system overview: hardware, components, the Teach and Run flows, interfaces |
| `architecture.svg`         | The diagram, hand-written SVG. **The source of truth for the picture.**        |
| `architecture.png`         | Generated from the SVG at 3840x2160 for slides. Never edit it by hand.         |
| `tools/diagram.py`         | Checks and renders the diagram (Python standard library only)                  |
| `tools/diagram_style.json` | The diagram's rules: size, palette, fonts, minimum font size                   |

## Commands

```bash
python3 tools/diagram.py check          # everything CI checks
python3 tools/diagram.py render         # architecture.svg -> architecture.png (needs rsvg-convert)
python3 -m unittest discover -s tests   # tests for the checker
```

No `rsvg-convert`? Install librsvg (`apt install librsvg2-bin fonts-inter fonts-jetbrains-mono`, or `brew install librsvg` plus the Inter and JetBrains Mono fonts), or comment `/render` on your PR and CI commits the PNG for you.

## Changing the diagram

Edit `architecture.svg` directly, as text. Keep its style:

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
- Agents never edit `.github/`, `tools/` or `architecture.png` by hand, never merge, and never mark their own PR ready.

## Agent review and agent labels

Every ready PR gets an independent review from Claude (`.github/workflows/agent-review.yml`, rubric in `.github/review-prompt.md`). When the PR changes the diagram, the reviewer also looks at before and after renders. It **approves** the PR or **requests changes**, and sets `review:pass` or `review:changes`. After fixing what it found, comment `/rereview`.

Issues the coding agent may build carry an `agent-ready:<username>` label naming the teammate who owns the result. Adding `agent-queue` starts a build now, and `agent-night` queues it for the nightly run (`.github/workflows/agent-build.yml`). Claude opens a draft PR from `claude/issue-<N>`, assigned to that teammate, with a review request. Each run uses the Claude token of the teammate who asked for it. Label rules and setup are in [docs/github-setup.md](docs/github-setup.md).

## GitHub issues

- Use the Task template. Its "Done when" list is the acceptance criteria.
- Link PRs with `Closes #NN` in the body.
- File, don't fix, what's out of scope.

## Branch and PR conventions

Branches: `docs/*`, `fix/*`, `feature/*`, `chore/*`, `ci/*` (`claude/*` is for the agent). PR titles and commits follow [Conventional Commits](https://www.conventionalcommits.org): `type(scope): summary`, lowercase, imperative, no trailing period. For example `docs(overview): add the watchdog to risks` or `feat(diagram): show the travel router`.

Never claim a check passed without running it.
