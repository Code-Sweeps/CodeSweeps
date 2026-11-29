# Levels (WS11)

Challenge cards: each level shows a path on screen, and the kid writes block
code that makes the robot drive the same shape, wherever it is placed in the
room. No floor markings. Tracked in #31.

| File               | What it does                                                                                    |
| ------------------ | ----------------------------------------------------------------------------------------------- |
| `levels.ts`        | The levels as data: path in steps, allowed blocks, tolerance, bonus-star block count, hint.      |
| `pathTracker.ts`   | Fails a level if the robot drifts too far from the path; counts the goal only if it followed it all. |
| `odometry.ts`      | The robot's position from its wheel encoders, so levels work the same on the fake and real robot. |
| `toolbox.ts`       | The block menu limited to a level's blocks, and the empty start program.                        |
| `TrackView.tsx`    | Top-down view of the path, the tolerance band, the robot and its trail.                         |
| `pathBuilder.ts`   | Teachers build paths from moves (forward N, turn left/right); checks for retracing and size.     |
| `customLevels.ts`  | Teacher-made levels in localStorage, and share codes for moving them between computers.         |
| `progress.ts`      | Which levels this browser finished (✓ / ⭐), for the homepage.                                    |
| `LevelMaker.tsx`   | The level maker page: build the path, describe it, choose blocks, set difficulty.               |
| `TeacherCorner.tsx`| Teacher corner: list, play, edit, delete, share and import class levels.                        |
| `levels.test.ts`   | Proves every level is solvable, and that wrong turns, overshooting, stopping short and shortcuts fail. |
| `maker.test.ts`    | Path builder, storage and share codes; a level built in the maker is solvable with its own moves. |

- Tolerance is 15 cm by default **[suggested]**: `DEFAULT_TOLERANCE_CM` in `levels.ts`.
  Tune it on the demo floor, since encoder drift grows over a long run.
- Levels are grouped into ranges (`RANGES`: Starter K–2, Explorer 2–3, Master 3–5) **[suggested]**.
- Add a level by adding an entry to `LEVELS`, and add its solution to
  `levels.test.ts` so the tests prove it's solvable.
- With the real robot there's no automatic reset: carry it back to the start
  (facing the same way) before each try.
- `TrackView` may later build on the simulator view (WS10-1, `src/sim/`).

Dev tip: in `npm run dev`, the browser console has `workspace` and
`loadProgram(json)` for loading block programs quickly.

## Teacher-made levels and privacy

Class levels and progress are kept in the browser's localStorage. Only level
data (titles, paths, settings) and finished level ids are stored: no camera
frames, no student names. Share codes are plain JSON the teacher copies by hand.
