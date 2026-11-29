// Parser for the Roomba's sensor stream. See stream.h.
//
// Bytes are collected in a small buffer that always starts at a possible
// header. When what is in the buffer turns out not to be a frame, only its
// first byte is dropped and the rest is looked at again. Throwing the whole
// buffer away instead could keep the parser out of step for good: a
// stationary robot repeats the same frame, so a 19 among its data bytes would
// be taken for the header every time.

#include "stream.h"

#include <string.h>

void oi_stream_init(oi_stream_t *s) {
    s->len = 0;
    s->bad_frames = 0;
}

static void drop(oi_stream_t *s, size_t count) {
    s->len -= count;
    memmove(s->buf, s->buf + count, s->len);
}

// Reads the [packet id][data] pairs between N and the checksum. False if the
// payload has a packet we don't know, one cut short, or lacks 7, 43 or 44.
static bool decode(const uint8_t *p, size_t len, oi_sensors_t *out) {
    oi_sensors_t v = {.oi_mode = OI_MODE_UNKNOWN};
    bool bumps = false, left = false, right = false;

    size_t i = 0;
    while (i < len) {
        const uint8_t id = p[i++];
        const size_t size = (id == OI_PKT_ENC_LEFT || id == OI_PKT_ENC_RIGHT) ? 2 : 1;
        if (len - i < size) return false;

        switch (id) {
            case OI_PKT_BUMPS_WHEELDROPS:
                v.bump_right       = p[i] & 0x01;
                v.bump_left        = p[i] & 0x02;
                v.wheel_drop_right = p[i] & 0x04;
                v.wheel_drop_left  = p[i] & 0x08;
                bumps = true;
                break;
            case OI_PKT_OI_MODE:
                v.oi_mode = p[i];
                break;
            case OI_PKT_ENC_LEFT:
                v.enc_left = (uint16_t)(p[i] << 8 | p[i + 1]);
                left = true;
                break;
            case OI_PKT_ENC_RIGHT:
                v.enc_right = (uint16_t)(p[i] << 8 | p[i + 1]);
                right = true;
                break;
            default:
                return false;
        }
        i += size;
    }
    if (!bumps || !left || !right) return false;
    *out = v;
    return true;
}

bool oi_stream_feed(oi_stream_t *s, uint8_t byte, oi_sensors_t *out) {
    s->buf[s->len++] = byte;
    bool decoded = false;

    while (s->len > 0) {
        if (s->buf[0] != OI_STREAM_HEADER) {
            drop(s, 1);
            continue;
        }
        if (s->len < 2) break;

        const size_t payload = s->buf[1];
        if (payload == 0 || payload > OI_STREAM_MAX_PAYLOAD) {
            drop(s, 1);  // not a length we ever ask for, so not a header
            continue;
        }
        const size_t total = payload + 3;
        if (s->len < total) break;

        uint8_t sum = 0;
        for (size_t i = 0; i < total; i++) sum = (uint8_t)(sum + s->buf[i]);

        if (sum == 0 && decode(s->buf + 2, payload, out)) {
            decoded = true;
            drop(s, total);
        } else {
            s->bad_frames++;
            drop(s, 1);
        }
    }
    return decoded;
}
