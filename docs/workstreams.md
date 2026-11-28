<!-- Generated from workstreams.json by tools/workstreams.py. Edit that file, not this one. -->

# Workstreams

The work, split along the parts of [the architecture diagram](../architecture.svg). Each workstream owns some of the diagram's components and the steps between them; each task is a GitHub issue titled `[ID]`, labelled `stream:<key>`, in the workstream's milestone. To change the plan, edit `workstreams.json` and the issues follow.

Pick up a task by adding `agent-ready:<your username>` to its issue. Then build it yourself, or add `agent-queue` to have the agent build it. Tasks marked **person** need hardware or a decision, so the agent skips them.

## Overview

| Workstream | Owns in the diagram | Steps | Tasks | Works in |
| --- | --- | --- | --- | --- |
| **WS0 Contracts and scaffold** (`stream:contracts`) | Smartboard web app | — | 4 | `shared/`, `web/package.json`, `web/vite.config.*`, `firmware/platformio.ini`, `.github/workflows/` |
| **WS1 Phone capture** (`stream:capture`) | Phone camera | T1, T3, R2 | 3 | `relay/`, `web/capture/` |
| **WS2 Vision module** (`stream:vision`) | Vision module, Image model, Nearest-example classifier, Saved examples | T4, R3 | 3 | `web/src/vision/` |
| **WS3 Teach panel** (`stream:teach`) | Teach panel | T2, T5 | 2 | `web/src/teach/` |
| **WS4 Block editor** (`stream:blocks`) | Block editor | R1 | 2 | `web/src/blocks/` |
| **WS5 Program runtime and run controls** (`stream:runtime`) | Program runtime, Run controls | R4 | 3 | `web/src/runtime/`, `web/src/run/` |
| **WS6 ESP32 firmware** (`stream:firmware`) | ESP32 | R5 | 4 | `firmware/` |
| **WS7 Robot hardware** (`stream:hardware`) | Roomba 650 | — | 3 | `docs/hardware.md` |
| **WS8 Integration and classroom demo** (`stream:integration`) | Student | — | 2 | `docs/` |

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
  WS0 --> WS1
  WS0 --> WS2
  WS0 --> WS4
  WS0 --> WS5
  WS0 --> WS6
  WS1 --> WS3
  WS1 --> WS8
  WS2 --> WS3
  WS2 --> WS4
  WS3 --> WS8
  WS4 --> WS3
  WS4 --> WS5
  WS5 --> WS8
  WS6 --> WS8
  WS7 --> WS8
```

Tasks with no dependencies can start today: `WS0-1`, `WS0-2`, `WS0-4`, `WS7-1`, `WS7-2`, `WS7-3`.

## WS0 Contracts and scaffold

Agree the four message shapes and set up the projects, so every other stream can be built and tested against a stub in parallel.

- **Owns:** Smartboard web app
- **Works in:** `shared/`, `web/package.json`, `web/vite.config.*`, `firmware/platformio.ini`, `.github/workflows/`

| Task | Size | Who | Needs |
| --- | --- | --- | --- |
| **WS0-1** Message schemas for the four interfaces | S | anyone or the agent | — |
| **WS0-2** Project scaffold: web app and firmware | M | anyone or the agent | — |
| **WS0-3** Stubs for each seam | M | anyone or the agent | WS0-1, WS0-2 |
| **WS0-4** Network and serving setup | M | person | — |

## WS1 Phone capture

Get frames from the phone camera to the vision module over the local Wi-Fi, without storing them anywhere.

- **Owns:** Phone camera; steps T1, T3, R2
- **Works in:** `relay/`, `web/capture/`

| Task | Size | Who | Needs |
| --- | --- | --- | --- |
| **WS1-1** Phone capture page | M | anyone or the agent | WS0-1, WS0-2 |
| **WS1-2** Local relay server | M | anyone or the agent | WS0-1, WS0-2 |
| **WS1-3** Test capture on the old Android phone | S | person | WS1-1, WS1-2, WS0-4 |

## WS2 Vision module

Turn frames into feature vectors and match them against the student's saved examples, in the browser, in memory only.

- **Owns:** Vision module, Image model, Nearest-example classifier, Saved examples; steps T4, R3
- **Works in:** `web/src/vision/`

| Task | Size | Who | Needs |
| --- | --- | --- | --- |
| **WS2-1** Image model: frame in, feature vector out | M | anyone or the agent | WS0-2 |
| **WS2-2** Nearest-example classifier with a nothing class | M | anyone or the agent | WS0-1, WS2-1 |
| **WS2-3** Vision store for the other parts of the page | S | anyone or the agent | WS2-2 |

## WS3 Teach panel

Let a student name an object, capture examples, and see it become a variable.

- **Owns:** Teach panel; steps T2, T5
- **Works in:** `web/src/teach/`

| Task | Size | Who | Needs |
| --- | --- | --- | --- |
| **WS3-1** Teach panel UI | M | anyone or the agent | WS2-3, WS1-2 |
| **WS3-2** New variable becomes a block | S | anyone or the agent | WS3-1, WS4-1 |

## WS4 Block editor

Drag-and-drop blocks for the kit, including a block for every taught variable.

- **Owns:** Block editor; steps R1
- **Works in:** `web/src/blocks/`

| Task | Size | Who | Needs |
| --- | --- | --- | --- |
| **WS4-1** Kit blocks in Blockly | M | anyone or the agent | WS0-2, WS2-3 |
| **WS4-2** Generate code for the runtime | S | anyone or the agent | WS4-1 |

## WS5 Program runtime and run controls

Run the student's program safely, react to what the robot sees, and drive the Roomba.

- **Owns:** Program runtime, Run controls; steps R4
- **Works in:** `web/src/runtime/`, `web/src/run/`

| Task | Size | Who | Needs |
| --- | --- | --- | --- |
| **WS5-1** Step-by-step interpreter with stop | M | anyone or the agent | WS0-3, WS4-2 |
| **WS5-2** Robot link to the ESP32 | M | anyone or the agent | WS0-3 |
| **WS5-3** Run controls | S | anyone or the agent | WS5-1, WS5-2 |

## WS6 ESP32 firmware

Bridge Wi-Fi to the Roomba's serial port, and stop the robot if the laptop goes quiet.

- **Owns:** ESP32; steps R5
- **Works in:** `firmware/`

| Task | Size | Who | Needs |
| --- | --- | --- | --- |
| **WS6-1** Wi-Fi and WebSocket server | M | anyone or the agent | WS0-1, WS0-2 |
| **WS6-2** Roomba Open Interface driver | M | anyone or the agent | WS6-1 |
| **WS6-3** Sensor stream | M | anyone or the agent | WS6-2 |
| **WS6-4** Watchdog | S | anyone or the agent | WS6-2 |

## WS7 Robot hardware

Wire, power and mount everything on the Roomba safely.

- **Owns:** Roomba 650
- **Works in:** `docs/hardware.md`

| Task | Size | Who | Needs |
| --- | --- | --- | --- |
| **WS7-1** Serial cable with level shifting | M | person | — |
| **WS7-2** Power for the ESP32 | S | person | — |
| **WS7-3** Phone mount | S | person | — |

## WS8 Integration and classroom demo

Prove the whole Teach and Run loop works for a student, privately, in a real room.

- **Owns:** Student
- **Works in:** `docs/`

| Task | Size | Who | Needs |
| --- | --- | --- | --- |
| **WS8-1** End-to-end teach and run | M | person | WS3-2, WS5-3, WS6-4, WS7-1, WS7-2, WS7-3, WS1-3 |
| **WS8-2** Privacy check | S | person | WS8-1 |
