// Remembers what the tab last asked the wheels to do, and decides when a
// drive command may put the Roomba back into Safe mode.
//
// After a cliff or wheel drop the Roomba falls back to Passive and ignores
// drive commands. It must stay stopped until the program asks for a
// different move. The tab repeats the same drive every 200 ms as a heartbeat,
// so a repeat is never a reason to re-enter Safe, not even after the
// watchdog stopped the wheels: the robot may be sitting at a stair edge.
//
// Plain C with no ESP-IDF headers, so it can be tested on a laptop
// (see firmware-idf/test/).
#pragma once

#include <stdbool.h>

typedef struct {
    bool driving;  // the tab has the wheels turning
    int left;      // the move the tab last asked for, in mm/s;
    int right;     // 0, 0 once it asked to stop
} link_t;

// Call at start-up and when a tab connects. The first drive after it is a
// new move.
void link_init(link_t *link);

// A drive command from the tab. Returns true if Safe must be sent before it:
// only when the speeds differ from the move the tab last asked for.
bool link_drive(link_t *link, int left, int right);

// A stop command from the tab. The move is over, so the same speeds again
// are a new move.
void link_stop(link_t *link);

// The wheels were stopped by something other than the tab's own command: the
// watchdog, a disconnect, or the console taking over. The move is remembered,
// so the same heartbeat arriving again is not a new move.
void link_halt(link_t *link);
