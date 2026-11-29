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

The app connects to the robot by itself when it opens, at `ws://roomba.local/ws`
(the robot link in `firmware-idf/`). Programs still run in the simulator until
you choose **Real robot** in **Teacher corner**. If `roomba.local` isn't found,
type the robot's IP address there, or open `http://localhost:5173/?robot=<esp32-ip>`.

To test the real-robot path without hardware, start the network stub ESP32
(`cd shared && npm install && npm run fake-esp32`, see `shared/README.md`) and
open `http://localhost:5173/?robot=localhost:81`.

Press **Run**: the starter program drives the pretend robot in a square, each
block lights up while it runs, and the panel shows the commands sent.
**STOP** halts it at any point; Escape and space press STOP too.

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
| `src/robot/esp32Robot.ts` | The real Roomba via the ESP32 WebSocket (`createEsp32Robot(url)`): contract messages, auto-reconnect, connection status (`connected` / `silent` / `reconnecting`), stop on page close. |
| `src/run/RunControls.tsx` | Run, STOP (also Escape and space), and which robot is on (badge or connection light), for the top bar. |
| `src/setup/SetupScreen.tsx` | Teacher setup in Teacher corner: simulator / real robot, robot address and Beep, camera test, reset. |
| `src/app/robotSession.ts` | The robots for the visit and the teacher's simulator / real robot choice, shared by the play pages and setup. |
| `src/robot/simWorld.ts` | Optional walls and boxes for the fake robot, with collisions and front-bumper sensing. The play page doesn't use them: the floor is open. |
| `src/levels/odometry.ts` | Works out the robot's position from its wheel encoders; same for both robots. |
| `src/robot/encoders.ts` | Roomba encoder maths (mm per count, turn counts, 16-bit wraparound). |
| `src/sim/SimulatorView.tsx` | Top-down canvas of the simulated Roomba in a walled arena. Not shown at the moment: free play uses `TrackView` like the levels. |
| `src/levels/` | The levels, the path tracker that judges them, and `TrackView` (map of a level's path from odometry). |
| `src/blocks/blocks.ts` | Block definitions and the code each one generates. |
| `src/blocks/toolbox.ts` | The block menu and the starter program. |
| `src/runtime/runtime.ts` | Runs generated code in JS-Interpreter: encoder-based moves, 200 ms drive heartbeat, highlighting, STOP, "robot not answering" timeout. |
| `src/blocks/BlocklyWorkspace.tsx` | Mounts Blockly (zelos renderer, local media so it works offline). |
| `src/app/App.tsx` | The app shell: picks the page from the URL hash (home, play, free play, teacher corner, level maker). |
| `src/app/PlayPage.tsx` | One level or free play: the runners, the track view (free play has a star to drive to), camera and results. Runs on the robot the teacher chose. |

### Plugging in the simulator or the real robot

Both robots implement `Robot` and are created once
(`src/app/robotSession.ts`); the teacher picks which one programs run on in Teacher corner.
Nothing in the blocks or runtime needs to change.

### Adding a block

1. Define it in `defineBlocks()` in `src/blocks/blocks.ts` and add its generator.
2. If it needs a new robot action, add an async function in `installApi()` in
   `src/runtime/runtime.ts`.
3. Add it to `src/blocks/toolbox.ts`.

### Tuning on the real floor

`DEFAULT_CONFIG` in `src/runtime/runtime.ts`: `distanceScale` and `turnScale`
correct short or long moves and turns; `driveSpeed` and `turnSpeed` set speeds.

Dev tip: in `npm run dev`, the browser console has `workspace` and
`loadProgram(json)` for loading block programs quickly.
