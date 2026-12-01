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
| `song 2` | play a song: 0 happy, 1 beep beep, 2 victory, 3 oh no, 4 baby shark, 5 clown horn, 6 barbie, 7 celebrate, 8 like that (a test tune) |
| `status` | OI mode, bumpers, wheel drops, encoders (needs the RX wire), and Wi-Fi |
| `wifi <name> <password>` | save a Wi-Fi network and join it (see below) |
| `wifi` / `wifi forget` | show the connection / forget the saved network |
| `dryrun on` / `dryrun off` | Wi-Fi commands are shown on the test page but not sent to the Roomba (see below) |
| `help` | list commands |

Every move is timed and stops on its own. With the RX wire connected, a bumper hit, or a cliff or wheel drop, also stops it. Turns are timed, not measured, so expect a few degrees of error.

## Driving over Wi-Fi

The ESP32 joins a Wi-Fi network and serves its robot link at `ws://roomba.local/ws`, with a test page at http://roomba.local/ to drive it. The USB console keeps working alongside it.

The web app connects to this address by itself when it opens: the light in its top bar turns green once the robot is found. Programs still run in the simulator until the teacher picks **Real robot** in Teacher corner. If `roomba.local` isn't found, type the IP address the ESP32 printed into Teacher corner's **Robot address** box.

