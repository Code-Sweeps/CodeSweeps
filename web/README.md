# Roomba Coder: web app

Kids build programs with Scratch-style blocks; the runtime drives the Roomba.
See [OVERVIEW.md](../OVERVIEW.md) for the design and the robot contract, and
[docs/workstreams.md](../docs/workstreams.md) for who builds what.

## Run it

```bash
cd web
npm install
npm run dev      # open http://localhost:5173
npm test         # runtime + code generation tests
npm run build    # typecheck + production build
```

To test the real-robot path without hardware, start the network stub ESP32
(`cd shared && npm install && npm run fake-esp32`, see `shared/README.md`),
switch the app to **Real robot**, and connect to `localhost`.

Press **Run**: the starter program drives the pretend robot in a square, each
block lights up while it runs, and the panel shows the commands sent.
**STOP** halts it at any point.

## Folders and who owns them

Each folder under `src/` belongs to one workstream from the architecture diagram, so pull requests
for different parts don't collide. CI checks that every file sits in a folder some workstream owns.

| Folder                                    | Workstream                                | Diagram                                          |
| ----------------------------------------- | ----------------------------------------- | ------------------------------------------------ |
| `src/main.tsx`                            | WS0 Contracts and scaffold                | entry point                                      |
| `src/app/`, `src/setup/`, `src/index.css` | WS9 App shell and UI                      | layout, top bar, setup screen                    |
| `src/sim/`                                | WS10 Simulator                            | top-down Roomba on a grid                        |
| `src/levels/`                             | WS11 Challenge cards and levels (stretch) | not in the diagram                               |
| `src/frames/`                             | WS1 Phone capture                         | end of T3 and R2                                 |
| `src/vision/`                             | WS2 Vision module                         | Image model, classifier, saved examples (T4, R3) |
| `src/teach/`                              | WS3 Teach panel                           | Teach panel (T2, T5)                             |
| `src/blocks/`                             | WS4 Block editor                          | Block editor (R1)                                |
| `src/runtime/`, `src/robot/`, `src/run/`  | WS5 Runtime and run controls              | Program runtime, Run controls (R4)               |
| `capture/`                                | WS1 Phone capture                         | the phone's page (start of T3 and R2)            |

Empty folders have a README saying which issues fill them.

## How it fits together

| File | What it does |
| --- | --- |
| `src/robot/types.ts` | The `Robot` interface. The fake robot, simulator and real ESP32 connection all implement it. |
| `src/robot/fakeRobot.ts` | Pretend Roomba: turns `drive` into encoder counts and a pose. Use it until the real robot works. |
| `src/robot/wsRobot.ts` | The real Roomba via the ESP32 WebSocket: contract messages, auto-reconnect, connection status (`connected` / `silent` / `reconnecting`). |
| `src/robot/simWorld.ts` | Simulator arena for the fake robot: walls, boxes, collisions and front-bumper sensing. |
| `src/robot/odometry.ts` | Works out the robot's position from its wheel encoders; same for both robots. |
| `src/robot/encoders.ts` | Roomba encoder maths (mm per count, turn counts, 16-bit wraparound). |
| `src/sim/SimulatorView.tsx` | Top-down view of the simulated Roomba, its trail and bumpers. |
| `src/levels/` | The levels, the path tracker that judges them, and `TrackView` (map of a level's path from odometry). |
| `src/blocks/blocks.ts` | Block definitions and the code each one generates. |
| `src/blocks/toolbox.ts` | The block menu and the starter program. |
| `src/runtime/runtime.ts` | Runs generated code in JS-Interpreter: encoder-based moves, 200 ms drive heartbeat, highlighting, STOP, "robot not answering" timeout. |
| `src/blocks/BlocklyWorkspace.tsx` | Mounts Blockly (zelos renderer, local media so it works offline). |
| `src/app/App.tsx` | The app shell: wires the panels together. Temporary layout for now. |

### Plugging in the simulator or the real robot

Implement `Robot` and pass it to `ProgramRunner` instead of `createFakeRobot()`
in `src/app/App.tsx`. Nothing in the blocks or runtime needs to change.

### Adding a block

1. Define it in `defineBlocks()` in `src/blocks/blocks.ts` and add its generator.
2. If it needs a new robot action, add an async function in `installApi()` in
   `src/runtime/runtime.ts`.
3. Add it to `src/blocks/toolbox.ts`.

### Tuning on the real floor

`DEFAULT_CONFIG` in `src/runtime/runtime.ts`: `distanceScale` and `turnScale`
correct short or long moves and turns; `driveSpeed` and `turnSpeed` set speeds.

## Levels

Each level shows a path on screen; the kid writes code that makes the robot
drive the same shape, wherever it's placed in the room. No floor markings.

- The robot's position comes from its wheel encoders (`src/robot/odometry.ts`),
  so this works the same for the fake robot and the real Roomba.
- `src/app/levels/pathTracker.ts` fails the level if the robot drifts more than the
  tolerance (default 15 cm) from the path, and only counts the goal if the robot
  followed the whole path (no shortcuts).
- Levels live in `src/app/levels/levels.ts` as data: path in steps, allowed blocks,
  tolerance, bonus-star block count, hint. Add a level by adding an entry, and
  add its solution to `src/app/levels/levels.test.ts` so the tests prove it's solvable.
- With the real robot there's no automatic reset: carry it back to the start
  (facing the same way) before each try.

Dev tip: in `npm run dev`, the browser console has `workspace` and
`loadProgram(json)` for loading block programs quickly.
