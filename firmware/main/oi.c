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
// Songs 0 to 3 are the tunes stored on the Roomba at boot. Ids 4 to 8 are
// the same notes as web/src/robot/songs.ts, split into chunks of at most
// 16 notes so each chunk fits the free slot. Notes are MIDI numbers
// (60 = C, 261.6 Hz; 72 is the C above it), durations are in 1/64 s.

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

// Slots 0 to 3 are already full, so these load into slot 4 one chunk at a
// time. shortcut: the Roomba ignores a Song command while a song is still
// playing, so the firmware waits for each chunk to finish before the next.

static const oi_note_t BABY_SHARK_0[] = {{62, 8}, {64, 8}, {67, 15}, {OI_REST, 2}, {67, 14}, {OI_REST, 2}, {67, 14}, {OI_REST, 2}, {67, 15}, {OI_REST, 2}, {67, 14}, {OI_REST, 2}, {67, 14}, {OI_REST, 2}, {67, 17}};
static const oi_note_t BABY_SHARK_1[] = {{62, 8}, {64, 8}, {67, 15}, {OI_REST, 2}, {67, 14}, {OI_REST, 2}, {67, 14}, {OI_REST, 2}, {67, 15}, {OI_REST, 2}, {67, 14}, {OI_REST, 2}, {67, 14}, {OI_REST, 2}, {67, 17}};
static const oi_note_t BABY_SHARK_2[] = {{62, 8}, {64, 8}, {67, 15}, {OI_REST, 2}, {67, 14}, {OI_REST, 2}, {67, 14}, {OI_REST, 2}, {67, 15}, {OI_REST, 2}, {67, 14}, {OI_REST, 2}, {67, 14}, {OI_REST, 2}, {67, 17}};
static const oi_note_t BABY_SHARK_3[] = {{67, 14}, {OI_REST, 2}, {67, 14}, {OI_REST, 3}, {66, 32}, {OI_REST, 32}, {OI_REST, 32}, {OI_REST, 2}};

static const oi_note_t CLOWN_HORN_0[] = {{73, 7}, {OI_REST, 2}, {76, 5}, {OI_REST, 3}, {73, 6}, {OI_REST, 2}, {76, 5}, {OI_REST, 2}, {72, 6}, {OI_REST, 3}, {76, 8}, {OI_REST, 27}};
static const oi_note_t CLOWN_HORN_1[] = {{73, 7}, {OI_REST, 2}, {76, 5}, {OI_REST, 3}, {73, 6}, {OI_REST, 2}, {76, 5}, {OI_REST, 2}, {72, 6}, {OI_REST, 3}, {76, 8}};

static const oi_note_t BARBIE_0[] = {{80, 12}, {76, 12}, {80, 12}, {85, 12}, {81, 24}, {OI_REST, 16}, {78, 12}, {75, 12}, {78, 12}, {83, 12}, {80, 24}, {78, 12}, {76, 16}};
static const oi_note_t BARBIE_1[] = {{76, 12}, {73, 12}, {78, 24}, {73, 24}, {OI_REST, 24}, {78, 12}, {76, 12}, {80, 24}, {78, 24}};
static const oi_note_t BARBIE_2[] = {{80, 12}, {76, 12}, {80, 12}, {85, 12}, {81, 24}, {81, 16}, {78, 12}, {75, 12}, {78, 12}, {83, 12}, {80, 24}, {78, 12}, {76, 16}};

static const oi_note_t CELEBRATE_0[] = {{70, 8}, {72, 6}, {70, 5}, {OI_REST, 2}, {75, 8}, {OI_REST, 2}, {75, 32}, {OI_REST, 16}, {70, 8}, {72, 6}, {70, 5}, {OI_REST, 2}, {75, 8}, {OI_REST, 2}, {75, 32}};
static const oi_note_t CELEBRATE_1[] = {{70, 8}, {72, 6}, {70, 5}, {OI_REST, 2}, {75, 8}, {OI_REST, 2}, {75, 32}};
static const oi_note_t CELEBRATE_2[] = {{75, 24}, {OI_REST, 8}, {72, 32}, {70, 8}, {72, 6}, {70, 5}, {OI_REST, 2}, {75, 8}, {OI_REST, 2}, {68, 32}};

