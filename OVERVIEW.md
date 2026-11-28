# Classroom Robotics Kit: System Overview

A classroom robotics kit built from donated hardware. Students program a retired Roomba with code blocks on a smartboard, and teach it to recognise objects with a phone camera. Each object a student teaches becomes a named variable they can use in their code.

Every part is on its second life: a retired Roomba 650, an old Android phone, and an ESP32, driven from a classroom laptop and smartboard.

## Architecture

![System architecture](architecture.png)

How to read the diagram:

- **Orange** is Flow A, Teach (steps T1 to T5). **Blue** is Flow B, Run (steps R1 to R5).
- Dashed regions show where each part runs: on the Roomba, or on the laptop and smartboard.
- The orange `water_bottle` pill is the student-made variable. It is the link between the Teach panel and the block editor.

Items marked **[assumed]** were assumptions in the brief. Items marked **[suggested]** are choices added here to make the design concrete. Both lists are collected under [Assumptions to confirm](#assumptions-to-confirm).

## Hardware

| Part | Role | Connection |
|---|---|---|
| Roomba 650 (retired) | Drive motors, bump sensors, wheel encoders, speaker | 7-pin mini-DIN serial port to the ESP32 |
| Old Android phone | Camera, mounted on the Roomba facing forward | Wi-Fi to the laptop |
| ESP32 | Bridge between Wi-Fi and the Roomba's serial port | UART to the Roomba, Wi-Fi to the laptop |
| Smartboard (touch display) | Shows the web app; students touch it to teach and code | Display and touch from the laptop |
| Laptop **[assumed]** | Drives the smartboard and runs the web app | Wi-Fi to the phone and the ESP32 |

## Software components

| # | Component | Runs on | Built with | Job |
|---|---|---|---|---|
| 1a | Teach panel | Laptop browser | Web app | Live camera view, "new variable" name field, capture button, list of learned variables with example counts |
| 1b | Block editor | Laptop browser | Blockly **[assumed]** | Drag-and-drop code blocks; every learned variable appears as a block |
| 1c | Run controls | Laptop browser | Web app | Start, stop, and a live "robot sees: ___" readout |
| 2 | Vision module | Laptop browser | TensorFlow.js **[assumed]** | Pretrained image model turns each frame into a feature vector; a nearest-example classifier compares it to the saved examples and outputs a variable name and a confidence score |
| 3 | Program runtime | Laptop browser | JavaScript | Executes the blocks, checks "when I see [variable]" conditions against the vision output, issues drive commands |
| 4 | ESP32 firmware | ESP32 | Arduino or ESP-IDF | Receives commands over WebSocket **[assumed]**, translates them to Roomba serial commands, sends bump and encoder data back |

Components 1 to 3 all live in one browser tab, so they share data in memory with no network hop between them.

## Flow A: Teach

| Step | What happens | What travels |
|---|---|---|
| T1 | Student holds an object up to the phone camera | Object in view |
| T2 | Student types a variable name on the smartboard, e.g. `water_bottle` | Name |
| T3 | Student taps capture several times; frames go to the vision module | Captured frames |
| T4 | The image model turns each frame into a feature vector, stored under that variable name | Feature vectors |
| T5 | `water_bottle` appears as a new block in the block editor | The variable |

## Flow B: Run

| Step | What happens | What travels |
|---|---|---|
| R1 | Student builds a program, e.g. "when I see `water_bottle`: stop, play sound", and presses start | Program |
| R2 | Phone streams camera frames to the vision module | Live frames |
| R3 | Vision module outputs the matching variable and its confidence | Variable + confidence |
| R4 | Runtime triggers the matching blocks and sends drive commands | Drive commands |
| R5 | ESP32 forwards them to the Roomba; sensor events flow back to the runtime | Serial commands out, bump and encoder data back |

## Interfaces

These are the four seams where work can be split between teammates. The message shapes are **[suggested]**; agree on them first so each side can be built and tested against a stub.

**Phone to vision module (frames).** The phone opens a small capture page and sends downscaled frames over Wi-Fi. Simplest: JPEG frames at about 224 x 224, 5 to 10 per second, over a WebSocket relayed by the laptop's local server. WebRTC gives smoother video for the live view but takes longer to set up.

**Vision module to runtime (in memory).**

```json
{ "variable": "water_bottle", "confidence": 0.93 }
```

`variable` is `null` when nothing matches well enough.

**Runtime to ESP32 (WebSocket, JSON).**

```json
{ "cmd": "drive", "left": 150, "right": 150 }
{ "cmd": "stop" }
{ "cmd": "sound", "id": 0 }
```

Wheel speeds are in mm/s, from -500 to 500, which matches the Roomba's own units.

**ESP32 to runtime (WebSocket, JSON, 10 to 20 times per second).**

```json
{ "bumpLeft": false, "bumpRight": true, "encLeft": 1234, "encRight": 1250 }
```

## Privacy

Camera frames are processed locally. Only feature vectors are kept, in memory, and no images are stored or uploaded.

What makes that true in this design:

- Frames travel from the phone to the laptop over the local Wi-Fi only. No cloud service is involved, and the kit works with no internet connection.
- The image model runs in the browser, so recognition never needs a server.
- The saved examples are lists of numbers (roughly a thousand per example), not pictures. They live in the page's memory and disappear when the tab closes.
- If frames are relayed through a local server on the laptop, that server must pass them through without writing anything to disk.

## Assumptions to confirm

From the brief:

- A laptop drives the smartboard and runs the web app.
- The block editor is Blockly.
- The vision module runs in the browser with TensorFlow.js.
- The ESP32 receives commands over WebSocket.

Added here:

- Image model: MobileNet from `@tensorflow-models/mobilenet`, using its embedding output. Classifier: `@tensorflow-models/knn-classifier`. Together these are the teachable-classifier pattern with no training step, which is why teaching feels instant.
- Phone to laptop transport: JPEG frames over WebSocket (see Interfaces).
- Runtime: Blockly generates JavaScript, run step by step in JS-Interpreter so the stop button can halt a program mid-loop.
- Roomba in Safe mode, not Full mode, so its own cliff and wheel-drop protection stays on.

## Risks to test first

Ordered by how likely each is to cost hours late in the build.

1. **Network.** Shared or campus Wi-Fi often blocks devices from talking to each other, and an ESP32 cannot easily join an enterprise login network. Bring a travel router or use a hotspot, and put the laptop, phone and ESP32 on it.
2. **Browser security rules.** A phone browser only allows camera access on an HTTPS page (or localhost). An HTTPS page, in turn, is not allowed to open a plain `ws://` connection to the ESP32. One arrangement that satisfies both: the smartboard page is served from `http://localhost` on the laptop, and the phone's capture page is served by the same laptop over HTTPS with a self-signed certificate.
3. **Always seeing something.** A nearest-example classifier always picks its closest class. With one taught variable it will report that variable with full confidence at all times. Capture a built-in "nothing" class of the empty room at start-up, and treat results below a confidence threshold as `null`.
4. **Voltage levels.** The Roomba's serial lines are 0 to 5 V and the ESP32 is a 3.3 V part. Put a voltage divider or level shifter on the Roomba TXD to ESP32 RX line.
5. **Power.** The Roomba's Vpwr pins are raw battery voltage, limited to 200 mA continuous. Use a buck converter down to 5 V, or power the ESP32 from a USB power bank for the demo.
6. **Runaway robot.** Add a watchdog in the firmware: if no command arrives for about 500 ms, stop the wheels. This covers a closed laptop lid, a dropped Wi-Fi link, and a crashed tab.
7. **Lag.** Camera to motor delay grows with frame size and frame rate. Keep frames small and drive slowly (100 to 200 mm/s) so the robot stops before it reaches the object.

## Roomba serial cheat sheet

From the iRobot Roomba 600 Open Interface specification.

| Item | Value |
|---|---|
| Serial settings | 115200 baud, 8 data bits, no parity, 1 stop bit |
| Mini-DIN pins | 1, 2 = Vpwr; 3 = RXD (into Roomba); 4 = TXD (out of Roomba); 5 = BRC; 6, 7 = GND |
| Start | Opcode 128 |
| Safe mode | Opcode 131 (stops and drops to Passive on a cliff or wheel drop) |
| Drive Direct | Opcode 145, then right wheel velocity and left wheel velocity, each 2 bytes, mm/s |
| Song / Play | Opcodes 140 / 141 |
| Sensors / Query List / Stream | Opcodes 142 / 149 / 148 |
| Bumps and wheel drops | Sensor packet 7 |
| Left / right encoder counts | Sensor packets 43 / 44 |
| Encoder scale | 508.8 counts per wheel turn, about 0.44 mm per count |

Source: [iRobot Roomba 600 Open Interface Spec (PDF)](https://anrg.usc.edu/ee579/spring2016/Roomba/iRobot_Roomba_600_Open_Interface_Spec.pdf)

## Files

- `architecture.png`: the diagram at 3840 x 2160, ready to drop onto a 16:9 slide.
- `architecture.svg`: the same diagram as an editable vector.
- `OVERVIEW.md`: this file. It expects `architecture.png` in the same folder.
