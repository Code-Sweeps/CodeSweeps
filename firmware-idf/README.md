# ESP32 firmware (ESP-IDF): Roomba bring-up

First step of component 4 in [OVERVIEW.md](../OVERVIEW.md): get the ESP32-S3 talking to the Roomba over UART, and drive it from a serial console. Needs **ESP-IDF v5.x**.

## Wiring

| ESP32-S3 | Roomba mini-DIN | Notes |
|---|---|---|
| GPIO 17 (TX) | pin 3 (RXD) | plain wire |
| GPIO 18 (RX) | pin 4 (TXD) | **5 V signal**: 1 kΩ from pin 4 to GPIO 18, 2 kΩ from GPIO 18 to GND |
| GND | pin 6 (GND) | |

Power the ESP32 from USB for now.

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
| `status` | OI mode, bumpers, wheel drops (tests the RX wire) |
| `help` | list commands |

Every move is timed and stops on its own. A bumper hit, or a cliff or wheel drop, also stops it. Turns are timed, not measured, so expect a few degrees of error.

## Troubleshooting

- **No sound from `beep`:** the Roomba is asleep (press CLEAN), you skipped `init`, or the TX or GND wire is wrong.
- **`status` says "no reply":** check the RX wire and the divider on GPIO 18. Driving still works without RX.
- **Moves stop immediately with "Passive":** the Roomba is lifted or sees a cliff. Put it flat on the floor.

## Files

- `main/roomba.c`, `main/roomba.h`: Roomba Open Interface driver (start, Safe mode, Drive Direct, beep, sensor query).
- `main/main.c`: the command console, and the task that times moves and stops on bumps.
- `sdkconfig.defaults`: runs the console over the USB-JTAG port.
