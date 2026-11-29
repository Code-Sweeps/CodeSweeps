// Parses command messages from the smartboard tab (OVERVIEW.md, "Runtime to ESP32"):
//
//   {"cmd":"drive","left":150,"right":150}   wheel speeds in mm/s, -500..500
//   {"cmd":"stop"}
//   {"cmd":"sound","id":0}
//
// Plain C with no ESP-IDF headers, so it can be tested on a laptop
// (see firmware/test/). Anything that is not exactly one of the shapes above
// is CMD_INVALID: unknown cmd, missing or extra fields, repeated fields,
// non-integers such as 150.0, and out-of-range values.
#pragma once

#include <stddef.h>

#define PROTOCOL_MAX_SPEED     500   // mm/s, the Roomba's own limit
#define PROTOCOL_MAX_SOUND_ID  255   // [suggested] until the command schema (WS0-1) fixes the range

typedef enum {
    CMD_INVALID = 0,
    CMD_DRIVE,
    CMD_STOP,
    CMD_SOUND,
} command_kind_t;

typedef struct {
    command_kind_t kind;
    int left;      // CMD_DRIVE only
    int right;     // CMD_DRIVE only
    int sound_id;  // CMD_SOUND only
} command_t;

// `text` does not need to be NUL-terminated. Unused fields are 0.
command_t parse_command(const char *text, size_t len);
