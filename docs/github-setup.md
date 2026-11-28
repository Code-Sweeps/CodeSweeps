# GitHub setup

One-time settings for CI, the agent reviewer and the coding agent. A repo admin does these.

## Workflows

| Workflow         | Starts on                                        | Does                                                                             |
| ---------------- | ------------------------------------------------ | -------------------------------------------------------------------------------- |
| `CI`             | every PR and push to `main`                      | `tools/diagram.py check` and its tests; renders the PNG when the diagram changes |
| `agent-review`   | ready PRs, `/review`, `review:request`           | Claude approves the PR or requests changes, looking at before/after renders      |
| `render-diagram` | `/render` comment, manual run                    | commits a freshly rendered `architecture.png` to the PR branch                   |
| `agent-build`    | `agent-queue` label, manual run, nightly         | Claude builds an `agent-ready:<username>` issue and opens a draft PR for them    |
| `workstreams`    | `workstreams.json` changes on `main`, manual run | one issue per task, a milestone and `stream:<key>` label per workstream          |
| `pr-hygiene`     | PR opened or edited                              | branch prefix and Conventional Commit title                                      |
| `labels`         | `.github/labels.json` changes on `main`          | creates and updates the labels                                                   |

## Secrets and variables

Settings → Secrets and variables → Actions.

| Name                      | Kind     | What it is                                                                                                                                                                  |
| ------------------------- | -------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `CLAUDE_TOKEN_<USERNAME>` | secret   | One per teammate, e.g. `CLAUDE_TOKEN_KITHEK`, `CLAUDE_TOKEN_BRENDENJONES1`: uppercase username, `-` becomes `_`. From `claude setup-token`. Only that person's runs use it. |
| `GH_PAT`                  | secret   | Fine-grained token for this repo only: Contents, Pull requests, Issues = read and write. Lets agent PRs and `/render` commits start CI. Optional for `/render`.             |
| `ENABLE_AGENTS`           | variable | `true` turns both agents on. Anything else: they stay off and the review gate passes without them.                                                                          |
| `ENABLE_NIGHTLY`          | variable | `true` lets `agent-build` pick one ready issue each night (10:17 UTC).                                                                                                      |

### Whose token pays

There is no shared Claude token. Each run uses one teammate's `CLAUDE_TOKEN_<USERNAME>` and never
falls back to someone else's.

| Run                                  | Paid by                                                                                         |
| ------------------------------------ | ----------------------------------------------------------------------------------------------- |
| `/review`, `/rereview`               | the commenter                                                                                   |
| `review:request`, `review:rerequest` | whoever added the label                                                                         |
| Manual run (workflow_dispatch)       | whoever started it                                                                              |
| Automatic review (opened, pushed)    | the PR author; for an agent PR, the teammate in its `agent-ready:` label                        |
| Agent build                          | the issue's `agent-ready:<username>` owner, who must add that label themselves or start the run |

If that person has no secret, the run is skipped with a comment, and `agent-review` stays pending
until someone with a token comments `/review`. Anyone who can edit workflows can technically reach
every secret, so `.github/` is covered by CODEOWNERS.

## Settings

1. **Actions → General → Workflow permissions**: "Read repository contents" (each job asks for
   more itself), and tick **Allow GitHub Actions to create and approve pull requests**. Without
   that tick the reviewer can only comment, not approve.
2. **Actions → General → Fork pull request workflows**: require approval for all outside
   collaborators.
3. **Rules → Rulesets → main**:
   - Require a pull request, 1 approval, and dismiss stale approvals on new commits.
   - Require review from Code Owners (`.github/CODEOWNERS`: workflow changes need the owner).
   - Required status checks: `ci` and `agent-review`.
   - (`pr-hygiene` can be required too.)
   - Block force pushes.

## Labels

Run the `labels` workflow once (Actions → labels → Run workflow). When someone joins the team, add
an `agent-ready:<their username>` entry to `.github/labels.json`.

- `agent-ready:<username>`: the issue is ready for the agent, and that person owns it. They get the
  PR assigned and a review request. Adding it starts nothing.
- `agent-queue`: build it now (adding the label starts the run). The issue needs exactly one
  `agent-ready:<username>` label, must be opened by someone with write access, and the label must
  be added by someone with write access. A manual run with no issue number takes the lowest
  `agent-queue` issue.
- `agent-night`: only the nightly run picks it up (needs `ENABLE_NIGHTLY=true`).
- Queue labels stay on the issue until its PR opens, then are removed. To retry, remove
  `agent-queue` and add it again.
- `agent`: set on PRs the agent opened.
- `needs-human`, `blocked`: the agent skips the issue.
- `stream:<key>`: which workstream a task belongs to (set by the `workstreams` sync).
- `human`: the task needs a person (hardware or a decision); the agent skips it.
- `area:code`, `area:hardware`, `area:diagram`, `area:docs`, `area:infra`: what a change touches. `size:S`/`M`/`L`: rough size.
- `safety:privacy`: the change touches a privacy claim; the diagram and the Privacy section must
  change together.
- `review:pass`, `review:changes`: set by the reviewer. `review:request`, `review:rerequest`: ask
  for a (re-)review; removed when the run starts.

## Workstreams

The work is split along the diagram into workstreams (`workstreams.json`, readable as
`docs/workstreams.md`). The `workstreams` workflow turns each task into an issue `[WSn-m] …` with
its milestone, `stream:<key>` label, "Works in" paths, "Depends on" links and "Done when" list. It
never closes issues or removes labels, so owners and queue labels stay. Run it once after merging
(Actions → workstreams → Run workflow), or it runs on its own the next time `workstreams.json`
changes on `main`.

## How a PR moves

1. Someone, or the agent, opens a PR. Agent PRs start as drafts assigned to their owner.
2. CI checks the diagram and the doc. If `architecture.png` is stale, comment `/render`.
3. When the PR is ready for review, `agent-review` runs. Claude reads the PR as plain files and,
   if the diagram changed, before and after renders (no write token, no shell), then posts an
   **Approve** or **Request changes** review.
4. After fixing, comment `/rereview`. A new approval replaces the earlier request for changes.
5. A person merges once `ci` and `agent-review` are green and the approvals are in.
