// Roomba Open Interface command bytes and the web app's songs. See oi.h.

#include "oi.h"

// Opcodes from the Roomba 600 OI spec.
#define OP_START         128
#define OP_SAFE          131
#define OP_SONG          140
#define OP_PLAY          141
#define OP_DRIVE_DIRECT  145
#define OP_STREAM        148
#define OP_PAUSE_STREAM  150

// ---- Songs -----------------------------------------------------------------
//
// [suggested] The tunes are made up here; only their names and order come
// from the web app. Notes are MIDI numbers (60 = C, 261.6 Hz; 72 is the C
// above it), durations are in 1/64 s.

static const oi_note_t HAPPY[] = {{72, 8}, {76, 8}, {79, 8}, {84, 8}, {79, 8}, {84, 16}};
static const oi_note_t BEEP_BEEP[] = {{84, 10}, {OI_REST, 6}, {84, 10}};
static const oi_note_t VICTORY[] = {{67, 8}, {72, 8}, {76, 8}, {79, 16}, {76, 8}, {79, 32}};
static const oi_note_t OH_NO[] = {{67, 16}, {66, 16}, {65, 16}, {64, 40}};

#define SONG(name, notes) {name, notes, sizeof(notes) / sizeof((notes)[0])}

const oi_song_t OI_SONGS[OI_SONG_COUNT] = {
    SONG("happy", HAPPY),
    SONG("beep beep", BEEP_BEEP),
    SONG("victory", VICTORY),
    SONG("oh no", OH_NO),
};

// ---- Commands --------------------------------------------------------------

size_t oi_start(uint8_t *buf) {
    buf[0] = OP_START;
    return 1;
}

size_t oi_safe(uint8_t *buf) {
    buf[0] = OP_SAFE;
    return 1;
}

static uint16_t speed_bits(int mm_s) {
    if (mm_s > OI_MAX_SPEED) mm_s = OI_MAX_SPEED;
    if (mm_s < -OI_MAX_SPEED) mm_s = -OI_MAX_SPEED;
    return (uint16_t)(int16_t)mm_s;
}

size_t oi_drive_direct(uint8_t *buf, int left_mm_s, int right_mm_s) {
    const uint16_t left = speed_bits(left_mm_s);
    const uint16_t right = speed_bits(right_mm_s);
    buf[0] = OP_DRIVE_DIRECT;
    buf[1] = (uint8_t)(right >> 8);
    buf[2] = (uint8_t)(right & 0xFF);
    buf[3] = (uint8_t)(left >> 8);
    buf[4] = (uint8_t)(left & 0xFF);
    return 5;
}

size_t oi_song(uint8_t *buf, int number, const oi_note_t *notes, size_t count) {
    if (number < 0 || number >= OI_SONG_SLOTS) return 0;
    if (count < 1 || count > OI_SONG_MAX_NOTES) return 0;
    size_t n = 0;
    buf[n++] = OP_SONG;
    buf[n++] = (uint8_t)number;
    buf[n++] = (uint8_t)count;
    for (size_t i = 0; i < count; i++) {
        buf[n++] = notes[i].note;
        buf[n++] = notes[i].duration;
    }
    return n;
}

size_t oi_play(uint8_t *buf, int number) {
    if (number < 0 || number >= OI_SONG_SLOTS) return 0;
    buf[0] = OP_PLAY;
    buf[1] = (uint8_t)number;
    return 2;
}

size_t oi_stream(uint8_t *buf, const uint8_t *packet_ids, size_t count) {
    if (count < 1 || count > OI_MAX_STREAM_IDS) return 0;
    size_t n = 0;
    buf[n++] = OP_STREAM;
    buf[n++] = (uint8_t)count;
    for (size_t i = 0; i < count; i++) buf[n++] = packet_ids[i];
    return n;
}

size_t oi_pause_stream(uint8_t *buf) {
    buf[0] = OP_PAUSE_STREAM;
    buf[1] = 0;
    return 2;
}
