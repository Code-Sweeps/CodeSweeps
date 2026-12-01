#include "roomba.h"

#include <math.h>
#include "freertos/FreeRTOS.h"
#include "freertos/semphr.h"
#include "freertos/task.h"

// Opcodes from the Roomba 600 OI spec.
#define OP_START         128
#define OP_SAFE          131
#define OP_SONG          140
#define OP_PLAY          141
#define OP_DRIVE_DIRECT  145
#define OP_QUERY_LIST    149

// Sensor packet IDs.
#define PKT_BUMPS_WHEELDROPS  7   // 1 byte
#define PKT_OI_MODE           35  // 1 byte
#define PKT_ENC_LEFT          43  // 2 bytes, unsigned, big-endian
#define PKT_ENC_RIGHT         44  // 2 bytes, unsigned, big-endian

// ---- Songs ------------------------------------------------------------------
//
// The web app's play-song block sends {"cmd":"sound","id":N}. Slots 0 to 3 hold
// its songs, in the order of SONGS in web/src/blocks/blocks.ts: happy, beep
// beep, victory, oh no. Ids 4 to 9 are the long songs further down, which borrow
// slot 3 while they play.
//
// [suggested] The tunes are made up; only their names and order come from the
// web app. Each song is [note][duration] pairs. Notes are MIDI numbers (72 = C5), and a
// note outside 31..127 (0 here) is a rest. Durations are in 1/64 s.

static const uint8_t SONG_HAPPY[]     = {72, 8, 76, 8, 79, 8, 84, 8, 79, 8, 84, 16};
static const uint8_t SONG_BEEP_BEEP[] = {84, 10, 0, 6, 84, 10};
static const uint8_t SONG_VICTORY[]   = {67, 8, 72, 8, 76, 8, 79, 16, 76, 8, 79, 32};
static const uint8_t SONG_OH_NO[]     = {67, 16, 66, 16, 65, 16, 64, 40};

static const struct {
    const uint8_t *notes;
    uint8_t len;  // bytes: two per note
} SONGS[] = {
    {SONG_HAPPY, sizeof(SONG_HAPPY)},
    {SONG_BEEP_BEEP, sizeof(SONG_BEEP_BEEP)},
    {SONG_VICTORY, sizeof(SONG_VICTORY)},
    {SONG_OH_NO, sizeof(SONG_OH_NO)},
};
#define SONG_COUNT (sizeof(SONGS) / sizeof(SONGS[0]))

#define BEEP_SONG 1  // "beep beep"

// ---- Long songs --------------------------------------------------------------
//
// A song holds at most 16 notes (OI spec, Song, opcode 140), and a rest counts
// as a note. A longer tune is sent in parts: store a part in a slot, play it,
// wait for it to end, then overwrite the slot with the next part.
//
// The parts borrow slot 3 ("oh no"), which is put back the next time song 3 is
// asked for. The spec lists song numbers 0 to 4 but also says "up to four
// songs", and on our Roomba a song stored in slot 4 played nothing.
//
// Ids 4 to 8 are the web app's extra songs, same notes as web/src/robot/songs.ts.
// Id 9 is a test tune that the web app doesn't list.
// A short rest splits two notes of the same pitch so they don't run together.
#define LONG_SONG_SLOT 3

// 4, baby shark. One verse in G: D4 E4, G4, six G4 doos, three times, then
// G4 G4 F#4. Same notes as web/src/robot/songs.ts.
// From the official Pinkfong recording (117.45 BPM, quantized to 117.25).
static const uint8_t BABY_SHARK_LINE[] = {
    62, 8, 64, 8, 67, 15, 0, 2, 67, 14, 0, 2, 67, 14, 0, 2, 67, 15, 0, 2,
    67, 14, 0, 2, 67, 14, 0, 2, 67, 17,
};
static const uint8_t BABY_SHARK_END[] = {67, 14, 0, 2, 67, 14, 0, 3, 66, 32, 0, 32, 0, 32, 0, 2};

