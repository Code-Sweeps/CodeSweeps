# shared: contracts and stubs (WS0)

Owned by **WS0 Contracts and scaffold** (`stream:contracts`). These are the seams between the
workstreams, so each side can be built and tested without the other.

| Task                  | Issue | Goes here                                                      |
| --------------------- | ----- | -------------------------------------------------------------- |
| WS0-1 Message schemas | #2    | `schemas/`, `fixtures/`: frame, vision result, command, sensor |
| WS0-3 Stubs           | #4    | `stubs/`: fake ESP32 on the network, frames player             |

The in-tab fake robot already exists: `web/src/robot/fakeRobot.ts` (PR #28) implements the same
`Robot` interface as the real link. The stubs here test the wire format instead.

## Stubs

Install once with `npm install` in this folder (Node 24 or newer). `npm test` runs the stubs' tests.

### `stubs/fake-esp32.mjs`: a pretend ESP32 and Roomba

Replaces the ESP32 in the topology: the web app's robot link (`web/src/robot/wsRobot.ts`) connects
to it exactly as it would to the firmware.

```bash
npm run fake-esp32            # ws://localhost:81, the firmware's port
npm run fake-esp32 -- 8181    # another port
```

- Accepts `drive`, `stop` and `sound` per the Interfaces section of `OVERVIEW.md`, and logs every
  rejected message (bad JSON, speeds outside -500..500 or not integers, unknown commands).
- Sends `{bumpLeft, bumpRight, encLeft, encRight}` 15 times a second. Encoders count while the
  wheels turn, with the same maths as `web/src/robot/encoders.ts`.
- Watchdog: no command for 500 ms stops the wheels and logs `watchdog stop`, like the firmware.
- Keys while running: `b`/`l`/`r` press both/left/right bumpers for 3 packets, `s` stops and
  resumes telemetry (to test "robot not answering"), `q` quits.

Message checks are hand-written until the WS0-1 schemas exist; then it should validate against
`schemas/command.schema.json`.
