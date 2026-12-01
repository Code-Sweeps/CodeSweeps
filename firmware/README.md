# ESP32 firmware: Roomba bridge

Component 4 in [OVERVIEW.md](../OVERVIEW.md). The ESP32-S3 joins the same Wi-Fi as the laptop, takes drive commands from the smartboard tab over a WebSocket, and sends them to the Roomba over UART. A serial console is kept for checking the wiring. Needs **ESP-IDF v5.x**.

## Wiring

| ESP32-S3 | Roomba mini-DIN | Notes |
|---|---|---|
| GPIO 21 (TX) | pin 3 (RXD) | plain wire |
| GPIO 42 (RX) | pin 4 (TXD) | Needed for the smartboard tab, optional for the console. **5 V signal, never wire it directly**: 1 kΩ from pin 4 to GPIO 42, 2 kΩ from GPIO 42 to GND |
| GND | pin 6 (GND) | must be shared, or the Roomba can't read TX |

Power the ESP32 from USB for now. **Never** connect an ESP32 pin to mini-DIN pin 1 or 2: they carry the ~14 V battery.

GPIO 21 and 42 are digital-only pins that this board leaves free. That keeps GPIO 1–3 (ADC1) for analog sensors later and avoids GPIO 2, which drives the onboard LED. GPIO 17 and 18 from the first version aren't usable on this board. To change pins, edit `ROOMBA_TX_PIN` / `ROOMBA_RX_PIN` in `main/main.c`.

**RX is optional for the console.** With only TX and GND connected you can drive and beep from the console. You lose `status` and the bumper/cliff auto-stop (moves still end on their timer), so keep test drives short and in open space. The smartboard tab needs RX: bumps and encoder counts reach it over that wire, and without them it shows "Robot not answering".

## Wi-Fi setup

The laptop and the ESP32 join one network: a phone hotspot or a travel router. The phone camera joins it too.

1. Copy `main/secrets.example.h` to `main/secrets.h` and put in the network's name and password. `secrets.h` is in `.gitignore`; never commit it.
2. The ESP32-S3 only uses **2.4 GHz**. On an iPhone hotspot, turn on **Maximize Compatibility**. On Android or a laptop hotspot, choose the 2.4 GHz band if asked.
3. School or campus Wi-Fi usually blocks devices from reaching each other, so use your own hotspot or router.

If you built before this change, delete `firmware/sdkconfig` once so `sdkconfig.defaults` turns on WebSocket support. The build stops with a message if you forget.

## Build and flash with the ESP-IDF VS Code extension

Plug into the board's **USB** port (native USB-JTAG), not the "UART" port.

1. **File → Open Folder** → `firmware` (or open `Roomba.code-workspace` from the repo root).
2. Command palette (`Cmd+Shift+P`) → **ESP-IDF: Set Espressif Device Target** → `esp32s3` → **ESP32-S3 chip (via builtin USB-JTAG)**.
3. **ESP-IDF: Select Port to Use** → the `/dev/cu.usbmodem…` port.
4. **ESP-IDF: Select Flash Method** → **JTAG**.
5. **ESP-IDF: Build your Project**.
6. **ESP-IDF: Flash your Project**. The extension starts OpenOCD and flashes over JTAG.
7. **ESP-IDF: Monitor Device**. You should see a `roomba>` prompt.

The status-bar buttons at the bottom of VS Code do the same as steps 2–7.

If JTAG flashing gives trouble, pick **UART** as the flash method instead. It uses the same USB cable and port.

Command line equivalent: `idf.py set-target esp32s3 && idf.py build && idf.py -p /dev/cu.usbmodemXXXX flash monitor`.

## Driving from the smartboard tab

1. Turn on the hotspot, then power the ESP32. The monitor prints `wifi: connected to "…". Robot address: ws://192.168.x.y:81`. Type `wifi` at the prompt to see it again. Many hotspots also list the robot as `roomba` among connected devices.
2. Take the Roomba off the dock and press **CLEAN** once so the lights come on.
3. In the web app, connect to that address (for example `http://localhost:5173/?robot=192.168.x.y`). When the tab connects, the ESP32 puts the Roomba in Safe mode, so `init` isn't needed.

