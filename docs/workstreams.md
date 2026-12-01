<!-- Generated from workstreams.json by tools/workstreams.py. Edit that file, not this one. -->

# Workstreams

The work, split along the parts of [the architecture diagram](../architecture.svg). Each workstream owns some of the diagram's components and the steps between them; each task is a GitHub issue titled `[ID]`, labelled `stream:<key>`, in the workstream's milestone. To change the plan, edit `workstreams.json` and the issues follow.

Pick up a task by adding `agent-ready:<your username>` to its issue. Then build it yourself, or add `agent-queue` to have the agent build it. Tasks marked **person** need hardware or a decision, so the agent skips them.

## The system, end to end

Phone (camera, HTTPS capture page) --WSS over local Wi-Fi--> Laptop relay (Node) --WS on loopback--> Smartboard tab [Teach panel, Block editor, Run controls, Vision module, Program runtime, all in memory in one tab] --WS over local Wi-Fi--> ESP32-S3 --UART 115200 8N1 (Serial1, TX GPIO 17, RX GPIO 18) via mini-DIN--> Roomba 650. Sensor data flows back ESP32 -> tab on the same WebSocket.

## Overview

| Workstream | Owns in the diagram | Steps | Tasks | Works in |
| --- | --- | --- | --- | --- |
| **WS0 Contracts and scaffold** (`stream:contracts`) | — | — | 5 | `web/package.json`, `web/package-lock.json`, `web/tsconfig*.json`, `web/vite.config.ts`, `web/index.html`, `web/.oxlintrc.json`, `web/.gitignore`, `web/README.md`, `web/public/`, `web/src/main.tsx`, `shared/`, `relay/package.json`, `firmware/platformio.ini`, `firmware/include/` |
| **WS1 Phone capture** (`stream:capture`) | Phone camera | T1, T3, R2 | 3 | `relay/`, `web/capture/`, `web/src/frames/` |
| **WS2 Vision module** (`stream:vision`) | Vision module, Image model, Nearest-example classifier, Saved examples | T4, R3 | 3 | `web/src/vision/`, `web/public/models/`, `web/scripts/fetch-model.mjs` |
| **WS3 Teach panel** (`stream:teach`) | Teach panel | T2, T5 | 2 | `web/src/teach/` |
| **WS4 Block editor** (`stream:blocks`) | Block editor | R1 | 4 | `web/src/blocks/` |
| **WS5 Program runtime and run controls** (`stream:runtime`) | Program runtime, Run controls | R4 | 4 | `web/src/runtime/`, `web/src/robot/`, `web/src/run/` |
| **WS6 ESP32 firmware** (`stream:firmware`) | ESP32 | R5 | 4 | `firmware/`, `firmware-idf/` |
| **WS7 Robot hardware** (`stream:hardware`) | Roomba 650 | — | 4 | `docs/hardware.md` |
| **WS8 Integration and classroom demo** (`stream:integration`) | Student | — | 5 | `docs/` |
| **WS9 App shell and UI** (`stream:shell`) | Smartboard web app | — | 3 | `web/src/app/`, `web/src/index.css`, `web/src/setup/` |
| **WS10 Simulator** (`stream:simulator`) | — | — | 1 | `web/src/sim/` |
| **WS11 Challenge cards and levels** (`stream:levels`) | — | — | 0 | `web/src/levels/` |

## Timeline

From the planning doc: Roomba Coding Kit: Hackathon Planning Doc (28 Nov 2026). If a gate slips, cut scope rather than push the next phase.

