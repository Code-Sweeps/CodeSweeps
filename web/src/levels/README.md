# Levels (WS11)

Challenge cards: each level shows a path on screen, and the kid writes block
code that makes the robot drive the same shape, wherever it is placed in the
room. No floor markings. Tracked in #31.

| File               | What it does                                                                                    |
| ------------------ | ----------------------------------------------------------------------------------------------- |
| `levels.ts`        | The levels as data: path in steps, allowed blocks, bell spots, block limit, tolerance, bonus-star block count, hint. |
| `judge.ts`         | Judges a try: the path (via `pathTracker`), the bell spots and the block limit.                    |
| `pathTracker.ts`   | Fails a level if the robot drifts too far from the path; counts the goal only if it followed it all. |
| `odometry.ts`      | The robot's position from its wheel encoders, so levels work the same on the fake and real robot. |
| `toolbox.ts`       | The block menu limited to a level's blocks, and the empty start program.                        |
| `TrackView.tsx`    | Top-down view of the path, the tolerance band, the robot and its trail.                         |
| `pathBuilder.ts`   | Teachers build paths from moves (forward N, turns in 45° steps); checks for retracing and size.  |
| `customLevels.ts`  | Teacher-made levels in localStorage, and share codes for moving them between computers.         |
| `progress.ts`      | Which levels this browser finished, and with the bonus star, for the homepage.                   |
| `LevelMaker.tsx`   | The level maker page: build the path, describe it, choose blocks, set difficulty.               |
| `TeacherCorner.tsx`| Teacher corner: list, play, edit, delete, share and import class levels.                        |
| `levels.test.ts`   | Proves every level is solvable within its block limit, and that wrong turns, overshooting, stopping short, shortcuts, missing or wrong songs and too many blocks fail. |
| `maker.test.ts`    | Path builder, storage and share codes; a level built in the maker is solvable with its own moves. |

- Tolerance is 15 cm by default **[suggested]**: `DEFAULT_TOLERANCE_CM` in `levels.ts`.
  Tune it on the demo floor, since encoder drift grows over a long run.
- Levels are grouped by difficulty (`RANGES`: Starter, Explorer, Master) **[suggested]**.
- **Winning:** the centre of the robot must stop within 4 cm of the star
  (`GOAL_RADIUS_MM`), less than half a step, so one step off is a miss.
- **bell spots** (`soundStops`): the robot must stop on the spot (same 4 cm) and
  play the named song there. A wrong song says so; songs played elsewhere
  don't matter.
- **Block limit** (`maxBlocks`): a must, unlike the bonus. Set it so only a
  repeat fits. It's checked before the robot moves, and the goal panel counts
  blocks as kids build.
- **Extra blocks:** every level offers blocks its solution doesn't need, so
  kids choose. The tests check this.
- **Turns:** five ready-made blocks, each arrow icon pointing where the
  robot ends up facing: left 90°, left 45°, right 45°, right 90°, and turn
  around. A level's `blocks` list names them, or "turn" for all five.
  Starter levels offer only the 90° turns.
- **Diagonals:** after a 45° turn one step
  goes corner to corner on the grid (about 14 cm), so paths stay on grid
  points and kids can still count dots.
- New ideas come in one at a time: sound at level 3, a required repeat at 5,
  diagonals at 6, then mixed in Master.
- Add a level by adding an entry to `LEVELS`, and add its solution to
  `levels.test.ts` (in Python-mode syntax, so block counts are checked) so
  the tests prove it's solvable.
- "Back to start" drives the robot back along its path (rewind, in `src/runtime`).
- `TrackView` may later build on the simulator view (WS10-1, `src/sim/`).

Dev tip: in `npm run dev`, the browser console has `workspace` and
`loadProgram(json)` for loading block programs quickly.

## Teacher-made levels and privacy

Class levels and progress are kept in the browser's localStorage. Only level
data (titles, paths, settings) and finished level ids are stored: no camera
frames, no student names. Share codes are plain JSON the teacher copies by hand.
