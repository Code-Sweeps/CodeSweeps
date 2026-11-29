// Reads the Roomba's sensor stream (Open Interface Stream, opcode 148).
//
// The Roomba sends one frame every 15 ms:
//
//   [19][N][packet id][data...][packet id][data...]...[checksum]
//
// N counts the bytes between itself and the checksum. All bytes of a frame,
// from the 19 through the checksum, add up to 0 modulo 256.
//
// Plain C with no ESP-IDF headers, so it can be tested on a laptop
// (see firmware/test/).
#pragma once

#include <stdbool.h>
#include <stddef.h>
#include <stdint.h>

#define OI_STREAM_HEADER       19
// Longest payload we accept. Ours is 10 bytes (packets 7, 35, 43, 44). A
// small limit means a stray 19 in the data is thrown out quickly.
#define OI_STREAM_MAX_PAYLOAD  16
#define OI_MODE_UNKNOWN        0xFF

// Sensor packets this parser understands.
#define OI_PKT_BUMPS_WHEELDROPS  7   // 1 byte
#define OI_PKT_OI_MODE           35  // 1 byte
#define OI_PKT_ENC_LEFT          43  // 2 bytes, high byte first
#define OI_PKT_ENC_RIGHT         44  // 2 bytes, high byte first

typedef struct {
    bool bump_left;
    bool bump_right;
    bool wheel_drop_left;
    bool wheel_drop_right;
    uint8_t oi_mode;     // packet 35, or OI_MODE_UNKNOWN if the frame has none
    // Raw 16-bit counts; they wrap around. The spec calls them signed
    // (-32768..32767). Kept unsigned here: the same bits, and what the tab
    // expects.
    uint16_t enc_left;
    uint16_t enc_right;
} oi_sensors_t;

typedef struct {
    uint8_t buf[OI_STREAM_MAX_PAYLOAD + 3];  // header, N, payload, checksum
    size_t len;
    uint32_t bad_frames;  // header candidates thrown out: bad checksum or contents
} oi_stream_t;

void oi_stream_init(oi_stream_t *s);

// Feed one byte from the UART. Returns true when this byte completes a valid
// frame holding packets 7, 43 and 44; `out` then has the decoded values.
// After a bad frame it looks for the next 19, starting inside the bytes it
// already has, so a 19 in the data can't keep it out of step.
bool oi_stream_feed(oi_stream_t *s, uint8_t byte, oi_sensors_t *out);
