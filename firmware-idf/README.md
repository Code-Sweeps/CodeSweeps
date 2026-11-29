# ESP32 firmware (ESP-IDF): Roomba bring-up

First step of component 4 in [OVERVIEW.md](../OVERVIEW.md): get the ESP32-S3 talking to the Roomba over UART, and drive it from a serial console. Needs **ESP-IDF v5.x**.

## Wiring

| ESP32-S3 | Roomba mini-DIN | Notes |
|---|---|---|
| GPIO 21 (TX) | pin 3 (RXD) | plain wire |
| GPIO 42 (RX) | pin 4 (TXD) | Optional. **5 V signal, never wire it directly**: 1 kΩ from pin 4 to GPIO 42, 2 kΩ from GPIO 42 to GND |
| GND | pin 6 (GND) | must be shared, or the Roomba can't read TX |

Power the ESP32 from USB for now. **Never** connect an ESP32 pin to mini-DIN pin 1 or 2: they carry the ~14 V battery.

GPIO 21 and 42 are digital-only pins that this board leaves free. That keeps GPIO 1–3 (ADC1) for analog sensors later and avoids GPIO 2, which drives the onboard LED. GPIO 17 and 18 from the first version aren't usable on this board. To change pins, edit `ROOMBA_TX_PIN` / `ROOMBA_RX_PIN` in `main/main.c`.

**RX is optional.** With only TX and GND connected you can drive and beep. You lose `status` and the bumper/cliff auto-stop (moves still end on their timer), so keep test drives short and in open space.

## Build and flash with the ESP-IDF VS Code extension

Plug into the board's **USB** port (native USB-JTAG), not the "UART" port.

1. **File → Open Folder** → `firmware-idf`.
2. Command palette (`Cmd+Shift+P`) → **ESP-IDF: Set Espressif Device Target** → `esp32s3` → **ESP32-S3 chip (via builtin USB-JTAG)**.
3. **ESP-IDF: Select Port to Use** → the `/dev/cu.usbmodem…` port.
4. **ESP-IDF: Select Flash Method** → **JTAG**.
5. **ESP-IDF: Build your Project**.
6. **ESP-IDF: Flash your Project**. The extension starts OpenOCD and flashes over JTAG.
7. **ESP-IDF: Monitor Device**. You should see a `roomba>` prompt.

The status-bar buttons at the bottom of VS Code do the same as steps 2–7.

If JTAG flashing gives trouble, pick **UART** as the flash method instead. It uses the same USB cable and port.

Command line equivalent: `idf.py set-target esp32s3 && idf.py build && idf.py -p /dev/cu.usbmodemXXXX flash monitor`.

## Using it

1. Take the Roomba off the dock and press **CLEAN** once so the lights come on.
2. At `roomba>`, type `init`. The Roomba beeps and prints `mode=safe`.
3. Drive:

| Command | Does |
|---|---|
| `f` / `f 2000` | forward for 1 s / 2 s |
| `b` / `b 500` | backward |
| `l` / `l 45` | turn left in place, 90° / 45° |
| `r` / `r 180` | turn right in place |
| `s` | stop |
| `speed 100` | set speed in mm/s (default 150, max 500) |
| `beep` | test the TX wire without moving |
| `status` | OI mode, bumpers, wheel drops, encoders (needs the RX wire), and Wi-Fi |
| `wifi <name> <password>` | save a Wi-Fi network and join it (see below) |
| `wifi` / `wifi forget` | show the connection / forget the saved network |
| `help` | list commands |

Every move is timed and stops on its own. With the RX wire connected, a bumper hit, or a cliff or wheel drop, also stops it. Turns are timed, not measured, so expect a few degrees of error.

## Driving over Wi-Fi

The ESP32 joins a Wi-Fi network and the web app drives it at `ws://roomba.local/ws`. The USB console keeps working alongside it.

