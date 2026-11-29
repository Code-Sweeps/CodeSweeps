// Host tests for main/oi.c. Run from the repo root:  make -C firmware/test
//
// The expected bytes come from the Roomba 600 Open Interface Spec and from
// issue #20, not from the code under test.
#include <stdbool.h>
#include <stdio.h>
#include <string.h>
#include "oi.h"

static int failures;
static int checks;

static void check(bool ok, const char *what) {
    checks++;
    if (!ok) {
        failures++;
        printf("FAIL %s\n", what);
    }
}

// `buf` is filled with 0xEE first, so a command that writes too few bytes
// (or one too many) is caught.
static uint8_t buf[OI_MAX_COMMAND + 1];

static void fresh(void) { memset(buf, 0xEE, sizeof(buf)); }

static void expect_bytes(size_t got_len, const uint8_t *want, size_t want_len, const char *what) {
    checks++;
    if (got_len != want_len || memcmp(buf, want, want_len) != 0 || buf[want_len] != 0xEE) {
        failures++;
        printf("FAIL %s\n  want", what);
        for (size_t i = 0; i < want_len; i++) printf(" %u", want[i]);
        printf("\n  got ");
        for (size_t i = 0; i < got_len && i < sizeof(buf); i++) printf(" %u", buf[i]);
        printf(" (length %zu)\n", got_len);
    }
}

#define EXPECT(call, what, ...)                                       \
    do {                                                              \
        static const uint8_t want[] = {__VA_ARGS__};                  \
        fresh();                                                      \
        const size_t n = (call);                                      \
        expect_bytes(n, want, sizeof(want), what);                    \
    } while (0)

