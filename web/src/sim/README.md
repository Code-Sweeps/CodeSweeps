# web/src/sim: Simulator (WS10)

Owned by **WS10 Simulator** (`stream:simulator`): the top-down Roomba on a grid in the right panel.

| Task                           | Goes here                                                     |
| ------------------------------ | ------------------------------------------------------------- |
| WS10-1 Top-down simulator view | `SimulatorView.tsx`: draws the pretend robot's pose and trail |

- **Receives:** `getPose()` and telemetry from `../robot/fakeRobot.ts`.
- **Shown by:** `../app/PlayPage.tsx`, in free play on the simulator (levels use `TrackView`).

**Not shown at the moment.** Free play draws the same `TrackView` as the levels (`../levels/`),
with a star to drive to instead of the walled arena and box, so the two look the same.
`SimulatorView` and the arena in `../robot/simWorld.ts` are kept for #43.
