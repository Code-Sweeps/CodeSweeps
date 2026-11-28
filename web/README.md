# Roomba Coder: web app

Kids build programs with Scratch-style blocks; the runtime drives the Roomba.
See the planning doc for the full design and the robot contract.

## Run it

```bash
cd web
npm install
npm run dev      # open http://localhost:5173
npm test         # runtime + code generation tests
npm run build    # typecheck + production build
```

Press **Run**: the starter program drives the pretend robot in a square, each
block lights up while it runs, and the panel shows the commands sent.
**STOP** halts it at any point.

## How it fits together

| File | What it does |
| --- | --- |
| `src/robot/types.ts` | The `Robot` interface. The fake robot, simulator and real ESP32 connection all implement it. |
| `src/robot/fakeRobot.ts` | Pretend Roomba: turns `drive` into encoder counts and a pose. Use it until the real robot works. |
| `src/robot/encoders.ts` | Roomba encoder maths (mm per count, turn counts, 16-bit wraparound). |
| `src/blocks/blocks.ts` | Block definitions and the code each one generates. |
| `src/blocks/toolbox.ts` | The block menu and the starter program. |
| `src/runtime/runtime.ts` | Runs generated code in JS-Interpreter: encoder-based moves, 200 ms drive heartbeat, highlighting, STOP, "robot not answering" timeout. |
| `src/components/BlocklyWorkspace.tsx` | Mounts Blockly (zelos renderer, local media so it works offline). |
| `src/App.tsx` | Temporary page wiring it all together. |

### Plugging in the simulator or the real robot

Implement `Robot` and pass it to `ProgramRunner` instead of `createFakeRobot()`
in `App.tsx`. Nothing in the blocks or runtime needs to change.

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
- `src/levels/pathTracker.ts` fails the level if the robot drifts more than the
  tolerance (default 15 cm) from the path, and only counts the goal if the robot
  followed the whole path (no shortcuts).
- Levels live in `src/levels/levels.ts` as data: path in steps, allowed blocks,
  tolerance, bonus-star block count, hint. Add a level by adding an entry, and
  add its solution to `src/levels/levels.test.ts` so the tests prove it's solvable.
- With the real robot there's no automatic reset: carry it back to the start
  (facing the same way) before each try.

Dev tip: in `npm run dev`, the browser console has `workspace` and
`loadProgram(json)` for loading block programs quickly.