| Phase | Hours | Gate | Tasks |
| --- | --- | --- | --- |
| Setup | hours 0 to 4 | blocks drive the simulator | WS0-1, WS0-2, WS0-3, WS0-4, WS7-1, WS8-3, WS9-1, WS10-1 |
| Core | hours 4 to 12 | the real Roomba runs a kid's program (the make-or-break milestone) | WS0-5, WS5-2, WS5-3, WS6-1, WS6-2, WS6-3, WS6-4, WS7-2, WS8-5, WS9-2 |
| Vision | hours 12 to 24 | teach an object, the robot reacts | WS1-1, WS1-2, WS1-3, WS2-1, WS2-2, WS2-3, WS3-1, WS3-2, WS4-1, WS4-2, WS4-3, WS5-1, WS7-3, WS8-1 |
| Polish | hours 24 to 36 | feature freeze at hour 36, only fixes after | WS4-4, WS5-4, WS7-4, WS8-2, WS9-3 |
| Ship | hours 36 to 48 | backup video by hour 40, pitch rehearsed 3 times on the demo floor | WS8-4 |

## Which workstreams wait on which

An arrow means a task in the second workstream needs a task in the first to be done.

```mermaid
flowchart LR
  WS0["WS0 Contracts and scaffold"]
  WS1["WS1 Phone capture"]
  WS2["WS2 Vision module"]
  WS3["WS3 Teach panel"]
  WS4["WS4 Block editor"]
  WS5["WS5 Program runtime and run controls"]
  WS6["WS6 ESP32 firmware"]
  WS7["WS7 Robot hardware"]
  WS8["WS8 Integration and classroom demo"]
  WS9["WS9 App shell and UI"]
  WS10["WS10 Simulator"]
  WS11["WS11 Challenge cards and levels"]
  WS0 --> WS1
  WS0 --> WS2
  WS0 --> WS5
  WS0 --> WS6
  WS0 --> WS8
  WS1 --> WS2
  WS1 --> WS3
  WS1 --> WS8
  WS2 --> WS3
  WS2 --> WS4
  WS2 --> WS5
  WS3 --> WS8
  WS3 --> WS9
  WS4 --> WS3
  WS4 --> WS5
  WS5 --> WS8
  WS5 --> WS9
  WS6 --> WS8
  WS7 --> WS8
  WS8 --> WS7
  WS9 --> WS3
  WS9 --> WS5
```

Tasks with no dependencies can start today: `WS0-1`, `WS0-2`, `WS0-4`, `WS4-3`, `WS5-4`, `WS7-1`, `WS7-2`, `WS7-3`, `WS8-3`, `WS9-1`, `WS10-1`.

## WS0 Contracts and scaffold

Agree the four message shapes and set up the projects, so every other stream can be built and tested against a stub in parallel.

- **Owns:** —
- **Works in:** `web/package.json`, `web/package-lock.json`, `web/tsconfig*.json`, `web/vite.config.ts`, `web/index.html`, `web/.oxlintrc.json`, `web/.gitignore`, `web/README.md`, `web/public/`, `web/src/main.tsx`, `shared/`, `relay/package.json`, `firmware/platformio.ini`, `firmware/include/`

| Task | Phase | Owner (planning doc) | Size | Who | Needs |
| --- | --- | --- | --- | --- | --- |
| **WS0-1** Message schemas for the four interfaces | Setup | Everyone | S | anyone or the agent | — |
| **WS0-2** Project scaffold: relay, and native tests for the firmware | Setup | Partner: app and camera | S | anyone or the agent | — |
| **WS0-3** Stubs for each seam | Setup | Partner: app and camera | M | anyone or the agent | WS0-1, WS0-2 |
| **WS0-4** Network and serving setup | Setup | Hardware team with Partner: app and camera | M | person | — |
| **WS0-5** CI jobs for the relay, shared schemas and firmware | Core | Repo owner | S | person | WS0-2 |

## WS1 Phone capture

Get frames from the phone camera to the vision module over the local Wi-Fi, without storing them anywhere.

- **Owns:** Phone camera; steps T1, T3, R2
- **Works in:** `relay/`, `web/capture/`, `web/src/frames/`