static const oi_note_t TUNG_TUNG_SAHUR_0[] = {{OI_REST, 12}, {61, 12}, {OI_REST, 6}, {61, 12}, {OI_REST, 5}, {60, 12}, {OI_REST, 6}, {60, 12}, {OI_REST, 4}, {60, 12}, {OI_REST, 7}, {60, 12}, {OI_REST, 5}, {59, 12}, {OI_REST, 5}};
static const oi_note_t TUNG_TUNG_SAHUR_1[] = {{59, 12}, {OI_REST, 5}, {59, 8}, {OI_REST, 3}, {58, 15}, {OI_REST, 3}, {61, 12}};


static const oi_song_t BABY_SHARK_CHUNKS[] = {
    SONG("baby shark", BABY_SHARK_0),
    SONG("baby shark", BABY_SHARK_1),
    SONG("baby shark", BABY_SHARK_2),
    SONG("baby shark", BABY_SHARK_3),
};
static const oi_song_t CLOWN_HORN_CHUNKS[] = {
    SONG("clown horn", CLOWN_HORN_0),
    SONG("clown horn", CLOWN_HORN_1),
};
static const oi_song_t BARBIE_CHUNKS[] = {
    SONG("barbie", BARBIE_0),
    SONG("barbie", BARBIE_1),
    SONG("barbie", BARBIE_2),
};
static const oi_song_t CELEBRATE_CHUNKS[] = {
    SONG("celebrate", CELEBRATE_0),
    SONG("celebrate", CELEBRATE_1),
    SONG("celebrate", CELEBRATE_2),
};
static const oi_song_t TUNG_TUNG_SAHUR_CHUNKS[] = {
    SONG("tung tung tung sahur", TUNG_TUNG_SAHUR_0),
    SONG("tung tung tung sahur", TUNG_TUNG_SAHUR_1),
};

typedef struct {
    const char *name;
    const oi_song_t *chunks;
    int nchunks;
} oi_cue_t;

static const oi_cue_t EXTRA_CUES[] = {
    {"baby shark", BABY_SHARK_CHUNKS, 4},
    {"clown horn", CLOWN_HORN_CHUNKS, 2},
    {"barbie", BARBIE_CHUNKS, 3},
    {"celebrate", CELEBRATE_CHUNKS, 3},
    {"tung tung tung sahur", TUNG_TUNG_SAHUR_CHUNKS, 2},
};
#define EXTRA_SONG_COUNT ((int)(sizeof(EXTRA_CUES) / sizeof(EXTRA_CUES[0])))

static const oi_cue_t *cue_by_id(int id) {
    if (id >= OI_SONG_COUNT && id < OI_SONG_COUNT + EXTRA_SONG_COUNT) {
        return &EXTRA_CUES[id - OI_SONG_COUNT];
    }
    return NULL;
}

const oi_song_t *oi_song_by_id(int id) {
    if (id >= 0 && id < OI_SONG_COUNT) return &OI_SONGS[id];
    const oi_cue_t *cue = cue_by_id(id);
    return cue ? &cue->chunks[0] : NULL;
}

int oi_cue_chunk_count(int id) {
    const oi_cue_t *cue = cue_by_id(id);
    return cue ? cue->nchunks : 0;
}

const oi_song_t *oi_cue_chunk(int id, int chunk) {
    const oi_cue_t *cue = cue_by_id(id);
    if (!cue || chunk < 0 || chunk >= cue->nchunks) return NULL;
    return &cue->chunks[chunk];
}

int oi_song_slot(int id) {
    if (id >= 0 && id < OI_SONG_COUNT) return id;
    if (cue_by_id(id)) return OI_SONG_SLOTS - 1;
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
