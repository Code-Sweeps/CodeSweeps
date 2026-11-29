// The bytes of each Roomba Open Interface (OI) command the firmware sends,
// and the songs the web app's play-song block can ask for.
// Reference: iRobot Roomba 600 Open Interface Spec (linked in OVERVIEW.md).
//
// Plain C with no ESP-IDF headers, so the exact bytes can be tested on a
// laptop (see firmware/test/). There is no function for Full mode (132) on
// purpose: it turns off the cliff and wheel-drop protection.
#pragma once

#include <stddef.h>
#include <stdint.h>

#define OI_MAX_SPEED        500  // mm/s, the range of Drive Direct
#define OI_SONG_SLOTS       5    // the Roomba stores songs 0..4
#define OI_SONG_MAX_NOTES   16
#define OI_NOTE_MIN         31   // MIDI note numbers the Roomba can play
#define OI_NOTE_MAX         127
#define OI_REST             0    // any note outside 31..127 is a silent rest
#define OI_MAX_STREAM_IDS   8
#define OI_CUE_MAX_CHUNKS   4    // ids 4 to 8, each chunk at most 16 notes

// Room for the longest command: a 16-note song.
#define OI_MAX_COMMAND      (3 + 2 * OI_SONG_MAX_NOTES)

typedef struct {
    uint8_t note;      // MIDI note number, or OI_REST
    uint8_t duration;  // in 1/64 s
} oi_note_t;

typedef struct {
    const char *name;
    const oi_note_t *notes;
    size_t count;
} oi_song_t;

// Songs 0 to 3, in the order of SONGS in web/src/blocks/blocks.ts:
// happy, beep beep, victory, oh no. They are stored in those slots at boot.
// Ids 4 to 8 (baby shark, clown horn, barbie, celebrate, tung tung tung sahur)
// are not stored: oi_song_slot says to load them into the last slot when they
// are played.
#define OI_SONG_COUNT 4
extern const oi_song_t OI_SONGS[OI_SONG_COUNT];

// The tune for a web song id, or NULL. Ids 0 to 3 are OI_SONGS. Ids 4 to 8
// return the first chunk; use oi_cue_chunk() to walk the rest.
const oi_song_t *oi_song_by_id(int id);

// Number of chunks for a cue id (4 to 8), or 0 if the id is a stored song
// or is invalid. Each chunk has 1 to 16 notes.
int oi_cue_chunk_count(int id);
const oi_song_t *oi_cue_chunk(int id, int chunk);

int oi_song_slot(int id);
// How many web song ids there are (0 to this, exclusive).
int oi_web_song_count(void);

// Each function writes one command into `buf` (at least OI_MAX_COMMAND bytes)
// and returns its length. A return of 0 means the arguments were out of range
// and nothing should be sent.

size_t oi_start(uint8_t *buf);  // [128]
size_t oi_safe(uint8_t *buf);   // [131]

// [145][right high][right low][left high][left low]: the RIGHT wheel comes
// first. Speeds in mm/s, clamped to -500..500, signed 16-bit, high byte first.
size_t oi_drive_direct(uint8_t *buf, int left_mm_s, int right_mm_s);

// [140][number][count][note][duration]...  number 0..4, 1 to 16 notes.
size_t oi_song(uint8_t *buf, int number, const oi_note_t *notes, size_t count);

// [141][number]  number 0..4. Only works in Safe mode.
size_t oi_play(uint8_t *buf, int number);

// [148][count][packet id]...  starts a sensor frame every 15 ms.
size_t oi_stream(uint8_t *buf, const uint8_t *packet_ids, size_t count);

// [150][0]  stops the stream.
size_t oi_pause_stream(uint8_t *buf);
