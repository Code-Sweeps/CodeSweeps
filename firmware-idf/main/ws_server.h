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

#include "esp_err.h"

#define WS_WATCHDOG_MS 500

esp_err_t ws_server_start(void);
