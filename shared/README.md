# shared: contracts and stubs (WS0)

Owned by **WS0 Contracts and scaffold** (`stream:contracts`). These are the seams between the
workstreams, so each side can be built and tested without the other.

| Task                  | Issue | Goes here                                                      |
| --------------------- | ----- | -------------------------------------------------------------- |
| WS0-1 Message schemas | #2    | `schemas/`, `fixtures/`: frame, vision result, command, sensor |
| WS0-3 Stubs           | #4    | `stubs/`: fake ESP32 on the network, frames player             |

The in-tab fake robot already exists: `web/src/robot/fakeRobot.ts` (PR #28) implements the same
`Robot` interface as the real link. The stubs here test the wire format instead.
