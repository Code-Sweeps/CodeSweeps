# web/src/run: Run controls (WS5)

Owned by **WS5 Program runtime and run controls** (`stream:runtime`). In the diagram: the Run
controls box and its start/stop and "robot sees" arrows.

| Task                   | Issue | Where                                                                  |
| ---------------------- | ----- | ---------------------------------------------------------------------- |
| WS5-3 Run controls     | #18   | `RunControls.tsx`: Run, STOP, simulator / real robot, connection light |
| WS5-1 "Robot sees" box | #16   | `RobotSees.tsx`: "Robot sees: water_bottle (87%)" or "nothing"         |

- `RunControls.tsx` is the component for the top bar. The app shell owns the robots and runners
  and passes in the runner status, the connection status and the callbacks.
- `runControlsLogic.ts` holds its rules, tested without a browser: Run is disabled while a program
  runs or while the real robot is not connected; STOP is never disabled; switching robots stops a
  running program first; Escape and space press STOP (space not while typing in a box).
- `RobotSees.tsx` shows the latest vision result from any `PredictionSource` (an object with
  `onPrediction(cb)`, as the vision module will have). With `source={null}` it says the camera is
  off. The rest of #16, the "when I see", "if I see" and "when bumped" events in the runtime, is
  Person A's.
- The runner itself stays in `../runtime/`.