The tab sends `{"cmd":"drive","left":150,"right":150}`, `{"cmd":"stop"}` and `{"cmd":"sound","id":0}` (OVERVIEW.md, Interfaces). Anything else is ignored and counted on the console. Only one tab is in control: a new connection replaces the old one.

`sound` plays a song numbered as in the web app's play-song block (`SONGS` in `web/src/blocks/blocks.ts`): 0 happy, 1 beep beep, 2 victory, 3 oh no, then 4 baby shark, 5 clown horn, 6 barbie, 7 celebrate, 8 tung tung tung sahur. The ESP32 stores 0 to 3 on the Roomba when the tab connects. Ids 4 to 8 are short beeps: the same notes load into the free slot and play when the packet arrives, and the smartboard beeps them too. Other numbers are ignored with a note on the console. The Roomba only plays in Safe mode, so after a cliff or wheel drop it stays quiet until the next move.

The wheels stop when:

- **No command arrives for 500 ms** (the watchdog). The tab resends drive every 200 ms while a move runs, so this only fires when the laptop lid closes, the Wi-Fi drops or the tab crashes. The console prints `watchdog stop`.
- **The tab disconnects.**
- **The Roomba sees a cliff or wheel drop** (Safe mode). It stays stopped until the program asks for a different move. The repeated drive command alone never starts it again, also not after a watchdog stop.

To test without the web app: `npx wscat -c ws://192.168.x.y:81`, then send `{"cmd":"drive","left":100,"right":100}`. The wheels stop half a second later unless you keep sending.

About 17 times a second the ESP32 sends the tab the bumpers and wheel encoder counts: `{"bumpLeft":false,"bumpRight":true,"encLeft":1234,"encRight":1250}`. They come from the Roomba's sensor stream, which starts when the tab connects (or on `init`). The encoder counts are the Roomba's raw 16-bit values, 0 to 65535, and wrap around. If the Roomba sends nothing (asleep, or no RX wire), the ESP32 sends nothing and the tab shows "Robot not answering".

## Using the console

1. Take the Roomba off the dock and press **CLEAN** once so the lights come on.
2. At `roomba>`, type `init`. The Roomba beeps twice and prints `mode=safe`.
3. Drive:

| Command | Does |
|---|---|
| `f` / `f 2000` | forward for 1 s / 2 s |
| `b` / `b 500` | backward |
| `l` / `l 45` | turn left in place, 90° / 45° |
| `r` / `r 180` | turn right in place |
| `s` | stop |
| `speed 100` | set speed in mm/s (default 150, max 500) |
| `beep` | two beeps: test the TX wire without moving |
| `song 2` | play a web song: 0 happy, 1 beep beep, 2 victory, 3 oh no, 4 baby shark, 5 clown horn, 6 barbie, 7 celebrate |
| `status` | OI mode, bumpers, wheel drops, encoder counts (needs the RX wire) |
| `wifi` | Wi-Fi connection, signal, and the robot's address |
| `help` | list commands |

Every move is timed and stops on its own. With the RX wire connected, a bumper hit, or a cliff or wheel drop, also stops it. Turns are timed, not measured, so expect a few degrees of error.

## Troubleshooting

- **No sound from `beep` and `f` does nothing:** the Roomba isn't receiving. Check, in order:
  1. It's off the dock and awake (press CLEAN once so the lights are on), and you typed `init` right after.
  2. TX is on **GPIO 21** and goes to mini-DIN **pin 3**; ESP32 GND goes to pin 6.
  3. The connector isn't mirrored. With the Roomba awake and the meter's black probe on pin 6, pin 1/2 reads ~14 V and pin 4 reads ~5 V.
  4. GPIO 21 reads ~3.3 V to GND while the firmware runs (the UART idles high).
  5. Still nothing: pull the battery for 10 s to reset the Roomba's baud rate to 115200.
