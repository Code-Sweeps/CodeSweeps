// Host tests for main/watchdog.c. Run from the repo root:  make -C firmware/test
#include <stdio.h>
#include "watchdog.h"

static int failures;
static int checks;

static void expect(bool got, bool want, const char *what) {
    checks++;
    if (got != want) {
        failures++;
        printf("FAIL %s: want %s, got %s\n", what, want ? "true" : "false", got ? "true" : "false");
    }
}

int main(void) {
    watchdog_t wd;

    // The sequence from issue #22.
    watchdog_init(&wd, WATCHDOG_TIMEOUT_MS);
    watchdog_feed(&wd, 0);
    expect(watchdog_check(&wd, 499), false, "499 ms after feed");
    expect(watchdog_check(&wd, 500), true, "500 ms after feed");
    expect(watchdog_check(&wd, 600), false, "fires only once");
    watchdog_feed(&wd, 700);
    expect(watchdog_check(&wd, 1199), false, "re-armed, 499 ms after feed");
    expect(watchdog_check(&wd, 1200), true, "re-armed, 500 ms after feed");

    // Does nothing before the first command.
    watchdog_init(&wd, WATCHDOG_TIMEOUT_MS);
    expect(watchdog_check(&wd, 0), false, "fresh watchdog at 0");
    expect(watchdog_check(&wd, 100000), false, "fresh watchdog much later");

    // Regular feeds (the tab's heartbeat) never trip it.
    watchdog_init(&wd, WATCHDOG_TIMEOUT_MS);
    bool tripped = false;
    for (uint32_t t = 0; t < 10000; t += 200) {
        watchdog_feed(&wd, t);
        tripped |= watchdog_check(&wd, t + 199);
    }
    expect(tripped, false, "heartbeat every 200 ms");

    // The millisecond clock wraps after 49 days.
    watchdog_init(&wd, WATCHDOG_TIMEOUT_MS);
    watchdog_feed(&wd, UINT32_MAX - 100);
    expect(watchdog_check(&wd, UINT32_MAX), false, "before the wrap");
    expect(watchdog_check(&wd, 398), false, "after the wrap, 499 ms");
    expect(watchdog_check(&wd, 399), true, "after the wrap, 500 ms");

    printf("%d checks, %d failed\n", checks, failures);
    return failures ? 1 : 0;
}