// 5, clown horn. Two C#5-E5 honk phrases with a C5 in each, from the
// SyentifikFilms / clip recording. Short rests so the wahs re-trigger.
static const uint8_t CLOWN_HORN_0[] = {73, 7, 0, 2, 76, 5, 0, 3, 73, 6, 0, 2, 76, 5, 0, 2, 72, 6, 0, 3, 76, 8, 0, 27};
static const uint8_t CLOWN_HORN_1[] = {73, 7, 0, 2, 76, 5, 0, 3, 73, 6, 0, 2, 76, 5, 0, 2, 72, 6, 0, 3, 76, 8};

// 6, barbie. The "I'm a Barbie girl" hook, then "Life in plastic, it's
// fantastic," then "You can brush my hair..." Same notes as songs.ts.
static const uint8_t BARBIE_0[] = {80, 12, 76, 12, 80, 12, 85, 12, 81, 24, 0, 16, 78, 12, 75, 12, 78, 12, 83, 12, 80, 24, 78, 12, 76, 16};
static const uint8_t BARBIE_1[] = {76, 12, 73, 12, 78, 24, 73, 24, 0, 24, 78, 12, 76, 12, 80, 24, 78, 24};
static const uint8_t BARBIE_2[] = {80, 12, 76, 12, 80, 12, 85, 12, 81, 24, 81, 16, 78, 12, 75, 12, 78, 12, 83, 12, 80, 24, 78, 12, 76, 16};

// 7, celebrate. "Celebrate good times, come on" hook in Ab from the official
// Kool and the Gang recording, three times, then an Eb-C belt and an Ab cadence.
static const uint8_t CELEBRATE_0[] = {70, 8, 72, 6, 70, 5, 0, 2, 75, 8, 0, 2, 75, 32, 0, 16, 70, 8, 72, 6, 70, 5, 0, 2, 75, 8, 0, 2, 75, 32};
static const uint8_t CELEBRATE_1[] = {70, 8, 72, 6, 70, 5, 0, 2, 75, 8, 0, 2, 75, 32};
static const uint8_t CELEBRATE_2[] = {75, 24, 0, 8, 72, 32, 70, 8, 72, 6, 70, 5, 0, 2, 75, 8, 0, 2, 68, 32};

// 8, tung tung tung sahur. Nine "tung"s and "sa-hur", 3.0 s, from the
// FX Studio Sounds YouTube Short (vwO4v_bB0RE), first 3 seconds. Same notes
// as web/src/robot/songs.ts.
static const uint8_t TUNG_TUNG_SAHUR_0[] = {0, 12, 61, 12, 0, 6, 61, 12, 0, 5, 60, 12, 0, 6, 60, 12, 0, 4, 60, 12, 0, 7, 60, 12, 0, 5, 59, 12, 0, 5};
static const uint8_t TUNG_TUNG_SAHUR_1[] = {59, 12, 0, 5, 59, 8, 0, 3, 58, 15, 0, 3, 61, 12};

// 9, like that. The intro riff of "Like That" (Future, Metro Boomin, Kendrick
// Lamar), played twice: E5, C#5, G#4 from a guitar tab of the intro.
// [assumed] The tab gives no rhythm. This plays even sixteenth notes at about
// 80 beats a minute (12/64 s each), so each part is one bar, 3 s.
static const uint8_t LIKE_THAT_1[] = {
    76, 12, 73, 12, 68, 12,  76, 12, 73, 12, 68, 12,  76, 12, 73, 12, 68, 12,
    76, 12, 73, 12, 68, 12,  76, 12, 73, 12, 76, 12, 73, 12,
};
static const uint8_t LIKE_THAT_2[] = {
    76, 12, 73, 12, 68, 12,  76, 12, 73, 12, 68, 12,  76, 12, 73, 12, 68, 12,
    76, 12, 73, 12, 68, 12,  76, 12, 76, 12, 76, 12, 76, 12,
};

typedef struct {
    const uint8_t *notes;
    uint8_t len;  // bytes: two per note
} song_part_t;
#define PART(notes) {notes, sizeof(notes)}

