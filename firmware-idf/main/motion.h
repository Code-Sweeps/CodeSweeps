// Owns the Roomba's wheels. The serial console and the Wi-Fi link both drive
// through here, so the safety rules live in one place:
//   - every drive has a deadline and stops on its own when it passes
//   - a bumper hit, or a drop out of Safe mode (cliff, wheel drop), stops it
#pragma once

#include <stdbool.h>
#include <stdint.h>
#include "roomba.h"

// Start the background task that ends moves and polls the sensors.
void motion_start(void);

// Drive the wheels (mm/s) until `duration_ms` from now. Calling it again while
// moving updates the speeds and pushes the deadline back, which is how the
// Wi-Fi watchdog works: each command buys another short window.
//
// `enter_safe`: send Safe first. The Roomba falls back to Passive after a
// cliff or wheel drop and then ignores drive commands, so a new move must
// re-enter Safe. A repeat of the same move must not: the robot may be at a
// stair edge. The console passes true; Wi-Fi asks link_drive() (link.h).
//
// `expire_msg` is printed when the deadline passes; NULL prints nothing.
void motion_drive(int left, int right, bool enter_safe, uint32_t duration_ms, const char *expire_msg);

// Stop now. Returns true if something was moving.
bool motion_stop(void);

// Called with every sensor reading (about 15 per second) while set.
// Pass NULL to turn it off. Runs on the motion task: keep it quick.
typedef void (*motion_telemetry_cb_t)(const roomba_status_t *st);
void motion_set_telemetry_cb(motion_telemetry_cb_t cb);
