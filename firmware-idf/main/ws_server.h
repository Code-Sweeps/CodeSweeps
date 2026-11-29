// The Wi-Fi robot link: a WebSocket at ws://roomba.local/ws, plus a small
// test page at http://roomba.local/.
//
// Messages are JSON, matching the "Runtime <-> ESP32" contract in OVERVIEW.md:
//   in:   {"cmd":"drive","left":150,"right":150}   {"cmd":"stop"}   {"cmd":"sound","id":0}
//   out:  {"bumpLeft":false,"bumpRight":false,"encLeft":1234,"encRight":1250}   ~15 per second
//
// One controller at a time: a new connection takes over from the old one.
// The wheels stop if no command arrives for WS_WATCHDOG_MS, or the link drops.
#pragma once

#include <stdbool.h>
#include <stdint.h>
#include "esp_err.h"

#define WS_WATCHDOG_MS 500

// WebSocket close code sent to a controller when a newer one takes over.
#define WS_CLOSE_REPLACED 4001

esp_err_t ws_server_start(void);

// Latency test. Tells the controller the BOOT button was pressed. Returns
// false if nobody is connected. Extra messages, beyond the OVERVIEW contract:
//   in:   {"cmd":"led","on":true,"seq":1}  ->  out: {"type":"led","on":true,"seq":1}
//         {"cmd":"ping","seq":1}           ->  out: {"type":"pong","seq":1}
//         {"cmd":"ack","seq":1}            (reply to a button message)
//   out:  {"type":"button","seq":1}    ->  after the ack: {"type":"buttonRtt","seq":1,"ms":23.4}
bool ws_server_button_pressed(int64_t pressed_at_us);
