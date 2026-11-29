// The Wi-Fi robot link: a WebSocket at ws://roomba.local/ws, plus a small
// test page at http://roomba.local/.
//
// Messages are JSON, matching the "Runtime <-> ESP32" contract in OVERVIEW.md:
//   in:   {"cmd":"drive","left":150,"right":150}   {"cmd":"stop"}   {"cmd":"sound","id":0}
//   out:  {"bumpLeft":false,"bumpRight":false,"encLeft":1234,"encRight":1250}   ~15 per second
//
// One controller at a time: a new connection takes over from the old one.
// The wheels stop if no command arrives for WS_WATCHDOG_MS, or the link drops.
//
// Watching: test pages can also connect to ws://roomba.local/watch. They don't
// drive. They get a copy of every command the controller sends, and the
// sensor readings, so the test page can show what the web app is doing:
//   out:  {"type":"hello","dryRun":false,"controller":true,"t":1234}   on connect
//         {"type":"cmd","cmd":"drive","left":150,"right":150,"t":1234}
//         {"type":"cmd","cmd":"stop","t":1234}
//         {"type":"cmd","cmd":"sound","id":2,"t":1234}
//         {"type":"ignored","why":"unknown cmd","t":1234}
//         {"type":"watchdog","t":1234}          the wheels stopped: no command for 500 ms
//         {"type":"controller","on":true,"t":1234}
//         {"type":"dryRun","on":true}
//   in:   {"cmd":"dryRun","on":true}
// "t" is milliseconds since the ESP32 started, so gaps between commands are exact.
//
// Dry run: commands are still accepted, watched and timed, but nothing is sent
// to the Roomba, so it can sit on its charger. The ESP32 pretends the wheels
// turn at the speeds asked for and sends made-up encoder counts (with
// "dryRun":true), so the web app's moves still finish. Off at every start.
#pragma once

#include <stdbool.h>
#include <stdint.h>
#include "esp_err.h"

#define WS_WATCHDOG_MS 500

// WebSocket close code sent to a controller when a newer one takes over.
#define WS_CLOSE_REPLACED 4001

esp_err_t ws_server_start(void);

void ws_server_set_dry_run(bool on);
bool ws_server_dry_run(void);

// Latency test. Tells the controller the BOOT button was pressed. Returns
// false if nobody is connected. Extra messages, beyond the OVERVIEW contract:
//   in:   {"cmd":"led","on":true,"seq":1}  ->  out: {"type":"led","on":true,"seq":1}
//         {"cmd":"ping","seq":1}           ->  out: {"type":"pong","seq":1}
//         {"cmd":"ack","seq":1}            (reply to a button message)
//   out:  {"type":"button","seq":1}    ->  after the ack: {"type":"buttonRtt","seq":1,"ms":23.4}
bool ws_server_button_pressed(int64_t pressed_at_us);
