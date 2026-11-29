// Host tests for main/link.c. Run from the repo root:  make -C firmware-idf/test
#include <stdio.h>
#include "link.h"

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
    link_t link;

    // A program drives, with the tab's heartbeat repeating the command.
    link_init(&link);
    expect(link_drive(&link, 150, 150), true, "first drive enters Safe");
    expect(link.driving, true, "driving after a drive");
    expect(link_drive(&link, 150, 150), false, "heartbeat does not re-enter Safe");
    expect(link_drive(&link, 150, 150), false, "second heartbeat does not re-enter Safe");
    expect(link_drive(&link, -100, 100), true, "a different move enters Safe");
    expect(link_drive(&link, -100, 100), false, "its heartbeat does not");

    // The watchdog stops the wheels (Wi-Fi hiccup), then the same heartbeat
    // comes back. If the Roomba dropped to Passive at a cliff meanwhile, it
    // must stay there.
    link_init(&link);
    link_drive(&link, 150, 150);
    link_halt(&link);
    expect(link.driving, false, "not driving after the watchdog stop");
    expect(link_drive(&link, 150, 150), false, "same heartbeat after a watchdog stop does not re-enter Safe");
    expect(link.driving, true, "driving again once the heartbeat is back");
    link_halt(&link);
    link_halt(&link);
    expect(link_drive(&link, 150, 150), false, "nor after several watchdog stops");
    link_halt(&link);
    expect(link_drive(&link, 150, 100), true, "a different move after a watchdog stop enters Safe");

    // The program stops and later asks for the same speeds: a new move.
    link_init(&link);
    link_drive(&link, 150, 150);
    link_stop(&link);
    expect(link.driving, false, "not driving after stop");
    expect(link_drive(&link, 150, 150), true, "same speeds after a stop command enter Safe");

    // Stopping with drive 0, 0 counts the same as a stop command.
    link_init(&link);
    link_drive(&link, 150, 150);
    expect(link_drive(&link, 0, 0), true, "drive 0, 0 is a different move");
    expect(link.driving, false, "not driving after drive 0, 0");
    expect(link_drive(&link, 0, 0), false, "repeating drive 0, 0 does not re-enter Safe");
    expect(link_drive(&link, 150, 150), true, "same speeds after drive 0, 0 enter Safe");

    // A stop that follows a watchdog stop still ends the move.
    link_init(&link);
    link_drive(&link, 150, 150);
    link_halt(&link);
    link_stop(&link);
    expect(link_drive(&link, 150, 150), true, "watchdog stop, then stop command: same speeds enter Safe");

    // A tab connecting starts afresh, whatever the last tab was doing.
    link_init(&link);
    link_drive(&link, 150, 150);
    link_halt(&link);  // disconnect
    link_init(&link);  // the tab is back
    expect(link.driving, false, "not driving after a tab connects");
    expect(link_drive(&link, 150, 150), true, "first drive after a tab connects enters Safe");

    printf("%d checks, %d failed\n", checks, failures);
    return failures ? 1 : 0;
}