static const song_part_t BABY_SHARK_PARTS[] = {
    PART(BABY_SHARK_LINE), PART(BABY_SHARK_LINE), PART(BABY_SHARK_LINE), PART(BABY_SHARK_END),
};
static const song_part_t CLOWN_HORN_PARTS[] = {PART(CLOWN_HORN_0), PART(CLOWN_HORN_1)};
static const song_part_t BARBIE_PARTS[]     = {PART(BARBIE_0), PART(BARBIE_1), PART(BARBIE_2)};
static const song_part_t CELEBRATE_PARTS[]  = {PART(CELEBRATE_0), PART(CELEBRATE_1), PART(CELEBRATE_2)};
static const song_part_t TUNG_TUNG_SAHUR_PARTS[] = {PART(TUNG_TUNG_SAHUR_0), PART(TUNG_TUNG_SAHUR_1)};
static const song_part_t LIKE_THAT_PARTS[]  = {
    PART(LIKE_THAT_1), PART(LIKE_THAT_2), PART(LIKE_THAT_1), PART(LIKE_THAT_2),
};

typedef struct {
    uint8_t id;  // as sent in {"cmd":"sound","id":N}
    const song_part_t *parts;
    uint8_t count;
} long_song_t;
#define LONG_SONG(id, parts) {id, parts, sizeof(parts) / sizeof(parts[0])}

static const long_song_t LONG_SONGS[] = {
    LONG_SONG(4, BABY_SHARK_PARTS),
    LONG_SONG(5, CLOWN_HORN_PARTS),
    LONG_SONG(6, BARBIE_PARTS),
    LONG_SONG(7, CELEBRATE_PARTS),
    LONG_SONG(8, TUNG_TUNG_SAHUR_PARTS),
    LONG_SONG(ROOMBA_SONG_LIKE_THAT, LIKE_THAT_PARTS),
};
#define LONG_SONG_COUNT (sizeof(LONG_SONGS) / sizeof(LONG_SONGS[0]))

// Every part must fit one OI song.
#define FITS(notes) _Static_assert(sizeof(notes) <= 32, #notes " has more than 16 notes")
FITS(BABY_SHARK_LINE); FITS(BABY_SHARK_END); FITS(CLOWN_HORN_0); FITS(CLOWN_HORN_1);
FITS(BARBIE_0); FITS(BARBIE_1); FITS(BARBIE_2);
FITS(CELEBRATE_0); FITS(CELEBRATE_1); FITS(CELEBRATE_2);
FITS(TUNG_TUNG_SAHUR_0); FITS(TUNG_TUNG_SAHUR_1); FITS(LIKE_THAT_1); FITS(LIKE_THAT_2);

// [suggested] Extra wait after a part before the next one is sent, in case the
// Roomba's clock runs slower than ours. The spec doesn't say what Play does
// while a song is still playing. Not tuned on a robot.
#define LONG_SONG_GAP_MS 30

// [suggested] Pause between storing a song and playing it straight away, to
// give the Roomba time to take the notes in. Not tuned on a robot.
#define SONG_STORE_DELAY_MS 20

// The spec asks for a short pause after a mode change before the next command.
#define MODE_CHANGE_DELAY_MS 20

static uart_port_t s_port;
static SemaphoreHandle_t s_uart_lock;
static TaskHandle_t s_long_song_task;
// Guarded by the UART lock.
static const long_song_t *s_long_song;  // the long song being played, or NULL
static uint32_t s_song_run;             // goes up with every song asked for
static bool s_slot_borrowed;            // LONG_SONG_SLOT holds part of a long song

static void lock(void)   { xSemaphoreTake(s_uart_lock, portMAX_DELAY); }
static void unlock(void) { xSemaphoreGive(s_uart_lock); }

// Caller must hold the lock.
static void send(const uint8_t *bytes, size_t len) {
    uart_write_bytes(s_port, bytes, len);
    uart_wait_tx_done(s_port, pdMS_TO_TICKS(50));
}

