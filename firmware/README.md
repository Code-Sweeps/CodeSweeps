# ESP32 firmware: Roomba bring-up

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
| `status` | OI mode, bumpers, wheel drops (needs the RX wire) |
| `help` | list commands |

Every move is timed and stops on its own. With the RX wire connected, a bumper hit, or a cliff or wheel drop, also stops it. Turns are timed, not measured, so expect a few degrees of error.

## Troubleshooting

- **No sound from `beep` and `f` does nothing:** the Roomba isn't receiving. Check, in order:
  1. It's off the dock and awake (press CLEAN once so the lights are on), and you typed `init` right after.
  2. TX is on **GPIO 21** and goes to mini-DIN **pin 3**; ESP32 GND goes to pin 6.
  3. The connector isn't mirrored. With the Roomba awake and the meter's black probe on pin 6, pin 1/2 reads ~14 V and pin 4 reads ~5 V.
  4. GPIO 21 reads ~3.3 V to GND while the firmware runs (the UART idles high).
  5. Still nothing: pull the battery for 10 s to reset the Roomba's baud rate to 115200.
- **`status` says "no reply":** check the RX wire and the divider on GPIO 42. This is expected if RX isn't connected; driving still works.
- **Moves stop immediately with "Passive":** the Roomba is lifted or sees a cliff. Put it flat on the floor.

## Files

- `main/roomba.c`, `main/roomba.h`: Roomba Open Interface driver (start, Safe mode, Drive Direct, beep, sensor query).
- `main/main.c`: the command console, and the task that times moves and stops on bumps.
- `sdkconfig.defaults`: runs the console over the USB-JTAG port.

## Where this fits

This folder is **WS6 ESP32 firmware** (`stream:firmware`, [docs/workstreams.md](../docs/workstreams.md)): the ESP32 box in the diagram and step R5. It is an ESP-IDF project; the team is not using PlatformIO or the Arduino core. The serial console here is the bring-up stage. The issues below add the WebSocket link to the smartboard tab and reuse the driver in `main/roomba.{h,c}`.

| Task                             | Issue | Builds on                                               |
| -------------------------------- | ----- | ------------------------------------------------------- |
| WS6-1 Wi-Fi and WebSocket server | #19   | adds a second command source next to the console        |
| WS6-2 Open Interface driver      | #20   | the existing driver: add Song/Play, keep Safe mode      |
| WS6-3 Sensor stream              | #21   | Stream (148) instead of polling for status              |
| WS6-4 Watchdog                   | #22   | stop after 500 ms without a command                     |

The issue guides were written for the earlier PlatformIO version and still name `platformio.ini` and `pio test`. Until they are updated, follow their intent with ESP-IDF tools.
