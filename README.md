<div align="center">

<img src="docs/readme/hero.svg" alt="CodeSweep: code a retired Roomba with blocks, and teach it to see with an old phone" width="100%">

<br>

<a href="#-quickstart"><img alt="Run it" src="https://img.shields.io/badge/%E2%96%B6%20Run%20it-6fdcae?style=for-the-badge&labelColor=1f2240"></a>
<a href="#-what-we-built-so-far"><img alt="What we built" src="https://img.shields.io/badge/What%20we%20built-86c5ff?style=for-the-badge&labelColor=1f2240"></a>
<a href="#-plan-for-scaling"><img alt="Scaling plan" src="https://img.shields.io/badge/Scaling%20plan-b39cff?style=for-the-badge&labelColor=1f2240"></a>
<a href="#-the-team"><img alt="Team" src="https://img.shields.io/badge/Team-ffab86?style=for-the-badge&labelColor=1f2240"></a>

<img alt="React 19" src="https://img.shields.io/badge/React-19-86c5ff?style=flat-square&labelColor=1f2240&logo=react&logoColor=86c5ff">
<img alt="Vite 8" src="https://img.shields.io/badge/Vite-8-b39cff?style=flat-square&labelColor=1f2240&logo=vite&logoColor=b39cff">
<img alt="Blockly 13" src="https://img.shields.io/badge/Blockly-13-ffd166?style=flat-square&labelColor=1f2240">
<img alt="MediaPipe" src="https://img.shields.io/badge/MediaPipe-tasks--vision-6fdcae?style=flat-square&labelColor=1f2240">
<img alt="ESP-IDF v5" src="https://img.shields.io/badge/ESP--IDF-v5-ff8fa3?style=flat-square&labelColor=1f2240&logo=espressif&logoColor=ff8fa3">
<img alt="Roomba Open Interface" src="https://img.shields.io/badge/Roomba-Open%20Interface-ffab86?style=flat-square&labelColor=1f2240&logo=irobot&logoColor=ffab86">
<img alt="Go recorder" src="https://img.shields.io/badge/Go-recorder-86c5ff?style=flat-square&labelColor=1f2240&logo=go&logoColor=86c5ff">
<img alt="Node relay" src="https://img.shields.io/badge/Node-relay-6fdcae?style=flat-square&labelColor=1f2240&logo=nodedotjs&logoColor=6fdcae">

</div>

---

> [!NOTE]
> **The pitch in one line:** kids drag code blocks on a classroom smartboard, a retired Roomba drives their program across the floor, and an old phone on its back lets them *teach it to see*. Every object they teach becomes a variable they can code with.

**Status key used on this page:**
<img alt="Built" src="https://img.shields.io/badge/-built%20%26%20merged-6fdcae?style=flat-square">
<img alt="In review" src="https://img.shields.io/badge/-open%20PR-ffd166?style=flat-square">
<img alt="Planned" src="https://img.shields.io/badge/-planned-b39cff?style=flat-square">
<img alt="Needs hardware" src="https://img.shields.io/badge/-needs%20a%20person%20%2F%20hardware-ff8fa3?style=flat-square">

## 🧭 Contents

<table>
<tr><td><img alt="1" src="https://img.shields.io/badge/1-The%20idea-86c5ff?style=for-the-badge&labelColor=1f2240"></td><td><a href="#-the-problem">The problem</a> · <a href="#-what-it-does">What it does</a></td></tr>
<tr><td><img alt="2" src="https://img.shields.io/badge/2-How%20it%20works-6fdcae?style=for-the-badge&labelColor=1f2240"></td><td><a href="#-how-it-works">Architecture</a> · <a href="#-hardware-and-wiring">Hardware and wiring</a> · <a href="#-firmware">Firmware</a> · <a href="#-the-smartboard-web-app">Web app</a></td></tr>
<tr><td><img alt="3" src="https://img.shields.io/badge/3-What%20exists-ffd166?style=for-the-badge&labelColor=1f2240"></td><td><a href="#-what-we-built-so-far">What we built so far</a> · <a href="#-quickstart">Quickstart</a> · <a href="#-repo-map">Repo map</a></td></tr>
<tr><td><img alt="4" src="https://img.shields.io/badge/4-Where%20it%20goes-b39cff?style=for-the-badge&labelColor=1f2240"></td><td><a href="#-plan-for-scaling">Plan for scaling</a> · <a href="#-accessibility">Accessibility</a> · <a href="#-the-team">Team</a> · <a href="#-license">License</a></td></tr>
</table>

---

## 🧩 The problem

Classrooms want kids to program *something real*, but new robot kits cost money, and screen-only coding never leaves the screen. Meanwhile, perfectly good robots sit in closets: a Roomba with a dead brush, a phone with a cracked screen, a spare microcontroller.