// Store a song: [140][slot][note count][note][duration]... Caller must hold the lock.
static void store_song_locked(uint8_t slot, const uint8_t *notes, uint8_t len) {
    const uint8_t header[] = {OP_SONG, slot, len / 2};
    send(header, sizeof(header));
    send(notes, len);
}

// Store one part of the long song in its slot and play it. `run` remembers
// which request the first part belonged to, so a later part is dropped if
// another song was asked for in between. Returns how long the part lasts, or 0
// if nothing was played.
static uint32_t play_long_song_part(size_t part, uint32_t *run) {
    const uint8_t play[] = {OP_PLAY, LONG_SONG_SLOT};
    uint32_t ticks = 0;  // 1/64 s

    lock();
    if (part == 0) *run = s_song_run;
    const long_song_t *song = s_long_song;
    if (song && *run == s_song_run && part < song->count) {
        const uint8_t *notes = song->parts[part].notes;
        const uint8_t len = song->parts[part].len;
        store_song_locked(LONG_SONG_SLOT, notes, len);
        s_slot_borrowed = true;
        vTaskDelay(pdMS_TO_TICKS(SONG_STORE_DELAY_MS));
        send(play, sizeof(play));
        for (uint8_t i = 1; i < len; i += 2) ticks += notes[i];
    }
    unlock();
    return ticks * 1000 / 64;
}

// Plays a long song's parts one after another. A notification starts the song
// that was asked for from its first part.
static void long_song_task(void *arg) {
    const size_t idle = SIZE_MAX;
    size_t part = idle;
    uint32_t run = 0;
    TickType_t wait = portMAX_DELAY;
    for (;;) {
        if (ulTaskNotifyTake(pdTRUE, wait)) part = 0;
        wait = portMAX_DELAY;
        if (part == idle) continue;

        const uint32_t ms = play_long_song_part(part, &run);
        if (ms) {
            part++;
            wait = pdMS_TO_TICKS(ms + LONG_SONG_GAP_MS);
        } else {
            part = idle;  // past the last part, or another song took over
        }
    }
}

static void send_safe_locked(void) {
    const uint8_t cmd = OP_SAFE;
    send(&cmd, 1);
    vTaskDelay(pdMS_TO_TICKS(MODE_CHANGE_DELAY_MS));
}

esp_err_t roomba_init(uart_port_t port, int tx_pin, int rx_pin) {
    const uart_config_t cfg = {
        .baud_rate = 115200,
        .data_bits = UART_DATA_8_BITS,
        .parity = UART_PARITY_DISABLE,
        .stop_bits = UART_STOP_BITS_1,
        .flow_ctrl = UART_HW_FLOWCTRL_DISABLE,
        .source_clk = UART_SCLK_DEFAULT,
    };
    esp_err_t err = uart_param_config(port, &cfg);
    if (err != ESP_OK) return err;
    err = uart_set_pin(port, tx_pin, rx_pin, UART_PIN_NO_CHANGE, UART_PIN_NO_CHANGE);
    if (err != ESP_OK) return err;
    err = uart_driver_install(port, 256, 0, 0, NULL, 0);
    if (err != ESP_OK) return err;

    s_port = port;
    s_uart_lock = xSemaphoreCreateMutex();
    if (!s_uart_lock) return ESP_ERR_NO_MEM;
    if (xTaskCreate(long_song_task, "long_song", 3072, NULL, 5, &s_long_song_task) != pdPASS) {
        return ESP_ERR_NO_MEM;
    }
    return ESP_OK;
}

void roomba_start_safe(void) {
    lock();
    const uint8_t start = OP_START;
    send(&start, 1);
    vTaskDelay(pdMS_TO_TICKS(MODE_CHANGE_DELAY_MS));
    send_safe_locked();

    // Store the web app's songs.
    for (uint8_t i = 0; i < SONG_COUNT; i++) {
        store_song_locked(i, SONGS[i].notes, SONGS[i].len);
    }
    s_long_song = NULL;
    s_song_run++;
    s_slot_borrowed = false;
    unlock();
}

