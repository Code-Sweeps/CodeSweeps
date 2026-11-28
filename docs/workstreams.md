<!-- Generated from workstreams.json by tools/workstreams.py. Edit that file, not this one. -->

# Workstreams

The work, split along the parts of [the architecture diagram](../architecture.svg). Each workstream owns some of the diagram's components and the steps between them; each task is a GitHub issue titled `[ID]`, labelled `stream:<key>`, in the workstream's milestone. To change the plan, edit `workstreams.json` and the issues follow.

Pick up a task by adding `agent-ready:<your username>` to its issue. Then build it yourself, or add `agent-queue` to have the agent build it. Tasks marked **person** need hardware or a decision, so the agent skips them.

## The system, end to end

Phone (camera, HTTPS capture page) --WSS over local Wi-Fi--> Laptop relay (Node) --WS on loopback--> Smartboard tab [Teach panel, Block editor, Run controls, Vision module, Program runtime, all in memory in one tab] --WS over local Wi-Fi--> ESP32-S3 --UART 115200 8N1 (Serial1, TX GPIO 17, RX GPIO 18) via mini-DIN--> Roomba 650. Sensor data flows back ESP32 -> tab on the same WebSocket.

## Overview

| Workstream | Owns in the diagram | Steps | Tasks | Works in |
| --- | --- | --- | --- | --- |
| **WS0 Contracts and scaffold** (`stream:contracts`) | Smartboard web app | — | 5 | `web/package.json`, `web/package-lock.json`, `web/tsconfig*.json`, `web/vite.config.ts`, `web/index.html`, `web/.oxlintrc.json`, `web/.gitignore`, `web/README.md`, `web/public/`, `web/src/main.tsx`, `web/src/index.css`, `web/src/app/`, `shared/`, `relay/package.json`, `firmware/platformio.ini`, `firmware/include/` |
| **WS1 Phone capture** (`stream:capture`) | Phone camera | T1, T3, R2 | 3 | `relay/`, `web/capture/`, `web/src/frames/` |
| **WS2 Vision module** (`stream:vision`) | Vision module, Image model, Nearest-example classifier, Saved examples | T4, R3 | 3 | `web/src/vision/`, `web/public/models/`, `web/scripts/fetch-model.mjs` |
| **WS3 Teach panel** (`stream:teach`) | Teach panel | T2, T5 | 2 | `web/src/teach/` |
| **WS4 Block editor** (`stream:blocks`) | Block editor | R1 | 2 | `web/src/blocks/` |
| **WS5 Program runtime and run controls** (`stream:runtime`) | Program runtime, Run controls | R4 | 3 | `web/src/runtime/`, `web/src/robot/`, `web/src/run/` |
| **WS6 ESP32 firmware** (`stream:firmware`) | ESP32 | R5 | 4 | `firmware/`, `firmware-idf/` |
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
  WS0 --> WS5
  WS0 --> WS6
  WS1 --> WS2
  WS1 --> WS3
  WS1 --> WS8
  WS2 --> WS3
  WS2 --> WS4
  WS2 --> WS5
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
- **Works in:** `web/package.json`, `web/package-lock.json`, `web/tsconfig*.json`, `web/vite.config.ts`, `web/index.html`, `web/.oxlintrc.json`, `web/.gitignore`, `web/README.md`, `web/public/`, `web/src/main.tsx`, `web/src/index.css`, `web/src/app/`, `shared/`, `relay/package.json`, `firmware/platformio.ini`, `firmware/include/`

| Task | Runs on | Size | Who | Needs |
| --- | --- | --- | --- | --- |
| **WS0-1** Message schemas for the four interfaces | Nowhere at run time: these files are the contract | S | anyone or the agent | — |
| **WS0-2** Project scaffold: relay, and native tests for the firmware | relay/: Node 22 on the laptop | S | anyone or the agent | — |
| **WS0-3** Stubs for each seam | Laptop (Node scripts) and the smartboard tab (fake vision) | M | anyone or the agent | WS0-1, WS0-2 |
| **WS0-4** Network and serving setup | The travel router, the laptop, the phone and the ESP32 | M | person | — |
| **WS0-5** CI jobs for the relay, shared schemas and firmware | GitHub Actions | S | person | WS0-2 |

## WS1 Phone capture

Get frames from the phone camera to the vision module over the local Wi-Fi, without storing them anywhere.

- **Owns:** Phone camera; steps T1, T3, R2
- **Works in:** `relay/`, `web/capture/`, `web/src/frames/`

| Task | Runs on | Size | Who | Needs |
| --- | --- | --- | --- | --- |
| **WS1-1** Phone capture page | Chrome on the old Android phone, mounted on the Roomba | M | anyone or the agent | WS0-1, WS0-2 |
| **WS1-2** Local relay server and the tab's frame client | Node 22 on the laptop (relay/), and the smartboard tab (web/src/frames/) | M | anyone or the agent | WS0-1, WS0-2 |
| **WS1-3** Test capture on the old Android phone | The real phone, travel router and laptop | S | person | WS1-1, WS1-2, WS0-4 |

