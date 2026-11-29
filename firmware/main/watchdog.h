// Stops the robot when commands stop arriving (Risk 6 in OVERVIEW.md).
// A closed laptop lid, a dropped Wi-Fi link and a crashed tab all look like
// silence, so one timer covers them all.
//
// Plain C with no ESP-IDF headers, so it can be tested on a laptop with a
// fake clock (see firmware/test/).
#pragma once

#include <stdbool.h>
#include <stdint.h>

#define WATCHDOG_TIMEOUT_MS 500

typedef struct {
    uint32_t timeout_ms;
    uint32_t last_feed_ms;
    bool armed;
} watchdog_t;

// Starts disarmed: it does nothing until the first feed.
void watchdog_init(watchdog_t *wd, uint32_t timeout_ms);

// Call on every valid command. Re-arms the watchdog.
void watchdog_feed(watchdog_t *wd, uint32_t now_ms);

// True once, the first time timeout_ms has passed since the last feed.
// Uses unsigned subtraction, so the clock wrapping around is fine.
bool watchdog_check(watchdog_t *wd, uint32_t now_ms);