| Task | Phase | Owner (planning doc) | Size | Who | Needs |
| --- | --- | --- | --- | --- | --- |
| **WS1-1** Phone capture page | Vision | Partner: app and camera | M | anyone or the agent | WS0-1, WS0-2 |
| **WS1-2** Local relay server and the tab's frame client | Vision | Partner: app and camera | M | anyone or the agent | WS0-1, WS0-2 |
| **WS1-3** Test capture on the old Android/iphone phone | Vision | Partner: app and camera | S | person | WS1-1, WS1-2, WS0-4 |

## WS2 Vision module

Turn frames into feature vectors and match them against the student's saved examples, in the browser, in memory only.

- **Owns:** Vision module, Image model, Nearest-example classifier, Saved examples; steps T4, R3
- **Works in:** `web/src/vision/`, `web/public/models/`, `web/scripts/fetch-model.mjs`

| Task | Phase | Owner (planning doc) | Size | Who | Needs |
| --- | --- | --- | --- | --- | --- |
| **WS2-1** Image model: frame in, feature vector out | Vision | Partner: app and camera | M | anyone or the agent | WS0-2 |
| **WS2-2** Nearest-example classifier with a nothing class | Vision | Partner: app and camera | M | anyone or the agent | WS0-1, WS2-1 |
| **WS2-3** Vision module API and the frame loop | Vision | Partner: app and camera | S | anyone or the agent | WS2-2, WS1-2 |

## WS3 Teach panel

Let a student name an object, capture examples, and see it become a variable.

- **Owns:** Teach panel; steps T2, T5
- **Works in:** `web/src/teach/`

| Task | Phase | Owner (planning doc) | Size | Who | Needs |
| --- | --- | --- | --- | --- | --- |
| **WS3-1** Teach panel UI | Vision | Partner: app and camera | M | anyone or the agent | WS2-3, WS1-2, WS9-1 |
| **WS3-2** Taught objects become blocks and dropdown choices | Vision | Barha: blocks and runtime | S | anyone or the agent | WS3-1, WS4-1 |

## WS4 Block editor

The planning doc's twelve MVP blocks, kid-friendly and big enough for fingers. Eight exist (Start, Forward, Backward, Turn left, Turn right, Play song, Repeat, Wait); this adds When bumped, When I see, If I see and the object chip.

- **Owns:** Block editor; steps R1
- **Works in:** `web/src/blocks/`

| Task | Phase | Owner (planning doc) | Size | Who | Needs |
| --- | --- | --- | --- | --- | --- |
| **WS4-1** Seeing blocks: When I see, If I see, and object chips | Vision | Barha: blocks and runtime | M | anyone or the agent | WS2-3 |
| **WS4-2** Generate code for the Seeing blocks | Vision | Barha: blocks and runtime | S | anyone or the agent | WS4-1 |
| **WS4-3** 'When bumped' block | Vision | Barha: blocks and runtime | S | anyone or the agent | — |
| **WS4-4** Kid-proof the blocks for the smartboard | Polish | Barha: blocks and runtime | S | anyone or the agent | WS4-1, WS4-3 |

## WS5 Program runtime and run controls

Run the student's program safely, react to what the robot sees, and drive the Roomba.

- **Owns:** Program runtime, Run controls; steps R4
- **Works in:** `web/src/runtime/`, `web/src/robot/`, `web/src/run/`

| Task | Phase | Owner (planning doc) | Size | Who | Needs |
| --- | --- | --- | --- | --- | --- |
| **WS5-1** Event hats in the runtime: when I see, if I see, when bumped | Vision | Barha: blocks and runtime | M | anyone or the agent | WS4-2, WS4-3, WS2-3 |
| **WS5-2** Robot link to the ESP32 | Core | Partner: app and camera | M | anyone or the agent | WS0-3 |
| **WS5-3** Run and STOP: simulator first, real robot on purpose | Core | Partner: app and camera | S | anyone or the agent | WS5-2, WS9-1 |
| **WS5-4** Smartboard songs on the sound packet | Polish | Partner: app and camera | S | anyone or the agent | — |

## WS6 ESP32 firmware

Bridge Wi-Fi to the Roomba's serial port, and stop the robot if the laptop goes quiet.