int main(void) {
    EXPECT(oi_start(buf), "Start", 128);
    EXPECT(oi_safe(buf), "Safe", 131);

    // Drive Direct: right wheel first, each speed signed 16-bit, high byte first.
    EXPECT(oi_drive_direct(buf, 150, -150), "drive left 150, right -150 (issue #20)", 145, 0xFF, 0x6A, 0x00, 0x96);
    EXPECT(oi_drive_direct(buf, 0, 0), "stop", 145, 0, 0, 0, 0);
    EXPECT(oi_drive_direct(buf, 500, -500), "the limits", 145, 0xFE, 0x0C, 0x01, 0xF4);
    EXPECT(oi_drive_direct(buf, 900, 0), "left 900 clamps to 500", 145, 0, 0, 0x01, 0xF4);
    EXPECT(oi_drive_direct(buf, 0, -900), "right -900 clamps to -500", 145, 0xFE, 0x0C, 0, 0);
    EXPECT(oi_drive_direct(buf, -1, 1), "left -1, right 1", 145, 0x00, 0x01, 0xFF, 0xFF);

    // Song and Play.
    {
        static const oi_note_t three[] = {{72, 8}, {OI_REST, 4}, {84, 32}};
        EXPECT(oi_song(buf, 2, three, 3), "a 3-note song in slot 2", 140, 2, 3, 72, 8, 0, 4, 84, 32);

        oi_note_t sixteen[16];
        for (int i = 0; i < 16; i++) sixteen[i] = (oi_note_t){(uint8_t)(60 + i), 8};
        fresh();
        const size_t n = oi_song(buf, 4, sixteen, 16);
        check(n == 35 && buf[0] == 140 && buf[1] == 4 && buf[2] == 16 && buf[33] == 75 && buf[34] == 8 && buf[35] == 0xEE,
              "a 16-note song is 35 bytes");

        fresh();
        check(oi_song(buf, 5, three, 3) == 0, "song number 5 is refused");
        check(oi_song(buf, -1, three, 3) == 0, "song number -1 is refused");
        check(oi_song(buf, 0, three, 0) == 0, "an empty song is refused");
        check(oi_song(buf, 0, sixteen, 17) == 0, "a 17-note song is refused");
        check(buf[0] == 0xEE, "a refused song writes nothing");
    }
    EXPECT(oi_play(buf, 0), "Play song 0", 141, 0);
    EXPECT(oi_play(buf, 4), "Play song 4", 141, 4);
    fresh();
    check(oi_play(buf, 5) == 0 && oi_play(buf, -1) == 0 && oi_play(buf, 255) == 0 && buf[0] == 0xEE,
          "Play refuses numbers outside 0..4");

    // Sensor stream.
    {
        static const uint8_t ids[] = {7, 35, 43, 44};
        EXPECT(oi_stream(buf, ids, 4), "Stream packets 7, 35, 43, 44", 148, 4, 7, 35, 43, 44);
        static const uint8_t spec_ids[] = {29, 13};
        EXPECT(oi_stream(buf, spec_ids, 2), "Stream example from the spec", 148, 2, 29, 13);
        fresh();
        static const uint8_t many[OI_MAX_STREAM_IDS + 1] = {7};
        check(oi_stream(buf, ids, 0) == 0 && oi_stream(buf, many, OI_MAX_STREAM_IDS + 1) == 0 && buf[0] == 0xEE,
              "Stream refuses no packets, or too many");
    }
    EXPECT(oi_pause_stream(buf), "Pause Stream", 150, 0);

    // The four songs the web app can ask for (SONGS in web/src/blocks/blocks.ts).
    {
        static const char *const names[OI_SONG_COUNT] = {"happy", "beep beep", "victory", "oh no"};
        for (int i = 0; i < OI_SONG_COUNT; i++) {
            const oi_song_t *song = &OI_SONGS[i];
            bool ok = song->name && strcmp(song->name, names[i]) == 0;
            if (!ok) printf("  song %d should be \"%s\"\n", i, names[i]);
            check(ok, "song order matches the web app");

            ok = song->notes && song->count >= 1 && song->count <= OI_SONG_MAX_NOTES;
            bool sounds = false;
            for (size_t k = 0; ok && k < song->count; k++) {
                const oi_note_t note = song->notes[k];
                const bool playable = note.note >= OI_NOTE_MIN && note.note <= OI_NOTE_MAX;
                ok = (playable || note.note == OI_REST) && note.duration > 0;
                sounds |= playable;
            }
            check(ok && sounds, "song has 1 to 16 notes, each a playable note or a rest");

            fresh();
            const size_t n = ok ? oi_song(buf, i, song->notes, song->count) : 0;
            check(ok && n == 3 + 2 * song->count && buf[0] == 140 && buf[1] == i && buf[2] == song->count,
                  "song can be sent to its slot");
            check(oi_song_slot(i) == i, "a stored song plays from its own slot");
            check(oi_cue_chunk_count(i) == 0, "stored songs are not cues");
        }
    }

    // Ids 4 to 8 are the smartboard songs. They share the one free slot,
    // and a cue longer than 16 notes is sent as successive chunks.
    {
        static const char *const names[] = {"baby shark", "clown horn", "barbie", "celebrate", "tung tung tung sahur"};
        static const int expect_chunks[] = {4, 2, 3, 3, 2};
        check(oi_web_song_count() == 9, "the web app has nine song ids");
        for (int i = 0; i < 5; i++) {
            const int id = 4 + i;
            const int nchunks = oi_cue_chunk_count(id);
            const oi_song_t *first = oi_song_by_id(id);
            const bool named = first && first->name && strcmp(first->name, names[i]) == 0;
            check(named, "extra song name matches the web app");
            check(nchunks == expect_chunks[i], "extra song has the expected chunk count");
            check(nchunks >= 1 && nchunks <= OI_CUE_MAX_CHUNKS, "extra song has 1 to 4 chunks");
            check(oi_song_slot(id) == OI_SONG_SLOTS - 1, "extra songs play from the free slot");
            check(oi_cue_chunk(id, -1) == NULL && oi_cue_chunk(id, nchunks) == NULL,
                  "chunk indices outside the cue are refused");
            for (int c = 0; c < nchunks; c++) {
                const oi_song_t *chunk = oi_cue_chunk(id, c);
                bool ok = chunk && chunk->notes && chunk->count >= 1 && chunk->count <= OI_SONG_MAX_NOTES;
                bool sounds = false;
                for (size_t k = 0; ok && k < chunk->count; k++) {
                    const oi_note_t note = chunk->notes[k];
                    const bool playable = note.note >= OI_NOTE_MIN && note.note <= OI_NOTE_MAX;
                    ok = (playable || note.note == OI_REST) && note.duration > 0 && note.duration <= 32;
                    sounds |= playable;
                }
                check(ok && sounds, "each cue chunk has 1 to 16 notes, durations at most 32");
                fresh();
                const size_t n = ok ? oi_song(buf, oi_song_slot(id), chunk->notes, chunk->count) : 0;
                check(ok && n == 3 + 2 * chunk->count && buf[0] == 140 && buf[1] == OI_SONG_SLOTS - 1,
                      "each cue chunk fits in the free slot");
            }
        }
        check(oi_song_by_id(9) == NULL && oi_song_slot(9) < 0 && oi_cue_chunk_count(9) == 0,
              "song 9 is refused");
    }

    printf("%d checks, %d failed\n", checks, failures);
    return failures ? 1 : 0;
}