1. **Pick a network.** The laptop and the ESP32 must be on the same one, and it must be **2.4 GHz** (the ESP32-S3 can't see 5 GHz). Use a phone hotspot or a travel router: school Wi-Fi usually blocks devices from talking to each other, and the ESP32 can't do login pages. On an iPhone hotspot, turn on **Maximize Compatibility**.
2. **Save it once** at the `roomba>` prompt. The board remembers it across resets and reflashes:
   ```
   wifi MyHotspot mypassword
   wifi "My Hotspot" "pass with spaces"
   ```
   It prints `wifi: connected to "MyHotspot", ip 172.20.10.3` when it joins.
3. **Test it.** On the laptop (or a phone on the same network), open **http://roomba.local/** and hold the arrow buttons. If `roomba.local` doesn't load, use the IP address it printed instead.

How the link behaves:

- **Messages** are JSON and match the contract in [OVERVIEW.md](../OVERVIEW.md#interfaces). In: `{"cmd":"drive","left":150,"right":150}`, `{"cmd":"stop"}`, `{"cmd":"sound","id":0}`. Out, about 15 times a second: `{"bumpLeft":false,"bumpRight":false,"encLeft":1234,"encRight":1250}`. Telemetry needs the RX wire.
- **Watchdog:** if no command arrives for 500 ms, the wheels stop. Keep driving by repeating the `drive` message, as the web app does every 200 ms. Closing the tab or losing Wi-Fi stops the robot too.
- **One controller at a time.** A new connection takes over and the old one is dropped.
- **No `init` needed.** Connecting sends Start + Safe automatically.
- The password is stored unencrypted in the ESP32's flash, so use a hotspot or router just for the kit.

## Camera stream

If the OV2640 camera is plugged in, the ESP32 streams it over Wi-Fi on its own port, so video never delays a drive or stop command. If there's no camera, it prints `camera: not found` and everything else still works.

| Address | What you get |
|---|---|
| `ws://roomba.local:81/camera` | One binary WebSocket message per JPEG frame: 320x240, about 10 per second, up to 3 viewers |
| `http://roomba.local:81/capture` | A single JPEG (try `curl -o frame.jpg http://roomba.local:81/capture`) |

The test page at `http://roomba.local/` shows the feed above the drive buttons. The `camera` command shows the frame rate and how many are watching. It only captures while someone is watching.

Frames are held in memory only while being sent. Nothing is saved, to flash or to the SD card, which keeps to the privacy rules in [OVERVIEW.md](../OVERVIEW.md#privacy). The phone camera from the overview is still an option: this is the same kind of feed (small JPEGs over a WebSocket), so the vision code can read either.

Camera pins (Freenove ESP32-S3 layout): XCLK 15, SIOD 4, SIOC 5, D0–D7 = 11, 9, 8, 10, 12, 18, 17, 16, VSYNC 6, HREF 7, PCLK 13. That's why GPIO 17/18 couldn't be used for the Roomba.

## Troubleshooting

- **No sound from `beep` and `f` does nothing:** the Roomba isn't receiving. Check, in order:
  1. It's off the dock and awake (press CLEAN once so the lights are on), and you typed `init` right after.
  2. TX is on **GPIO 21** and goes to mini-DIN **pin 3**; ESP32 GND goes to pin 6.
  3. The connector isn't mirrored. With the Roomba awake and the meter's black probe on pin 6, pin 1/2 reads ~14 V and pin 4 reads ~5 V.
  4. GPIO 21 reads ~3.3 V to GND while the firmware runs (the UART idles high).
  5. Still nothing: pull the battery for 10 s to reset the Roomba's baud rate to 115200.
- **`status` says "no reply":** check the RX wire and the divider on GPIO 42. This is expected if RX isn't connected; driving still works.
- **Moves stop immediately with "Passive":** the Roomba is lifted or sees a cliff. Put it flat on the floor.
- **`wifi: can't join` with "network not found":** wrong name (it's case-sensitive), or a 5 GHz-only network.
- **`wifi: can't join` with "wrong password?":** re-type it with `wifi <name> <password>`.
- **`camera: not found`:** the ribbon cable isn't fully in, or its latch is open. Power off before reseating it.
- **Build fails with "WebSocket support is off":** your `sdkconfig` is older than the Wi-Fi settings. Delete `firmware-idf/sdkconfig` and build again.

## Files

- `main/roomba.c`, `main/roomba.h`: Roomba Open Interface driver (start, Safe mode, Drive Direct, beep, sensor query).
- `main/main.c`: the command console and start-up.
- `main/motion.c`, `main/motion.h`: owns the wheels. Ends timed moves, stops on bumps and cliffs, reads the sensors.
- `main/wifi.c`, `main/wifi.h`: joins the saved network, reconnects, and announces `roomba.local`.
- `main/ws_server.c`, `main/ws_server.h`: the WebSocket robot link and the test page.
- `main/camera.c`, `main/camera.h`: the OV2640 camera and its stream on port 81.
- `main/idf_component.yml`: pulls in the `espressif/mdns` and `espressif/esp32-camera` components (downloaded on the first build, needs internet once).
- `sdkconfig.defaults`: console over USB-JTAG, WebSocket support, 4 MB flash with a 1.5 MB app partition, PSRAM for camera frames, more sockets for the second server.