- **`status` says "no reply":** type `init` first (it starts the sensor stream), then check the RX wire and the divider on GPIO 42. This is expected if RX isn't connected; driving from the console still works.
- **The tab says "Robot not answering" but the robot drives:** no sensor data is arriving. Check the RX wire and the divider, as above. If the Roomba was asleep when the tab connected, press CLEAN once and reload the tab.
- **`status` shows "bad frames" climbing:** noise on the RX wire. Check the divider's resistors and the ground wire. A few bad frames after `init` or after the tab connects are normal.
- **Moves stop immediately with "Passive":** the Roomba is lifted or sees a cliff. Put it flat on the floor.
- **The robot was lifted while a program ran and now won't drive:** lifting it drops it out of Safe mode. It drives again at the program's next different move, or when the program is started again.
- **`wifi: … network not found`:** wrong `WIFI_SSID`, or the hotspot is on 5 GHz only (see Wi-Fi setup).
- **`wifi: … wrong password?`:** check `WIFI_PASSWORD` in `main/secrets.h`, then build and flash again.
- **The tab can't connect but `wifi` shows an address:** check the laptop is on the same hotspot, and that the address in the app matches. Some hotspots isolate devices from each other ("client isolation"); turn that off if there is a setting.
- **Wheels stop every half second:** the tab isn't sending its heartbeat, or Wi-Fi is weak (check the signal with `wifi`; above about -75 dBm is fine).

## Tests

The message parser, the watchdog, the sensor stream reader and the Open Interface command bytes are plain C, so they're tested on the laptop with no ESP32:

```sh
make -C firmware/test
```

## Files

- `main/main.c`: wires everything together; the command console; the task that times console moves, stops on bumps and runs the watchdog; the task that sends sensor updates to the tab.
- `main/wifi.c`, `main/wifi.h`: joins the network in `secrets.h`, reconnects on its own, never blocks.
- `main/ws_server.c`, `main/ws_server.h`: WebSocket server on port 81, one tab at a time.
- `main/protocol.c`, `main/protocol.h`: strict parser for the command messages; writes the sensor updates.
- `main/stream.c`, `main/stream.h`: reads the Roomba's sensor stream: finds frames, checks the checksum, decodes bumps and encoders.
- `main/watchdog.c`, `main/watchdog.h`: stops the wheels after 500 ms without a command.
- `main/link.c`, `main/link.h`: remembers the tab's last move and decides when a drive command may re-enter Safe mode.
- `main/roomba.c`, `main/roomba.h`: Roomba Open Interface driver (start, Safe mode, Drive Direct, songs, sensor stream).
- `main/oi.c`, `main/oi.h`: the exact bytes of each Open Interface command, and the four songs.
- `main/secrets.example.h`: template for `main/secrets.h` (Wi-Fi name and password, not committed).
- `test/`: host tests for the parser, the watchdog, the stream reader, the command bytes and the Safe-mode rule.
- `sdkconfig.defaults`: runs the console over the USB-JTAG port and turns on WebSocket support.

## Where this fits

This folder is **WS6 ESP32 firmware** (`stream:firmware`, [docs/workstreams.md](../docs/workstreams.md)): the ESP32 box in the diagram and step R5. It is an ESP-IDF project; the team is not using PlatformIO or the Arduino core. The serial console here is the bring-up stage. The issues below add the WebSocket link to the smartboard tab and reuse the driver in `main/roomba.{h,c}`.

| Task                             | Issue | Builds on                                               |
| -------------------------------- | ----- | ------------------------------------------------------- |
| WS6-1 Wi-Fi and WebSocket server | #19   | done: `wifi.c`, `ws_server.c`, `protocol.c`             |
| WS6-2 Open Interface driver      | #20   | done except the BRC wake pin, which waits on WS7-1      |
| WS6-3 Sensor stream              | #21   | done: `stream.c`, the reader task in `roomba.c`         |
| WS6-4 Watchdog                   | #22   | done: `watchdog.c`                                      |

The issue guides were written for the earlier PlatformIO version and still name `platformio.ini` and `pio test`. Until they are updated, follow their intent with ESP-IDF tools.