- **Owns:** ESP32; steps R5
- **Works in:** `firmware/`, `firmware-idf/`

| Task | Phase | Owner (planning doc) | Size | Who | Needs |
| --- | --- | --- | --- | --- | --- |
| **WS6-1** Wi-Fi and WebSocket server | Core | Hardware team | M | anyone or the agent | WS0-1, WS0-2 |
| **WS6-2** Roomba Open Interface driver | Core | Hardware team | M | anyone or the agent | WS6-1 |
| **WS6-3** Sensor stream | Core | Hardware team | M | anyone or the agent | WS6-2 |
| **WS6-4** Watchdog | Core | Hardware team | S | anyone or the agent | WS6-2 |

## WS7 Robot hardware

Wire, power and mount everything on the Roomba safely.

- **Owns:** Roomba 650
- **Works in:** `docs/hardware.md`

| Task | Phase | Owner (planning doc) | Size | Who | Needs |
| --- | --- | --- | --- | --- | --- |
| **WS7-1** Serial cable with level shifting | Setup | Hardware team | M | person | — |
| **WS7-2** Power for the ESP32 | Core | Hardware team | S | person | — |
| **WS7-3** Phone mount | Vision | Hardware team | S | person | — |
| **WS7-4** Tune moves on the demo floor, battery plan and test track | Polish | Hardware team | S | person | WS8-5 |

## WS8 Integration and classroom demo

Prove the whole Teach and Run loop works for a student, privately, in a real room.

- **Owns:** Student
- **Works in:** `docs/`

| Task | Phase | Owner (planning doc) | Size | Who | Needs |
| --- | --- | --- | --- | --- | --- |
| **WS8-1** Hour 24 gate: teach an object, the robot reacts | Vision | Everyone | M | person | WS3-2, WS5-1, WS7-3, WS1-3, WS8-5 |
| **WS8-2** Privacy check | Polish | Everyone | S | person | WS8-1 |
| **WS8-3** Lock the hour-one decisions and answer the open questions | Setup | Everyone | S | person | — |
| **WS8-4** Demo script, slides, backup video and rehearsal | Ship | Pitch lead, with everyone | M | person | WS8-1 |
| **WS8-5** Hour 12 gate: the real Roomba runs a kid's program | Core | Everyone | S | person | WS5-2, WS5-3, WS6-3, WS6-4, WS7-1, WS7-2, WS0-4 |

## WS9 App shell and UI

The single touch-screen page: Code and Teach modes, the top bar, the teacher setup screen, and kid-friendly styling and errors.

- **Owns:** Smartboard web app
- **Works in:** `web/src/app/`, `web/src/index.css`, `web/src/setup/`

| Task | Phase | Owner (planning doc) | Size | Who | Needs |
| --- | --- | --- | --- | --- | --- |
| **WS9-1** Page layout, top bar and Code / Teach modes | Setup | Partner: app and camera | M | anyone or the agent | — |
| **WS9-2** Teacher setup screen | Core | Partner: app and camera | M | anyone or the agent | WS9-1, WS5-2 |
| **WS9-3** Smartboard styling and friendly errors | Polish | Partner: app and camera | M | anyone or the agent | WS9-1, WS3-1, WS5-3 |

## WS10 Simulator

A top-down Roomba on a grid that shows what a program will do. The runtime cannot tell it from the real robot.

- **Owns:** —
- **Works in:** `web/src/sim/`

| Task | Phase | Owner (planning doc) | Size | Who | Needs |
| --- | --- | --- | --- | --- | --- |
| **WS10-1** Top-down simulator view | Setup | Partner: app and camera | S | anyone or the agent | — |

## WS11 Challenge cards and levels

The planning doc's stretch goal 'challenge cards' (Polish phase, dropped first if a gate slips). Tracked in issue #31 with PR #32. Level code goes in web/src/levels/; the PR's TrackView.tsx should move there or build on the simulator view (WS10-1).

- **Owns:** —
- **Works in:** `web/src/levels/`
