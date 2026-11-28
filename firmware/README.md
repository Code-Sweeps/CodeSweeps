# ESP32 firmware: Roomba bring-up

First step of component 4 in [OVERVIEW.md](../OVERVIEW.md): get the ESP32-S3 talking to the Roomba over UART and drive it from a serial console. The WebSocket link to the laptop comes later and will call the same `Roomba` class.

## Wiring

| ESP32-S3 | Roomba mini-DIN | Notes |
|---|---|---|
| GPIO 17 (TX) | pin 3 (RXD) | 3.3 V into the Roomba is fine |
| GPIO 18 (RX) | pin 4 (TXD) | **5 V signal.** Use a divider, e.g. 1 kΩ in series, 2 kΩ to GND |
| GND | pin 6 (GND) | |

Power the ESP32 from USB (laptop or power bank) for now. Don't run it straight off the Roomba's Vpwr pins (raw battery voltage).

## Build and flash (JTAG)

Plug into the S3 board's **USB** port (the native USB-JTAG one, not the "UART" port).

```sh
cd firmware
pio run                 # build (first run downloads the ESP32 toolchain)
pio run -t upload       # flash over built-in USB-JTAG via OpenOCD
pio device monitor      # open the command console
```

If `pio` isn't on your PATH, use `~/.platformio/penv/bin/pio`. If you use an external ESP-Prog probe, set `upload_protocol` and `debug_tool` to `esp-prog` in `platformio.ini`.

## Using it

1. Take the Roomba off the dock and press **CLEAN** once so the lights come on.
2. In the monitor, type `init`. The Roomba should beep, and the console should show `mode=safe`.
3. Drive:

| Command | Does |
|---|---|
| `f` / `f 2000` | forward for 1 s / 2 s |
| `b` / `b 500` | backward |
| `l` / `l 45` | turn left in place, 90° / 45° |
| `r` / `r 180` | turn right in place |
| `s` | stop |
| `speed 100` | set speed in mm/s (default 150, max 500) |
| `beep` | test TX without moving |
| `status` | OI mode, bumpers, wheel drops (tests RX) |

Every move is timed and stops on its own. A bumper hit, or the Roomba dropping out of Safe mode (cliff or wheel drop), also stops it. Turns are timed, not measured, so expect a few degrees of error.

## Troubleshooting

- **`beep` makes no sound:** the Roomba is asleep (press CLEAN), you skipped `init`, or the TX wire / GND is wrong.
- **`status` says "no reply":** check the RX wire and the divider on GPIO 18. TX can work while RX is broken.
- **Moves stop immediately with "Passive":** the Roomba is lifted or sees a cliff. Put it flat on the floor.

## Where this fits

This folder is **WS6 ESP32 firmware** (`stream:firmware`, [docs/workstreams.md](../docs/workstreams.md)): the ESP32 box in the diagram and step R5. The serial console here is the bring-up stage; the issues below replace it with the WebSocket link to the smartboard tab, reusing the `Roomba` class in `src/Roomba.{h,cpp}`.

| Task                             | Issue | Builds on                                                  |
| -------------------------------- | ----- | ---------------------------------------------------------- |
| WS0-2 Scaffold                   | #3    | add a `native` test environment next to `esp32s3`          |
| WS6-1 Wi-Fi and WebSocket server | #19   | replaces the console as the command source                 |
| WS6-2 Open Interface driver      | #20   | the existing `Roomba` class: add Song/Play, keep Safe mode |
| WS6-3 Sensor stream              | #21   | Stream (148) instead of polling `readStatus()`             |
| WS6-4 Watchdog                   | #22   | stop after 500 ms without a command                        |

`firmware-idf/` is the same bring-up written for ESP-IDF. Which of the two the team carries forward is an open decision; the WS6 guides assume this PlatformIO version.