void roomba_safe(void) {
    lock();
    send_safe_locked();
    unlock();
}

static int clamp_speed(int v) {
    if (v > ROOMBA_MAX_SPEED) return ROOMBA_MAX_SPEED;
    if (v < -ROOMBA_MAX_SPEED) return -ROOMBA_MAX_SPEED;
    return v;
}

void roomba_drive_direct(int left_mm_s, int right_mm_s) {
    const uint16_t left  = (uint16_t)(int16_t)clamp_speed(left_mm_s);
    const uint16_t right = (uint16_t)(int16_t)clamp_speed(right_mm_s);

    // Drive Direct: [145][right hi][right lo][left hi][left lo], signed 16-bit
    // big-endian. Note the RIGHT wheel comes first.
    const uint8_t cmd[] = {
        OP_DRIVE_DIRECT,
        (uint8_t)(right >> 8), (uint8_t)(right & 0xFF),
        (uint8_t)(left >> 8),  (uint8_t)(left & 0xFF),
    };
    lock();
    send(cmd, sizeof(cmd));
    unlock();
}

void roomba_stop(void) {
    roomba_drive_direct(0, 0);
}

void roomba_play_song(uint8_t id) {
    const long_song_t *song = NULL;
    for (size_t i = 0; i < LONG_SONG_COUNT; i++) {
        if (LONG_SONGS[i].id == id) song = &LONG_SONGS[i];
    }
    if (id >= SONG_COUNT && !song) return;  // no such song

    const uint8_t cmd[] = {OP_PLAY, id};
    lock();
    s_long_song = song;  // a new song cancels the rest of a long one
    s_song_run++;
    if (!song) {
        if (id == LONG_SONG_SLOT && s_slot_borrowed) {  // put this slot's own song back
            store_song_locked(id, SONGS[id].notes, SONGS[id].len);
            s_slot_borrowed = false;
            vTaskDelay(pdMS_TO_TICKS(SONG_STORE_DELAY_MS));
        }
        send(cmd, sizeof(cmd));
    }
    unlock();
    if (song) xTaskNotifyGive(s_long_song_task);  // the task sends the parts
}

void roomba_beep(void) {
    roomba_play_song(BEEP_SONG);
}

bool roomba_read_status(roomba_status_t *out, uint32_t timeout_ms) {
    const uint8_t cmd[] = {OP_QUERY_LIST, 4, PKT_BUMPS_WHEELDROPS, PKT_OI_MODE,
                           PKT_ENC_LEFT, PKT_ENC_RIGHT};
    uint8_t reply[6];  // 1 + 1 + 2 + 2 bytes, in the order asked for

    lock();
    uart_flush_input(s_port);  // drop any stale bytes
    send(cmd, sizeof(cmd));
    const int n = uart_read_bytes(s_port, reply, sizeof(reply), pdMS_TO_TICKS(timeout_ms));
    unlock();

    if (n != (int)sizeof(reply)) return false;

    out->bump_right       = reply[0] & 0x01;
    out->bump_left        = reply[0] & 0x02;
    out->wheel_drop_right = reply[0] & 0x04;
    out->wheel_drop_left  = reply[0] & 0x08;
    out->mode = reply[1] <= ROOMBA_MODE_FULL ? (roomba_mode_t)reply[1] : ROOMBA_MODE_UNKNOWN;
    out->enc_left  = (uint16_t)((reply[2] << 8) | reply[3]);
    out->enc_right = (uint16_t)((reply[4] << 8) | reply[5]);
    return true;
}

uint32_t roomba_spin_time_ms(float degrees, int speed) {
    if (speed <= 0) return 0;
    // Spinning in place, each wheel travels an arc of radius WHEEL_BASE/2.
    const float arc_mm = fabsf(degrees) * ((float)M_PI / 180.0f) * (ROOMBA_WHEEL_BASE_MM / 2.0f);
    return (uint32_t)(arc_mm / (float)speed * 1000.0f);
}