**CodeSweep gives that hardware a second life.** A retired Roomba 650, an old Android phone and an ESP32-S3 become a classroom robot that kids program with drag-and-drop blocks (or Python, once they're ready), on the smartboard the room already has.

## ✨ What it does

<table>
<tr>
<td width="33%" valign="top">

### 🟦 Code
Scratch-style blocks on the smartboard: move, turn (90° and 45°), repeat, wait, play a song, *when I see* / *if I see*. Each block lights up while it runs, and a big **STOP** key (or <kbd>Esc</kbd> / <kbd>Space</kbd>) halts it mid-move.

</td>
<td width="33%" valign="top">

### 🟩 Teach
Hold an object up to the webcam, give it a name like `water_bottle` and hold **Capture** while you turn it. Seconds later `water_bottle` is a new block, and the phone on the robot can recognise it.

</td>
<td width="33%" valign="top">

### 🟪 Play
Path-following **levels** in three ranges (Starter, Explorer, Master), a **level maker** for teachers, **free play** with a movable star, hints that open one per failed try, and **rewind** that drives the robot back to the start.

</td>
</tr>
</table>

---

## 🔧 How it works

<img src="docs/readme/flow.svg" alt="Phone camera, then laptop relay, then smartboard tab, then ESP32-S3, then Roomba 650" width="100%">

Everything runs on one local Wi-Fi network (a hotspot or travel router). **No cloud service, no accounts, and no camera images are stored.** The vision models run in the browser and keep only feature vectors, in memory.

```mermaid
%%{init: {"theme":"base","themeVariables":{"primaryColor":"#dbeeff","primaryTextColor":"#1f2240","primaryBorderColor":"#1f2240","lineColor":"#1f2240","secondaryColor":"#d6f5e7","tertiaryColor":"#fff2cc","clusterBkg":"#f3f5fb","clusterBorder":"#1f2240"}}}%%
flowchart TB
  subgraph ROBOT["On the Roomba"]
    PHONE["Old Android phone<br/>capture page (HTTPS)"]
    ESP["ESP32-S3<br/>ESP-IDF firmware"]
    ROOMBA["Roomba 650<br/>Open Interface"]
  end
  subgraph LAPTOP["Laptop + smartboard"]
    RELAY["Relay (Node)<br/>WSS :8443 → WS :8080"]
    subgraph TAB["One browser tab, all in memory"]
      TEACH["Teach panel"]
      VISION["Vision module<br/>MediaPipe in a web worker"]
      BLOCKS["Block editor<br/>Blockly · Python mode"]
      RUNTIME["Program runtime<br/>JS-Interpreter"]
    end
    REC["Run recorder (Go)<br/>ws://127.0.0.1:8090"]
  end
  PHONE -- "JPEG frames" --> RELAY --> VISION
  TEACH -- "name + captures" --> VISION
  VISION -- "{variable, confidence}" --> RUNTIME
  TEACH -- "new variable block" --> BLOCKS
  BLOCKS -- "generated code" --> RUNTIME
  RUNTIME -- "drive / stop / sound (JSON over WS)" --> ESP
  ESP -- "UART 115200 8N1" --> ROOMBA
  ROOMBA -- "bumps + encoders" --> ESP
  ESP -- "sensor JSON ~15-17×/s" --> RUNTIME
  RUNTIME -. "run records" .-> REC

  classDef mint fill:#d6f5e7,stroke:#1f2240,stroke-width:3px,color:#0f6a45
  classDef sky fill:#dbeeff,stroke:#1f2240,stroke-width:3px,color:#1b4d8c
  classDef peach fill:#ffe6da,stroke:#1f2240,stroke-width:3px,color:#9a3d14
  classDef lilac fill:#ebe4ff,stroke:#1f2240,stroke-width:3px,color:#4a2ea0
  classDef butter fill:#fff2cc,stroke:#1f2240,stroke-width:3px,color:#7a5200
  class PHONE peach
  class ESP,ROOMBA mint
  class RELAY,REC butter
  class TEACH,VISION lilac
  class BLOCKS,RUNTIME sky
```

### The two flows

<table>
<tr>
<th width="50%" align="left">🟧 Flow A · Teach</th>
<th width="50%" align="left">🟦 Flow B · Run</th>
</tr>
<tr>
<td valign="top">

1. A student holds an object up to the **screen's webcam**.
2. They type a name: `water bottle` becomes `water_bottle`.
3. Holding **Capture** saves a picture every 200 ms (aiming for 15), skipping near-duplicates.
4. Each crop becomes a **1280-number feature vector** stored under that name.
5. `water_bottle` appears as a block in the editor.

</td>
<td valign="top">

1. The student builds a program, e.g. *when I see `water_bottle`: stop, play a song*, and presses **Run**.
2. The **phone on the robot** streams frames through the relay.
3. The vision module answers `{ "variable": "water_bottle", "confidence": 0.93 }`.
4. The runtime fires the matching blocks and sends drive commands.
5. The ESP32 forwards them to the Roomba; bumps and encoder counts flow back.

</td>
</tr>
</table>

### The contract between the parts

The four seams are fixed message shapes (from [OVERVIEW.md](OVERVIEW.md#interfaces)), so each side can be built and tested against a stub:

**Runtime → ESP32** (WebSocket, JSON). Wheel speeds in mm/s, −500 to 500: the Roomba's own units.

```json
{ "cmd": "drive", "left": 150, "right": 150 }
{ "cmd": "stop" }
{ "cmd": "sound", "id": 0 }
```

**ESP32 → runtime** (about 15–17 times a second). Raw 16-bit encoder counts; the app handles wraparound and turns them into a pose.

```json
{ "bumpLeft": false, "bumpRight": true, "encLeft": 1234, "encRight": 1250 }
```

<details>
<summary><b>🔬 Under the hood: vision</b></summary>

<br>

Three pretrained models run in a **web worker**, served from the laptop so the kit works offline:

| Model | Job |
|---|---|
| MediaPipe Hand Landmarker | Finds hands (21 landmarks each) |
| EfficientDet-Lite0 | Draws boxes around things (its labels aren't used) |
| MobileNetV3-Large embedder | Turns a crop into a 1280-number feature vector |

An object only counts as **held** when at least two fingertips touch its box, one of them the thumb or index finger, so a shirt or a poster is never picked up by mistake. A nearest-example classifier compares live crops to the saved vectors. A built-in **"nothing" class** (the empty room, captured first) plus a confidence threshold stop it from always "seeing" the last thing taught. Source: [`web/src/vision/`](web/src/vision/README.md).

</details>

<details>
<summary><b>🔬 Under the hood: the program runtime</b></summary>

<br>

- Blockly generates JavaScript, which runs **step by step in JS-Interpreter**, so STOP can halt a program in the middle of a loop.
- Moves are **encoder-based**: the runtime converts Roomba encoder counts (508.8 per wheel turn, about 0.44 mm per count) into distance and heading, and the same odometry drives the level judge and the map.
- While a move runs, the runtime re-sends `drive` every **200 ms** (a heartbeat). If the robot stops answering, the run ends with a friendly "robot not answering" message.
- **Rewind** drives the run backwards to the start, twice as fast as the run but capped at 200 mm/s on the real robot, because the Roomba backs up blind.
- Both robots, the in-browser **simulator** and the real **ESP32 link**, implement the same `Robot` interface. The teacher picks one in Teacher corner, and nothing in the blocks or runtime changes.

Source: [`web/src/runtime/runtime.ts`](web/src/runtime/runtime.ts), [`web/src/robot/`](web/src/robot/esp32Robot.ts), [`web/src/levels/odometry.ts`](web/src/levels/odometry.ts).

</details>

---

## 🔌 Hardware and wiring

<p align="center">
<img alt="Roomba 650: drive · bumpers · encoders · speaker" src="https://img.shields.io/badge/Roomba%20650-drive%20%C2%B7%20bumpers%20%C2%B7%20encoders%20%C2%B7%20speaker-6fdcae?style=for-the-badge&labelColor=1f2240">
<img alt="ESP32-S3-WROOM-1: Wi-Fi ↔ serial bridge" src="https://img.shields.io/badge/ESP32--S3--WROOM--1-Wi--Fi%20%E2%86%94%20serial%20bridge-6fdcae?style=for-the-badge&labelColor=1f2240">
<img alt="Old Android phone: camera on the robot" src="https://img.shields.io/badge/Old%20Android%20phone-camera%20on%20the%20robot-ffab86?style=for-the-badge&labelColor=1f2240">
<img alt="Smartboard: touch display" src="https://img.shields.io/badge/Smartboard-touch%20display-b39cff?style=for-the-badge&labelColor=1f2240">
<img alt="Laptop: web app + relay" src="https://img.shields.io/badge/Laptop-web%20app%20%2B%20relay-ffd166?style=for-the-badge&labelColor=1f2240">
</p>

The ESP32 talks to the Roomba's 7-pin mini-DIN port using the **iRobot Open Interface** (115200 baud, 8N1):

| ESP32-S3 | Roomba mini-DIN | Notes |
|---|---|---|
| GPIO 21 (TX) | pin 3 (RXD) | plain wire |
| GPIO 42 (RX) | pin 4 (TXD) | **5 V signal:** divider, 1 kΩ from pin 4 to GPIO 42 and 2 kΩ from GPIO 42 to GND |
| GND | pin 6 (GND) | must be shared |

> [!WARNING]
> Never connect an ESP32 pin to mini-DIN pins 1 or 2: they carry the ~14 V battery. The ESP32 is powered from USB for now.

<details>
<summary><b>📟 Open Interface opcodes we use</b></summary>

<br>

| What | Opcode / packet |
|---|---|
| Start · Safe mode | 128 · 131 (Safe mode keeps the Roomba's own cliff and wheel-drop protection on) |
| Drive Direct | 145 + right and left wheel velocity, mm/s |
| Song · Play | 140 · 141 |
| Sensors · Stream · Query List | 142 · 148 · 149 |
| Bumps and wheel drops | packet 7 |
| Left / right encoder counts | packets 43 / 44 |

From the [iRobot Roomba 600 Open Interface Spec](https://anrg.usc.edu/ee579/spring2016/Roomba/iRobot_Roomba_600_Open_Interface_Spec.pdf).

</details>

## 📡 Firmware

The repo has two ESP-IDF v5 firmware trees for the ESP32-S3:

<table>
<tr>
<td width="50%" valign="top">

**[`firmware/`](firmware/README.md): the smartboard bridge**
<img alt="Built" src="https://img.shields.io/badge/-built-6fdcae?style=flat-square">

- Joins Wi-Fi and serves the robot link at `ws://<ip>:81`
- Puts the Roomba in Safe mode when the tab connects
- Streams bumps + encoders from the Roomba's sensor stream
- **500 ms watchdog**: wheels stop if commands stop, if the tab disconnects, or on a cliff / wheel drop
- Loads the web app's songs onto the Roomba
- Host unit tests (`make -C firmware/test`, with ASan/UBSan) for the protocol, watchdog, stream, OI and link code

</td>
<td width="50%" valign="top">

**[`firmware-idf/`](firmware-idf/README.md): bring-up + Wi-Fi test page**
<img alt="Built" src="https://img.shields.io/badge/-built-6fdcae?style=flat-square">

- Serial console: `init`, `f` / `b` / `l` / `r`, `speed`, `beep`, `song`, `status`, `dryrun`
- Saves Wi-Fi from the console; serves `ws://roomba.local/ws` and a **test page** at `http://roomba.local/`
- Same JSON contract and 500 ms watchdog as `firmware/`
- Plays long songs (ids 4–8) a part at a time, to get around the Roomba's 16-note song limit
- The web app finds it **by itself** at `ws://roomba.local/ws` when it opens
- Without the RX wire, sends estimated wheel counts (marked `"estimated": true`) so moves still finish

</td>
</tr>
</table>

## 💻 The smartboard web app

Built for a touch screen at the front of a classroom, in a **"robot workshop sticker book"** style: the page is the classroom floor (graph-paper tiles), and everything on it is a sticker or a toy part with a thick indigo outline and a solid offset shadow. Buttons are chunky keys that press down.

<p align="center">
<img alt="mint #6fdcae: Run · connected" title="Run · connected" src="https://img.shields.io/badge/mint-%236fdcae-6fdcae?style=flat-square&labelColor=1f2240">
<img alt="sky #86c5ff: primary · nav" title="primary · nav" src="https://img.shields.io/badge/sky-%2386c5ff-86c5ff?style=flat-square&labelColor=1f2240">
<img alt="lilac #b39cff: Master range" title="Master range" src="https://img.shields.io/badge/lilac-%23b39cff-b39cff?style=flat-square&labelColor=1f2240">
<img alt="peach #ffab86: Teach" title="Teach" src="https://img.shields.io/badge/peach-%23ffab86-ffab86?style=flat-square&labelColor=1f2240">
<img alt="butter #ffd166: connecting" title="connecting" src="https://img.shields.io/badge/butter-%23ffd166-ffd166?style=flat-square&labelColor=1f2240">
<img alt="rose #ff8fa3: STOP" title="STOP" src="https://img.shields.io/badge/rose-%23ff8fa3-ff8fa3?style=flat-square&labelColor=1f2240">
<img alt="ink #1f2240: outlines · text" title="outlines · text" src="https://img.shields.io/badge/ink-%231f2240-1f2240?style=flat-square&labelColor=1f2240">
</p>

| Token | Value | Used for |
|---|---|---|
| `--mint-key` | `#6fdcae` | Run · connected |
| `--sky-key` | `#86c5ff` | primary · nav |
| `--lilac-key` | `#b39cff` | Master range |
| `--peach-key` | `#ffab86` | Teach |
| `--butter-key` | `#ffd166` | connecting |
| `--rose-key` | `#ff8fa3` | STOP |
| `--ink` | `#1f2240` | outlines · text |

<sub>Fonts: <b>Lilita One</b> for display, <b>Lexend</b> for everything else (a typeface designed for reading ease). Radii 22 px for cards and 14 px for small parts; 3 px ink outlines; 5 px sticker shadows; keys at least 54 px tall so small fingers can hit them.</sub>

| Page | What's on it |
|---|---|
| **Landing** | The CodeSweep sticker letters and a Go block. Press Go and the robot vacuums the letters up, with xylophone notes |
| **Levels** | Starter, Explorer and Master ranges, plus class levels made in the level maker |
| **Play** | Block editor (or Python), Run / STOP, map, camera or both, results, hints, rewind, *code logic replay* of the WebSocket commands |
| **Free play** | Open floor with a star to drive to; **Train** opens the teach panel |
| **Teacher corner** | Simulator or real robot, robot address and Beep, camera test, reset, level maker |

---

## 🧱 What we built so far

Everything below is merged into `main` today. Six of us built it during the hackathon (first commit 28 Nov 2026), working in parallel workstreams with every task tracked as a GitHub issue: **45 merged PRs** so far.

<table>
<tr>
<th align="left">Area</th>
<th align="left">What exists</th>
<th align="left">PRs</th>
</tr>
<tr><td><b>Robot link</b></td><td>ESP-IDF firmware: Wi-Fi, WebSocket command link, watchdog, sensor stream, songs, safe-mode fix, GPIO 21/42 pin move</td><td>#30 #51 #53 #55 #61 #62 #63</td></tr>
<tr><td><b>Bring-up firmware</b></td><td>Console, Wi-Fi from the console, <code>roomba.local</code> test page, long songs played in parts, estimated wheel counts without the RX wire; the web app now connects to it at <code>roomba.local</code> by itself</td><td>#77 #93 #99</td></tr>
<tr><td><b>Blocks</b></td><td>Blockly editor and runtime with a fake robot; 45° turns and diagonal steps; Python <i>advanced mode</i> that converts both ways</td><td>#28 #56 #73 #76</td></tr>
<tr><td><b>Simulator + robot link</b></td><td>In-browser simulator and real-robot link behind one interface; run controls; teacher chooses which one runs</td><td>#49 #69</td></tr>
<tr><td><b>Levels</b></td><td>Path-following levels judged by odometry, level maker, ranges, bell spots, required repeats, star goal, hints, locked answers</td><td>#46 #47 #65 #68 #79 #82</td></tr>
<tr><td><b>Rewind + run records</b></td><td>Rewind to the start along the path; run records over WebSocket to an in-memory Go recorder</td><td>#58 #64 #86</td></tr>
<tr><td><b>Phone capture + vision</b></td><td>Phone capture page streams 224 px JPEG frames; Node relay; teach objects by showing them; <i>when I see</i> / <i>if I see</i> blocks</td><td>#44 #45 #75 #78</td></tr>
<tr><td><b>App shell + UI</b></td><td>Code and teach modes, map / camera / both panel, connection pill, duotone icons, landing page, free play help, code logic replay, fit-to-screen play page, hint button, tutorial button in the play panel, CodeSweep name and robot brand mark</td><td>#67 #80 #83 #84 #85 #87 #88 #89 #92 #94 #95 #96 #100</td></tr>
<tr><td><b>Agentic CI</b></td><td>Workstreams generated from the architecture diagram; a coding agent that builds queued issues into draft PRs; an AI reviewer that checks each PR against its issue's "Done when" list; diagram / docs / link checks</td><td>#1 #33</td></tr>
</table>

<details>
<summary><b>🟡 Open right now</b></summary>

<br>

| | What | Where |
|---|---|---|
| <img alt="Open PR" src="https://img.shields.io/badge/-open%20PR-ffd166?style=flat-square"> | The smartboard plays songs 4–8 (Baby Shark, Clown Horn, Barbie, Celebrate, Tung Tung Tung Sahur) itself, in step with the robot, as chunks of 16 notes or fewer | [#91](https://github.com/KitheK/Roomba/pull/91) |
| <img alt="Planned" src="https://img.shields.io/badge/-planned-b39cff?style=flat-square"> | *When bumped* block; rewind to a checkpoint; CI for the relay, schemas and firmware | [#34](https://github.com/KitheK/Roomba/issues/34) [#60](https://github.com/KitheK/Roomba/issues/60) [#29](https://github.com/KitheK/Roomba/issues/29) |
| <img alt="Needs hardware" src="https://img.shields.io/badge/-needs%20hardware-ff8fa3?style=flat-square"> | Safe reversing on the robot, phone mount, ESP32 power, tuning on the demo floor | [#57](https://github.com/KitheK/Roomba/issues/57) [#25](https://github.com/KitheK/Roomba/issues/25) [#24](https://github.com/KitheK/Roomba/issues/24) [#36](https://github.com/KitheK/Roomba/issues/36) |

</details>

---

## 🚀 Quickstart

> [!TIP]
> No robot? The web app starts on the **simulator**, so steps 1 and 2 are all you need for a demo.

<details open>
<summary><b>1 · Run the web app</b> <sub>(Node)</sub></summary>

```bash
cd web
npm install
npm run fetch-model   # vision models into web/public/models
npm run dev           # http://localhost:5173
npm test              # vitest
npm run build         # typecheck + production build
```

</details>

<details>
<summary><b>2 · Test the real-robot path without hardware</b></summary>

```bash
cd shared && npm install
npm run fake-esp32    # a pretend ESP32 + Roomba on ws://localhost:81
```

In **Teacher corner**, choose **Real robot** and connect to `localhost`.

</details>

<details>
<summary><b>3 · Flash the ESP32-S3</b> <sub>(ESP-IDF v5)</sub></summary>

```bash
cp firmware/main/secrets.example.h firmware/main/secrets.h   # add your 2.4 GHz Wi-Fi name and password
cd firmware
idf.py set-target esp32s3 && idf.py build && idf.py -p /dev/cu.usbmodemXXXX flash monitor
```

Plug into the board's **USB** port (not "UART"). Take the Roomba off the dock, press **CLEAN** once, then open `http://localhost:5173/?robot=<esp32-ip>`. Firmware host tests: `make -C firmware/test`. VS Code steps are in [firmware/README.md](firmware/README.md).

</details>

<details>
<summary><b>4 · Phone camera + relay</b></summary>

```bash
cd relay && npm install && npm run cert   # one-time self-signed certificate
cd ../web && npm run build
cd ../relay && npm start
```

Laptop: `http://127.0.0.1:8080/`. Phone: `https://<laptop-ip>:8443/capture/` (accept the certificate once).

</details>

<details>
<summary><b>5 · Run recorder</b> <sub>(optional, Go 1.23+)</sub></summary>

```bash
cd recorder
go run .        # ws://127.0.0.1:8090/runs
go test ./...
```

</details>

> [!IMPORTANT]
> Put the laptop, phone and ESP32 on **your own 2.4 GHz hotspot or travel router**. Campus Wi-Fi usually blocks devices from talking to each other.

---

## 📈 Plan for scaling

CodeSweep proved something bigger than a classroom toy: **a retired Roomba, an ESP32-S3 and a phone make a capable, low-cost mobile sensing platform.** Our plan grows it on two tracks.

### Track 1 · More classrooms

<table>
<tr>
<td width="33%" valign="top">

**Finish the kit** <img alt="Planned" src="https://img.shields.io/badge/-planned-b39cff?style=flat-square">

*When bumped* block, rewind to any checkpoint, and safe reversing on the robot.

</td>
<td width="33%" valign="top">

**Make it repeatable** <img alt="Planned" src="https://img.shields.io/badge/-planned-b39cff?style=flat-square">

A documented serial cable, ESP32 power and phone mount (open hardware issues), so a teacher can build one from donated parts.

</td>
<td width="33%" valign="top">

**Stay offline and private** <img alt="Built" src="https://img.shields.io/badge/-already%20true-6fdcae?style=flat-square">

No cloud, no accounts and no stored images means no per-school servers or data agreements to scale.

</td>
</tr>
</table>

### Track 2 · Same stack, harder missions

What we built this weekend is a set of parts that work beyond a classroom: a robot runtime with encoder odometry, an ESP32-S3 Wi-Fi bridge with a dead-man watchdog, in-browser phone vision, and, from our sister hackathon project [**Ultrasense**](https://github.com/rinmeng/hackattack), a camera-free sonar that turns an old laptop or phone into a motion sensor. Track 2 points those parts at three harder jobs.

> [!NOTE]
> Everything in Track 2 is **planned**. None of it is in this repo yet. Ultrasense is a separate repo, and what it does today is described under [Mission C](#mission-c--3d-mold-risk-maps-of-walls).

<table>
<tr>
<td width="33%" valign="top">

<img alt="A" src="https://img.shields.io/badge/A-UnderScan-6fdcae?style=for-the-badge&labelColor=1f2240"> <img alt="Planned" src="https://img.shields.io/badge/-planned-b39cff?style=flat-square">

Drive a Roomba **under a parked car** and get a 3D rust and leak report in minutes.

<sub><a href="#mission-a--underscan-under-car-inspection">Details ↓</a></sub>

</td>
<td width="33%" valign="top">

<img alt="B" src="https://img.shields.io/badge/B-Parking%20patrol-86c5ff?style=for-the-badge&labelColor=1f2240"> <img alt="Planned" src="https://img.shields.io/badge/-planned-b39cff?style=flat-square">

A **walking robot** patrols a parking lot, checks plates and permits, and drafts tickets for a person to approve.

<sub><a href="#mission-b--walking-parking-lot-patrol">Details ↓</a></sub>

</td>
<td width="33%" valign="top">

<img alt="C" src="https://img.shields.io/badge/C-Wall%20mold%20map-ffab86?style=for-the-badge&labelColor=1f2240"> <img alt="Planned" src="https://img.shields.io/badge/-planned-b39cff?style=flat-square">

Scan a wall with **sonar plus a camera** and build a 3D map that flags where moisture, and so mold, is likely.

<sub><a href="#mission-c--3d-mold-risk-maps-of-walls">Details ↓</a></sub>

</td>
</tr>
</table>

**What each mission reuses** (✅ = reused from something already built)

| Built part | A · UnderScan | B · Parking patrol | C · Wall mold map |
|---|:---:|:---:|:---:|
| CodeSweep runtime: programs, STOP, heartbeat, timeouts | ✅ | ✅ | ✅ |
| ESP32-S3 Wi-Fi ↔ UART bridge with the 500 ms watchdog | ✅ | ✅ | ✅ |
| Phone vision in the browser, frames through the relay | ✅ | ✅ | ✅ |
| Encoder odometry and the track map | ✅ | — <sub>(legs need GPS + visual landmarks)</sub> | ✅ |
| [Ultrasense](https://github.com/rinmeng/hackattack) sonar: tone selection, FFT echo processing, baselines | — | — | ✅ |

#### Mission A · UnderScan: under-car inspection

The first mission reuses the same base, firmware patterns and phone-as-sensor idea for **under-car inspection**: drive a Roomba under a parked car and get a **3D rust and leak report** in minutes. Road salt on BC Interior roads corrodes brake lines, frame rails and exhausts, and almost nobody looks under the car. Design: *UnderScan PRD v1.0* and *UnderScan System Architecture v1.0* (separate documents).

```mermaid
%%{init: {"theme":"base","themeVariables":{"primaryColor":"#ebe4ff","primaryTextColor":"#1f2240","primaryBorderColor":"#1f2240","lineColor":"#1f2240","clusterBkg":"#f3f5fb","clusterBorder":"#1f2240"}}}%%
flowchart LR
  subgraph EDGE["Edge (reuses what we built)"]
    R["Roomba + ESP32-S3<br/>lawnmower scan, ToF clearance stop"]
    P["Face-up phones<br/>video + IMU (+ LiDAR depth)"]
    O["Operator phone app"]
  end
  subgraph CLOUD["Cloud"]
    API["Ingest API<br/>FastAPI + Supabase"]
    RECON["Reconstruction worker (Modal GPU)<br/>A: Open3D TSDF · B: COLMAP→OpenMVS · C: Gaussian splats"]
    DEF["Defect worker<br/>HSV baseline → YOLO11-seg · SAM 2 labels"]
  end
  subgraph CLIENTS["Clients"]
    V["3D viewer + PDF report<br/>findings pinned to the model"]
    D["UnderScan Drive<br/>that car on Kelowna routes"]
    AI["Inspection Assistant"]
  end
  O --> R
  R -- "odometry + telemetry" --> API
  P -- "capture bundle" --> API
  API --> RECON --> DEF --> V
  RECON --> D
  DEF --> AI

  classDef mint fill:#d6f5e7,stroke:#1f2240,stroke-width:3px,color:#0f6a45
  classDef lilac fill:#ebe4ff,stroke:#1f2240,stroke-width:3px,color:#4a2ea0
  classDef sky fill:#dbeeff,stroke:#1f2240,stroke-width:3px,color:#1b4d8c
  class R,P,O mint
  class API,RECON,DEF lilac
  class V,D,AI sky
```

<table>
<tr>
<th>Reused from CodeSweep</th>
<th>New for UnderScan</th>
</tr>
<tr>
<td valign="top">

- Roomba Open Interface driver: Safe mode, Drive Direct, sensor stream
- ESP32-S3 Wi-Fi ↔ UART bridge with a dead-man watchdog
- Encoder odometry (also cross-checks 3D model scale)
- Phone-as-sensor capture over local Wi-Fi
- Agent-driven workstreams with contracts frozen up front

</td>
<td valign="top">

- Time-synced multi-phone capture; ToF clearance sensor and LED lighting
- Metric 3D reconstruction (target scale error ≤ 5%, then ≤ 2–3%)
- Rust, leak and mechanical-damage findings projected onto the mesh, with severity 0–4
- VIN-linked reports, plus a browser driving simulator (Three.js + Rapier, OpenStreetMap and City of Kelowna open data)

</td>
</tr>
</table>

##### UnderScan roadmap

```mermaid
%%{init: {"theme":"base","themeVariables":{"primaryColor":"#fff2cc","primaryTextColor":"#1f2240","primaryBorderColor":"#1f2240","lineColor":"#1f2240"}}}%%
flowchart LR
  A["✅ CodeSweep<br/>classroom kit<br/>built"] --> B["v0.1 Hackathon<br/>48 h<br/>1 robot · a few scans<br/>laptop / free tiers"]
  B --> C["v0.2 Pilot<br/>1–3 months<br/>2–3 local mechanics<br/>≥ 2k labeled images<br/>change detection"]
  C --> D["v0.5 Product<br/>3–9 months<br/>dealer + fleet dashboards<br/>VIN history · AR overlay"]
  D --> E["v1.0<br/>9–18 months<br/>insurer integrations · B2B API<br/>ceiling + sky product lines"]
  classDef done fill:#d6f5e7,stroke:#1f2240,stroke-width:3px,color:#0f6a45
  classDef plan fill:#ebe4ff,stroke:#1f2240,stroke-width:3px,color:#4a2ea0
  class A done
  class B,C,D,E plan
```

<details>
<summary><b>⚙️ How the architecture scales at each phase</b></summary>

<br>

| Phase | Load | What changes |
|---|---|---|
| v0.1 Hackathon | 1 robot, a handful of scans | Single project; laptop or free tiers; Postgres as the job queue |
| v0.2 Pilot | 2–3 mechanics, tens of scans a week | Multi-org row-level security; Modal autoscaling; change-detection jobs; dataset ≥ 2k images feeds retraining |
| v0.5 Product | Dealers and fleets, hundreds of scans a week | Partitioned telemetry; fleet dashboards; scheduled scans; CDN for assets; managed MQTT; webhooks |
| v1.0 | Insurers, B2B API, drive-over stations | OAuth client credentials for partners; a dedicated queue broker if Postgres polling bottlenecks; multi-region storage; per-tenant cost metering |

**Cost levers:** the fast reconstruction tier by default and GPU-heavy tiers on demand; scale-to-zero GPU workers; on-device keyframe selection to cut upload bandwidth; a stateless API and workers that scale horizontally, with Postgres (Supabase) as the only stateful core.

</details>

<details>
<summary><b>🛰️ Beyond cars: the robot as a low-profile sensing platform</b></summary>

<br>

| Mode | Flip the phone… | Finds |
|---|---|---|
| **Ceiling** | face-up, indoors | Cracks, water stains, fixture and smoke-detector audits, a reflected ceiling plan |
| **Sky** | face-up on a patio or rooftop | Cloud cover, meteors, satellites, aircraft (ADS-B), light pollution, **wildfire smoke** (very relevant in the Okanagan) |
| **Under things** | face-up, low | RVs and boat trailers, decks, warehouse racking, fleet trucks |

</details>

#### Mission B · Walking parking-lot patrol

A legged robot walks the rows of a parking lot on a set route, reads each plate with its phone camera, checks it against the lot's permit list or paid sessions, and **drafts a ticket** with photo evidence and a map pin. A parking officer approves or rejects each draft before anything is issued, so the robot never tickets on its own.

<table>
<tr>
<th>Reused from what we built</th>
<th>New for the patrol</th>
</tr>
<tr>
<td valign="top">

- **Robot runtime:** routes written as programs, with STOP, a drive heartbeat and the "robot not answering" timeout
- **Mapping:** the pose-from-odometry track map and path judge from the levels, reused as "did it walk the whole route"
- **Phone vision:** frames from a phone on the robot through the relay, models running in the browser
- **Bridge pattern:** an ESP32-S3 between Wi-Fi and the robot's own controller, with the 500 ms watchdog

</td>
<td valign="top">

- A **legged base** (a Roomba can't climb curbs), with its own gait controller behind the same drive contract
- **Plate reading** (licence-plate detection + OCR) and a permit / paid-session lookup
- Outdoor localisation: GPS plus visual landmarks, since wheel encoders don't apply to legs
- A ticket-review queue for officers, and a privacy policy for plate data (keep only plates that get a ticket)

</td>
</tr>
</table>

> [!IMPORTANT]
> Ticketing needs the lot operator's or the city's authority. The robot flags and drafts; a person issues.

#### Mission C · 3D mold-risk maps of walls

A robot drives slowly along a wall with a phone pointed at it. A camera pass maps the wall in 3D and spots visible staining. A sonar pass adds echo data from the same spots. The map shades areas where the cues stack up: visible stains, damp-looking patches and changed echoes. Those are places where moisture, and so mold, is **likely**, so a person knows where to open the wall or take a moisture reading.

<details open>
<summary><b>🔊 What the Ultrasense sonar does today</b> <img alt="Built" src="https://img.shields.io/badge/-built%20in%20its%20own%20repo-6fdcae?style=flat-square"></summary>

<br>

[Ultrasense](https://github.com/rinmeng/hackattack) ([pull requests](https://github.com/rinmeng/hackattack/pulls)) turns an old laptop or phone into a **camera-free motion sensor** in the browser:

| | |
|---|---|
| **Hardware** | Just the device's own speaker and microphone. No extra parts |
| **Signal** | Plays a near-ultrasonic tone. It sweeps 18–20.5 kHz in 250 Hz steps and keeps the tone that comes back at least 20 dB above the noise |
| **Processing** | A 4096-point FFT (about 11.7 Hz bins at 48 kHz) looks for **Doppler spread** around the tone. A guard band at 16–16.8 kHz ignores claps and talking, and motion has to last about 120 ms to count |
| **Output** | A motion score and a toward / away velocity trace, plus passive sound-level features. The dashboard shows live traces, "Was this you?" alerts, an anomaly log and sensor health |
| **Privacy** | No audio is recorded or sent. Only numbers leave the device, on the local network |
| **Maturity** | A hackathon MVP: 21 merged PRs, MIT licence. Safari and iOS filter out these frequencies, so those devices fall back to passive sound levels only |

</details>

> [!WARNING]
> **Sonar can't see mold.** Today Ultrasense measures **motion**, not distance. To map a wall it first needs **echo ranging**, for example chirps timed to measure distance. Even then, sonar shows surfaces, gaps and structure, not mold. In this plan, mold risk is **inferred** from camera evidence (staining, discolouration) plus moisture cues, and is confirmed with a moisture meter or a lab test.

<table>
<tr>
<th>Reused from what we built</th>
<th>New for mold mapping</th>
</tr>
<tr>
<td valign="top">

- **Ultrasense:** tone selection, FFT echo processing, a still-baseline calibration with robust (median / MAD) statistics, and the dashboard pattern
- **CodeSweep:** a Roomba driving slow, straight passes with encoder odometry, so every reading has a position
- **Phone vision + relay:** camera frames from a phone on the robot, processed in the browser
- **Privacy by design:** no audio and no images stored, only derived numbers

</td>
<td valign="top">

- **Echo ranging** (chirps or pulses timed to measure distance) in place of Doppler motion
- Fusing sonar and camera passes into one 3D wall map, positioned by odometry
- A stain / discolouration model, plus optional humidity or moisture-meter readings on the robot
- A risk map that points to spots to check, with wording that never says "mold found"

</td>
</tr>
</table>

```mermaid
%%{init: {"theme":"base","themeVariables":{"primaryColor":"#ebe4ff","primaryTextColor":"#1f2240","primaryBorderColor":"#1f2240","lineColor":"#1f2240"}}}%%
flowchart LR
  S0["✅ Ultrasense<br/>Doppler motion sonar<br/>built"] --> S1["Echo ranging<br/>distance from chirps"]
  S1 --> S2["Wall passes on a Roomba<br/>sonar + camera + odometry"]
  S2 --> S3["3D mold-risk map<br/>points to spots to check"]
  P0["✅ CodeSweep<br/>runtime · vision · map<br/>built"] --> P1["Patrol on a wheeled base<br/>plates + permits, human review"]
  P1 --> P2["Legged base<br/>curbs and outdoor lots"]
  classDef done fill:#d6f5e7,stroke:#1f2240,stroke-width:3px,color:#0f6a45
  classDef plan fill:#ebe4ff,stroke:#1f2240,stroke-width:3px,color:#4a2ea0
  class S0,P0 done
  class S1,S2,S3,P1,P2 plan
```

<sub>Missions B and C have no dates yet. They come after the UnderScan pilot.</sub>


## ♿ Accessibility

<table>
<tr>
<td width="50%" valign="top">

**In CodeSweep today** <img alt="Built" src="https://img.shields.io/badge/-built-6fdcae?style=flat-square">

- Lexend type and big, finger-sized keys (≥ 54 px) for a smartboard
- Keyboard STOP (<kbd>Esc</kbd> / <kbd>Space</kbd>) and visible 4 px focus rings
- Blocks *or* Python, so the same lesson works across ages
- Hints open one per failed try, then a locked answer, so nobody stays stuck

</td>
<td width="50%" valign="top">

**Planned for UnderScan** <img alt="Planned" src="https://img.shields.io/badge/-planned-b39cff?style=flat-square">

- *The robot does the crawling*, so wheelchair users and older drivers can inspect a car themselves
- WCAG 2.2 AA target, PDF/UA reports, screen-reader findings list
- Voice and switch control, a persistent STOP, colour-blind-safe heatmaps

</td>
</tr>
</table>

---

## 📁 Repo map

```text
web/            React 19 + Vite smartboard app: blocks, runtime, levels, teach, vision, simulator
firmware/       ESP-IDF smartboard bridge (WebSocket :81, watchdog, sensor stream) + host tests
firmware-idf/   ESP-IDF bring-up firmware: console, Wi-Fi, roomba.local test page, long songs
relay/          Node relay: phone HTTPS capture → loopback WebSocket for the tab
recorder/       Go run-record server (in memory only)
shared/         Contracts and stubs, including a fake ESP32 + Roomba
tools/, tests/  Architecture-diagram checks and the workstream generator (Python, stdlib only)
.github/        CI, agent build + agent review workflows
```

Deeper docs: [OVERVIEW.md](OVERVIEW.md) (system design, interfaces, privacy, risks) · [docs/workstreams.md](docs/workstreams.md) (who builds what) · [web/README.md](web/README.md) · [AGENTS.md](AGENTS.md).

## 👋 The team

<table>
<tr>
<td align="center"><a href="https://github.com/KitheK"><img src="https://github.com/KitheK.png?size=96" width="72" alt=""><br><b>Kithe Kisia</b></a><br><sub>repo lead · agentic CI · capture + relay · app</sub></td>
<td align="center"><a href="https://github.com/BrendenJones1"><img src="https://github.com/BrendenJones1.png?size=96" width="72" alt=""><br><b>Brenden</b></a><br><sub>firmware · vision · landing page</sub></td>
<td align="center"><a href="https://github.com/BarhaKainth"><img src="https://github.com/BarhaKainth.png?size=96" width="72" alt=""><br><b>Barha Kainth</b></a><br><sub>blocks · levels · rewind · icons</sub></td>
</tr>
<tr>
<td align="center"><a href="https://github.com/GlowyBlack"><img src="https://github.com/GlowyBlack.png?size=96" width="72" alt=""><br><b>GlowyBlack</b></a><br><sub>simulator + robot link · run records · teacher setup</sub></td>
<td align="center"><a href="https://github.com/ArmaanCheema"><img src="https://github.com/ArmaanCheema.png?size=96" width="72" alt=""><br><b>Armaan</b></a><br><sub>ESP32-S3 pins · Wi-Fi test page · roomba.local link · toolbar</sub></td>
<td align="center"><a href="https://github.com/rinmeng"><img src="https://github.com/rinmeng.png?size=96" width="72" alt=""><br><b>rin</b></a><br><sub>Python mode · play-page layout · hints</sub></td>
</tr>
</table>

## 📄 License

No license file has been added yet. Until one is, all rights are reserved by the authors.

<div align="center">
<br>
<img alt="Made from donated hardware" src="https://img.shields.io/badge/made%20from-donated%20hardware-6fdcae?style=for-the-badge&labelColor=1f2240">
</div>
