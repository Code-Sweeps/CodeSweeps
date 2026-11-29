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

// Short cues for the smartboard songs. The mp3 plays in the browser; the
// Roomba cannot play a file, and slots 0 to 3 are already full, so these load
// into slot 4 when asked for. Original cues, not the recordings' melodies.
// shortcut: the Roomba ignores a Song command while a song is still playing,
// so a second of these sent immediately can repeat the previous cue. Wait for
// it to finish before sending the next, if that matters.
static const oi_note_t BABY_SHARK[] = {{67, 6}, {67, 6}, {71, 8}, {OI_REST, 6}, {74, 6}, {74, 6}, {79, 16}};
static const oi_note_t CLOWN_HORN[] = {{58, 14}, {OI_REST, 6}, {53, 28}};
static const oi_note_t BARBIE[] = {{88, 8}, {91, 8}, {96, 16}, {91, 8}, {96, 20}};
static const oi_note_t CELEBRATE[] = {{79, 8}, {84, 8}, {88, 8}, {91, 16}, {96, 24}};

static const oi_song_t EXTRA_SONGS[] = {
    SONG("baby shark", BABY_SHARK),
    SONG("clown horn", CLOWN_HORN),
    SONG("barbie", BARBIE),
    SONG("celebrate", CELEBRATE),
};
#define EXTRA_SONG_COUNT ((int)(sizeof(EXTRA_SONGS) / sizeof(EXTRA_SONGS[0])))

const oi_song_t *oi_song_by_id(int id) {
    if (id >= 0 && id < OI_SONG_COUNT) return &OI_SONGS[id];
    if (id >= OI_SONG_COUNT && id < OI_SONG_COUNT + EXTRA_SONG_COUNT) return &EXTRA_SONGS[id - OI_SONG_COUNT];
    return NULL;
}

int oi_song_slot(int id) {
    if (id >= 0 && id < OI_SONG_COUNT) return id;
    if (oi_song_by_id(id)) return OI_SONG_SLOTS - 1;
    return -1;
}

int oi_web_song_count(void) {
    return OI_SONG_COUNT + EXTRA_SONG_COUNT;
}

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
