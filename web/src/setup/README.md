# web/src/setup: Teacher setup screen (WS9)

Owned by **WS9 App shell and UI** (`stream:shell`).

| Task                       | Goes here                                                                                         |
| -------------------------- | ------------------------------------------------------------------------------------------------- |
| WS9-2 Teacher setup screen | `SetupScreen.tsx`: robot address and test beep, camera test, real/simulator toggle, reset session |

- Shown at the top of **Teacher corner** (`../app/App.tsx` puts it above the class levels).
- **Only here can the robot be switched.** Play pages show which robot is on (a badge, or the real
  robot's connection light) but have no switch. The choice lives in `../app/robotSession.ts`, shared
  with the play pages; every page load starts on the simulator **[suggested]**.
- Only the robot's address is saved (localStorage), never programs or camera data.
