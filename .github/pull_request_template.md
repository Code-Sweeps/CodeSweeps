## Summary

<!-- What does this PR change? -->

Closes #

## Why

<!-- Why is this change needed? -->

## Workstream

<!-- Task PRs: which task (e.g. WS2-2). Changes stay inside its "Works in" paths. -->

## Diagram

<!-- Spec PRs only, if architecture.svg changed: what changed in the picture. CI uploads the rendered PNG as the
"architecture-png" artifact, and the agent reviewer looks at before and after. -->

## Agent review

When `ENABLE_AGENTS=true`, Claude reviews this PR once it is ready (not a draft) and **approves** it
or **requests changes**. After fixing, comment `/rereview`. Comment `/render` to regenerate
`architecture.png` on this branch.

## Checklist

- [ ] Branch is `docs/*`, `fix/*`, `feature/*` or `chore/*`; title is a Conventional Commit
- [ ] `python3 tools/diagram.py check` passes
- [ ] Task PRs: only the task's "Works in" paths (and tests) changed
- [ ] Diagram and `OVERVIEW.md` say the same thing (components, steps T1–T5 and R1–R5, labels)
- [ ] New assumptions are marked **[assumed]** or **[suggested]** and listed under "Assumptions to confirm"
- [ ] The privacy design is unchanged, or the Privacy section and the diagram both say what changed