## WS2 Vision module

Turn frames into feature vectors and match them against the student's saved examples, in the browser, in memory only.

- **Owns:** Vision module, Image model, Nearest-example classifier, Saved examples; steps T4, R3
- **Works in:** `web/src/vision/`, `web/public/models/`, `web/scripts/fetch-model.mjs`

| Task | Runs on | Size | Who | Needs |
| --- | --- | --- | --- | --- |
| **WS2-1** Image model: frame in, feature vector out | The smartboard tab, on the laptop's GPU through TensorFlow | M | anyone or the agent | WS0-2 |
| **WS2-2** Nearest-example classifier with a nothing class | The smartboard tab, in memory | M | anyone or the agent | WS0-1, WS2-1 |
| **WS2-3** Vision store and the frame loop | The smartboard tab | S | anyone or the agent | WS2-2, WS1-2 |

## WS3 Teach panel

Let a student name an object, capture examples, and see it become a variable.

- **Owns:** Teach panel; steps T2, T5
- **Works in:** `web/src/teach/`

| Task | Runs on | Size | Who | Needs |
| --- | --- | --- | --- | --- |
| **WS3-1** Teach panel UI | The smartboard tab, used by touch | M | anyone or the agent | WS2-3, WS1-2 |
| **WS3-2** New variable becomes a block | The smartboard tab | S | anyone or the agent | WS3-1, WS4-1 |

## WS4 Block editor

Drag-and-drop blocks for the kit, including a block for every taught variable.

- **Owns:** Block editor; steps R1
- **Works in:** `web/src/blocks/`

| Task | Runs on | Size | Who | Needs |
| --- | --- | --- | --- | --- |
| **WS4-1** Add the 'when I see' block to the existing blocks | The smartboard tab, in the Blockly workspace mounted by `web/src/blocks/BlocklyWorkspace | S | anyone or the agent | WS2-3 |
| **WS4-2** Generate code for 'when I see' | The smartboard tab | S | anyone or the agent | WS4-1 |

## WS5 Program runtime and run controls

Run the student's program safely, react to what the robot sees, and drive the Roomba.

- **Owns:** Program runtime, Run controls; steps R4
- **Works in:** `web/src/runtime/`, `web/src/robot/`, `web/src/run/`

| Task | Runs on | Size | Who | Needs |
| --- | --- | --- | --- | --- |
| **WS5-1** Fire 'when I see' handlers in the runtime | The smartboard tab, in `web/src/runtime/runtime | M | anyone or the agent | WS4-2, WS2-3 |
| **WS5-2** Robot link to the ESP32 | The smartboard tab (http://localhost), connecting across the local Wi-Fi to the ESP32 | M | anyone or the agent | WS0-3 |
| **WS5-3** Run controls | The smartboard tab, in `#run` | S | anyone or the agent | WS5-1, WS5-2 |

## WS6 ESP32 firmware

Bridge Wi-Fi to the Roomba's serial port, and stop the robot if the laptop goes quiet.

- **Owns:** ESP32; steps R5
- **Works in:** `firmware/`, `firmware-idf/`

| Task | Runs on | Size | Who | Needs |
| --- | --- | --- | --- | --- |
| **WS6-1** Wi-Fi and WebSocket server | The ESP32-S3 (Arduino core on PlatformIO, `esp32s3` environment) | M | anyone or the agent | WS0-1, WS0-2 |
| **WS6-2** Roomba Open Interface driver | The ESP32-S3, writing to `Serial1` (TX GPIO 17 to Roomba pin 3, RX GPIO 18 from pin 4 through the divider) | M | anyone or the agent | WS6-1 |
| **WS6-3** Sensor stream | The ESP32-S3, reading `Serial1` | M | anyone or the agent | WS6-2 |
| **WS6-4** Watchdog | The ESP32-S3 main loop | S | anyone or the agent | WS6-2 |

## WS7 Robot hardware

Wire, power and mount everything on the Roomba safely.

- **Owns:** Roomba 650
- **Works in:** `docs/hardware.md`

| Task | Runs on | Size | Who | Needs |
| --- | --- | --- | --- | --- |
| **WS7-1** Serial cable with level shifting | Between the Roomba's 7-pin mini-DIN port and the ESP32 | M | person | — |
| **WS7-2** Power for the ESP32 | On the Roomba | S | person | — |
| **WS7-3** Phone mount | The top of the Roomba | S | person | — |

## WS8 Integration and classroom demo

Prove the whole Teach and Run loop works for a student, privately, in a real room.

- **Owns:** Student
- **Works in:** `docs/`

| Task | Runs on | Size | Who | Needs |
| --- | --- | --- | --- | --- |
| **WS8-1** End-to-end teach and run | The whole kit | M | person | WS3-2, WS5-3, WS6-4, WS6-3, WS7-1, WS7-2, WS7-3, WS1-3 |
| **WS8-2** Privacy check | The whole kit | S | person | WS8-1 |
