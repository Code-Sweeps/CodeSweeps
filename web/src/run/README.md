# web/src/run: Run controls (WS5)

Owned by **WS5 Program runtime and run controls** (`stream:runtime`). In the diagram: the Run
controls box and its start/stop and "robot sees" arrows.

| Task               | Issue | Goes here                                                        |
| ------------------ | ----- | ---------------------------------------------------------------- |
| WS5-3 Run controls | #18   | `RunControls.tsx`: Run, STOP, "robot sees: ___", robot connected |

The Run and STOP buttons currently live in the top bar of `../app/App.tsx` (from PR #28). WS5-3
moves them here and adds the readout. The runner itself stays in `../runtime/`.
