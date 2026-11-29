# web/src/sim: Simulator (WS10)

Owned by **WS10 Simulator** (`stream:simulator`): the top-down Roomba on a grid in the right panel.

| Task                           | Goes here                                                     |
| ------------------------------ | ------------------------------------------------------------- |
| WS10-1 Top-down simulator view | `SimulatorView.tsx`: draws the pretend robot's pose and trail |

- **Receives:** `getPose()` and telemetry from `../robot/fakeRobot.ts`.
- **Shown by:** `../app/PlayPage.tsx`, in free play on the simulator (levels use `TrackView`).