1. **Pick a network.** The laptop and the ESP32 must be on the same one, and it must be **2.4 GHz** (the ESP32-S3 can't see 5 GHz). Use a phone hotspot or a travel router: school Wi-Fi usually blocks devices from talking to each other, and the ESP32 can't do login pages. On an iPhone hotspot, turn on **Maximize Compatibility**.
2. **Save it once** at the `roomba>` prompt. The board remembers it across resets and reflashes:
   ```
   wifi MyHotspot mypassword
   wifi "My Hotspot" "pass with spaces"
   ```
   It prints `wifi: connected to "MyHotspot", ip 172.20.10.3` when it joins.
3. **Test it.** On the laptop (or a phone on the same network), open **http://roomba.local/**, hold the arrow buttons, and try the song buttons (the same songs as the web app's play-song block, plus a test tune). If `roomba.local` doesn't load, use the IP address it printed instead.

How the link behaves:

- **Messages** are JSON and match the contract in [OVERVIEW.md](../OVERVIEW.md#interfaces). In: `{"cmd":"drive","left":150,"right":150}`, `{"cmd":"stop"}`, `{"cmd":"sound","id":0}` (songs 0 to 3: happy, beep beep, victory, oh no, stored on the Roomba; ids 4 to 8: baby shark, clown horn, barbie, celebrate, tung tung tung sahur, the same notes as the smartboard, played in parts; id 9 is a firmware-only test tune, see below). Out, about 15 times a second: `{"bumpLeft":false,"bumpRight":false,"encLeft":1234,"encRight":1250}`. Telemetry needs the RX wire.
- **Messages** are JSON and match the contract in [OVERVIEW.md](../OVERVIEW.md#interfaces). In: `{"cmd":"drive","left":150,"right":150}`, `{"cmd":"stop"}`, `{"cmd":"sound","id":0}` (songs 0 to 7: happy, beep beep, victory, oh no, baby shark, clown horn, barbie, celebrate, the same order as the web app's play-song block; id 8 is a firmware-only test tune, see below). Out, about 15 times a second: `{"bumpLeft":false,"bumpRight":false,"encLeft":1234,"encRight":1250}`.
- **Without the RX wire** (or while the Roomba is asleep) no real readings arrive. After 500 ms the ESP32 sends estimated wheel counts instead, worked out from the speeds the web app asked for, with `"estimated":true` and the bumpers always false. The commands still go to the Roomba, so the web app's moves finish and the robot drives, but distances and turns are only as good as speed × time, and bumper blocks never fire. The console says `sending estimated wheel counts` once when this starts. In Safe mode the Roomba still stops at cliffs and wheel drops on its own.
- **Watchdog:** if no command arrives for 500 ms, the wheels stop. Keep driving by repeating the `drive` message, as the web app does every 200 ms. Closing the tab or losing Wi-Fi stops the robot too.
- **After a cliff or wheel drop it stays stopped.** The Roomba drops to Passive and the wheels stop. The web app keeps repeating the same drive, but a repeat never puts the Roomba back in Safe mode, so it can't drive on from a stair edge. Only a different move (or a `stop` and then a move) does. The rule is in `main/link.c`.
- **One controller at a time.** A new connection takes over and the old one is dropped. The old web app tab shows "Robot in use in another tab" and stops retrying, so two tabs don't keep taking the robot from each other. Press **Connect** in Teacher corner to take it back.
- **No `init` needed.** Connecting sends Start + Safe automatically.
- The password is stored unencrypted in the ESP32's flash, so use a hotspot or router just for the kit.

## Long songs

A Roomba song holds at most 16 notes, and a rest counts as one. Songs 4 to 9 are longer, so the firmware sends them a part at a time: it stores up to 16 notes in a song slot, plays them, waits for them to end, then overwrites the slot with the next part. The parts borrow slot 3, and "oh no" is put back the next time song 3 is asked for (a song stored in slot 4 played nothing on the kit Roomba). Asking for another song cuts a long one short. Songs 4 to 8 use the same notes as `web/src/robot/songs.ts` and `firmware/beeps.html`.

| Song | Tune | Length | Where the notes come from |
|---|---|---|---|
| 4 baby shark | one verse: "Baby shark, doo doo…" three times, then the G G F# ending | 8.19 s | official Pinkfong "Baby Shark Dance" recording |
| 5 clown horn | two C#5-E5 honk phrases | 1.95 s | SyentifikFilms / clip recording |
| 6 barbie | "I'm a Barbie girl" hook, then "Life in plastic…", then "You can brush my hair…" | 8.50 s | the well-known hook, same notes as the smartboard tester |
| 7 celebrate | "Celebrate good times, come on" hook three times, then an Eb-C belt and an Ab cadence | 5.19 s | official Kool and the Gang recording |
| 8 tung tung tung sahur | nine "tung"s and "sa-hur" | 3.00 s | first 3 s of the FX Studio Sounds YouTube Short (`vwO4v_bB0RE`) |
| 9 like that | the intro riff of "Like That" (Future, Metro Boomin, Kendrick Lamar), twice | 12 s | a guitar tab of the intro; **[assumed]** even sixteenth notes at about 80 beats a minute |

- Songs 4 to 8 are the web app's extra play-song choices. Song 9 is a test tune the web app doesn't list.
- **[suggested]** The 30 ms wait between parts and the 20 ms wait before each part plays aren't tuned on a robot. If a later part doesn't play, raise `LONG_SONG_GAP_MS` in `main/roomba.c`.
- Baby shark, barbie, celebrate and like that are other people's melodies: decide whether they may stay before they go into the kit.

## Checking the web app without driving

The test page's **Web app monitor** shows every command the ESP32 receives, as it arrives, so you can check that each block sends the right thing.

1. Open **http://roomba.local/**. Tick **Dry run** if the Roomba should stay put, for example on its charger.
2. In the web app, wait for the top bar to say Connected, pick **Real robot** in Teacher corner, and press **Run**.
3. Each move shows up as one line, for example `↑ forward 150 mm/s · 0.7 s ≈ 100 mm (1.0 steps) · sent 4× · every ~200 ms · then stop`. Open **What each block should send** on the page to compare. A red line means something's off: a gap over 500 ms (the watchdog stopped the wheels), a song number the Roomba doesn't have, or a message the ESP32 couldn't read.

How it works:
- The page watches over a second connection, `ws://roomba.local/watch`. Watching doesn't take the robot away from the web app. Opening the page while the web app is connected only watches; click **Connect** to drive from the page instead.
- **Dry run** (the switch, or `dryrun on` at the console): the ESP32 still takes the web app's commands, but sends nothing to the Roomba. It pretends the wheels turn at the speeds asked for and sends made-up encoder counts, so the web app's moves finish as they would on the floor. No RX wire is needed. Switch it between runs, not during one: the counts jump between real and made-up, which can end a move early. It's off again after every restart.
- Watch messages, for anyone building on this, are listed in `main/ws_server.h`.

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
- **Build fails with "WebSocket support is off":** your `sdkconfig` is older than the Wi-Fi settings. Delete `firmware-idf/sdkconfig` and build again.

## Files

- `main/roomba.c`, `main/roomba.h`: Roomba Open Interface driver (start, Safe mode, Drive Direct, the songs, sensor query).
- `main/main.c`: the command console and start-up.
- `main/motion.c`, `main/motion.h`: owns the wheels. Ends timed moves, stops on bumps and cliffs, reads the sensors.
- `main/link.c`, `main/link.h`: decides when a Wi-Fi drive may re-enter Safe mode (only for a new move). Plain C, tested on a laptop.
- `test/`: host tests for `link.c`. Run `make -C firmware-idf/test`; it needs only a C compiler.
- `main/wifi.c`, `main/wifi.h`: joins the saved network, reconnects, and announces `roomba.local`.
- `main/ws_server.c`, `main/ws_server.h`: the WebSocket robot link, the watch link and dry run, and the test page.
- `main/idf_component.yml`: pulls in the `espressif/mdns` component (downloaded on the first build, needs internet once).
- `sdkconfig.defaults`: console over USB-JTAG, WebSocket support, 4 MB flash with a 1.5 MB app partition.
