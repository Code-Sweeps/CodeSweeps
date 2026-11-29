#include "watchdog.h"

void watchdog_init(watchdog_t *wd, uint32_t timeout_ms) {
    wd->timeout_ms = timeout_ms;
    wd->last_feed_ms = 0;
    wd->armed = false;
}

void watchdog_feed(watchdog_t *wd, uint32_t now_ms) {
    wd->last_feed_ms = now_ms;
    wd->armed = true;
}

bool watchdog_check(watchdog_t *wd, uint32_t now_ms) {
    if (!wd->armed || (uint32_t)(now_ms - wd->last_feed_ms) < wd->timeout_ms) return false;
    wd->armed = false;  // fire once per silence; the next feed re-arms it
    return true;
}
