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
// beep, victory, oh no. Ids 4 to 7 load short beeps into slot 4 (the smartboard
// beeps the same notes). Slot 4 is shared with the long song further down.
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

// Cues for web ids 4 to 7. Same notes as web/src/robot/songs.ts, split into
// chunks of at most 16 notes. Loaded into slot 4 one chunk at a time.
// shortcut: a Song command is ignored while a song is still playing, so the
// firmware waits for each chunk to finish before sending the next.
static const uint8_t CUE_BABY_SHARK_0[] = {62, 8, 64, 8, 67, 15, 0, 2, 67, 14, 0, 2, 67, 14, 0, 2, 67, 15, 0, 2, 67, 14, 0, 2, 67, 14, 0, 2, 67, 17};
static const uint8_t CUE_BABY_SHARK_1[] = {62, 8, 64, 8, 67, 15, 0, 2, 67, 14, 0, 2, 67, 14, 0, 2, 67, 15, 0, 2, 67, 14, 0, 2, 67, 14, 0, 2, 67, 17};
static const uint8_t CUE_BABY_SHARK_2[] = {62, 8, 64, 8, 67, 15, 0, 2, 67, 14, 0, 2, 67, 14, 0, 2, 67, 15, 0, 2, 67, 14, 0, 2, 67, 14, 0, 2, 67, 17};
static const uint8_t CUE_BABY_SHARK_3[] = {67, 14, 0, 2, 67, 14, 0, 3, 66, 32, 0, 32, 0, 32, 0, 2};

static const uint8_t CUE_CLOWN_HORN_0[] = {73, 7, 0, 2, 76, 5, 0, 3, 73, 6, 0, 2, 76, 5, 0, 2, 72, 6, 0, 3, 76, 8, 0, 27};
static const uint8_t CUE_CLOWN_HORN_1[] = {73, 7, 0, 2, 76, 5, 0, 3, 73, 6, 0, 2, 76, 5, 0, 2, 72, 6, 0, 3, 76, 8};

static const uint8_t CUE_BARBIE_0[] = {80, 12, 76, 12, 80, 12, 85, 12, 81, 24, 0, 16, 78, 12, 75, 12, 78, 12, 83, 12, 80, 24, 78, 12, 76, 16};
static const uint8_t CUE_BARBIE_1[] = {76, 12, 73, 12, 78, 24, 73, 24, 0, 24, 78, 12, 76, 12, 80, 24, 78, 24};
static const uint8_t CUE_BARBIE_2[] = {80, 12, 76, 12, 80, 12, 85, 12, 81, 24, 81, 16, 78, 12, 75, 12, 78, 12, 83, 12, 80, 24, 78, 12, 76, 16};

static const uint8_t CUE_CELEBRATE_0[] = {70, 8, 72, 6, 70, 5, 0, 2, 75, 8, 0, 2, 75, 32, 0, 16, 70, 8, 72, 6, 70, 5, 0, 2, 75, 8, 0, 2, 75, 32};
static const uint8_t CUE_CELEBRATE_1[] = {70, 8, 72, 6, 70, 5, 0, 2, 75, 8, 0, 2, 75, 32};
static const uint8_t CUE_CELEBRATE_2[] = {75, 24, 0, 8, 72, 32, 70, 8, 72, 6, 70, 5, 0, 2, 75, 8, 0, 2, 68, 32};


typedef struct {
    const uint8_t *notes;
    uint8_t len;  // bytes: two per note
} cue_chunk_t;

typedef struct {
    const cue_chunk_t *chunks;
    uint8_t nchunks;
} cue_t;

static const cue_chunk_t CUE_BABY_SHARK[] = {
    {CUE_BABY_SHARK_0, sizeof(CUE_BABY_SHARK_0)},
    {CUE_BABY_SHARK_1, sizeof(CUE_BABY_SHARK_1)},
    {CUE_BABY_SHARK_2, sizeof(CUE_BABY_SHARK_2)},
    {CUE_BABY_SHARK_3, sizeof(CUE_BABY_SHARK_3)},
};
static const cue_chunk_t CUE_CLOWN_HORN[] = {
    {CUE_CLOWN_HORN_0, sizeof(CUE_CLOWN_HORN_0)},
    {CUE_CLOWN_HORN_1, sizeof(CUE_CLOWN_HORN_1)},
};
static const cue_chunk_t CUE_BARBIE[] = {
    {CUE_BARBIE_0, sizeof(CUE_BARBIE_0)},
    {CUE_BARBIE_1, sizeof(CUE_BARBIE_1)},
    {CUE_BARBIE_2, sizeof(CUE_BARBIE_2)},
};
static const cue_chunk_t CUE_CELEBRATE[] = {
    {CUE_CELEBRATE_0, sizeof(CUE_CELEBRATE_0)},
    {CUE_CELEBRATE_1, sizeof(CUE_CELEBRATE_1)},
    {CUE_CELEBRATE_2, sizeof(CUE_CELEBRATE_2)},
};

static const cue_t CUES[] = {
    {CUE_BABY_SHARK, 4},
    {CUE_CLOWN_HORN, 2},
    {CUE_BARBIE, 3},
    {CUE_CELEBRATE, 3},
};
#define CUE_COUNT (sizeof(CUES) / sizeof(CUES[0]))

// ---- Long song (slot 4) -----------------------------------------------------
//
// A song holds at most 16 notes (OI spec, Song, opcode 140), so a longer tune
// is sent in parts: store a part in slot 4, play it, wait for it to end, then
// overwrite slot 4 with the next part. Its id on the wire is
// ROOMBA_SONG_LIKE_THAT (8), not 4: the web app uses 4 to 7 for smartboard songs.
//
// The tune is the intro riff of "Like That" (Future, Metro Boomin, Kendrick
// Lamar): E5, C#5, G#4 from a guitar tab of the intro. A test tune, not one of
// the web app's songs.
// [assumed] The tab gives no rhythm. This plays even sixteenth notes at about
// 80 beats a minute (12/64 s each), so each part is one bar, 3 s.
#define LONG_SONG_SLOT 4

static const uint8_t SONG_LIKE_THAT_1[] = {
    76, 12, 73, 12, 68, 12,  76, 12, 73, 12, 68, 12,  76, 12, 73, 12, 68, 12,
    76, 12, 73, 12, 68, 12,  76, 12, 73, 12, 76, 12, 73, 12,
};
static const uint8_t SONG_LIKE_THAT_2[] = {
    76, 12, 73, 12, 68, 12,  76, 12, 73, 12, 68, 12,  76, 12, 73, 12, 68, 12,
    76, 12, 73, 12, 68, 12,  76, 12, 76, 12, 76, 12, 76, 12,
};

static const struct {
    const uint8_t *notes;
    uint8_t len;  // bytes: two per note
} LONG_SONG[] = {
    {SONG_LIKE_THAT_1, sizeof(SONG_LIKE_THAT_1)},
    {SONG_LIKE_THAT_2, sizeof(SONG_LIKE_THAT_2)},
};
#define LONG_SONG_PARTS (sizeof(LONG_SONG) / sizeof(LONG_SONG[0]))

// [suggested] Extra wait after a part before the next one is sent, in case the
// Roomba's clock runs slower than ours. The spec doesn't say what Play does
// while a song is still playing. Not tuned on a robot.
#define LONG_SONG_GAP_MS 30

// The spec asks for a short pause after a mode change before the next command.
#define MODE_CHANGE_DELAY_MS 20

static uart_port_t s_port;
static SemaphoreHandle_t s_uart_lock;
static TaskHandle_t s_long_song_task;
static bool s_long_song_on;  // guarded by the UART lock
static TaskHandle_t s_cue_task;
static volatile int s_cue_id;
static volatile uint32_t s_cue_gen;

static void lock(void)   { xSemaphoreTake(s_uart_lock, portMAX_DELAY); }
static void unlock(void) { xSemaphoreGive(s_uart_lock); }

// Caller must hold the lock.
static void send(const uint8_t *bytes, size_t len) {
    uart_write_bytes(s_port, bytes, len);
    uart_wait_tx_done(s_port, pdMS_TO_TICKS(50));
}

// Store one part of the long song in its slot and play it. Returns how long
// the part lasts, or 0 if the long song was cancelled by another song.
static uint32_t play_long_song_part(size_t part) {
    const uint8_t *notes = LONG_SONG[part].notes;
    const uint8_t len = LONG_SONG[part].len;
    const uint8_t header[] = {OP_SONG, LONG_SONG_SLOT, len / 2};
    const uint8_t play[] = {OP_PLAY, LONG_SONG_SLOT};

    lock();
    const bool on = s_long_song_on;
    if (on) {
        send(header, sizeof(header));
        send(notes, len);
        send(play, sizeof(play));
    }
    unlock();
    if (!on) return 0;

    uint32_t ticks = 0;  // 1/64 s
    for (uint8_t i = 1; i < len; i += 2) ticks += notes[i];
    return ticks * 1000 / 64;
}

// Plays the long song's parts one after another. A notification starts it
// again from the first part.
static void long_song_task(void *arg) {
    size_t part = LONG_SONG_PARTS;        // nothing to play
    TickType_t wait = portMAX_DELAY;
    for (;;) {
        if (ulTaskNotifyTake(pdTRUE, wait)) part = 0;
        wait = portMAX_DELAY;
        if (part >= LONG_SONG_PARTS) continue;

        const uint32_t ms = play_long_song_part(part);
        part = ms ? part + 1 : LONG_SONG_PARTS;
        if (part < LONG_SONG_PARTS) wait = pdMS_TO_TICKS(ms + LONG_SONG_GAP_MS);
    }
}

static void send_safe_locked(void) {
    const uint8_t cmd = OP_SAFE;
    send(&cmd, 1);
    vTaskDelay(pdMS_TO_TICKS(MODE_CHANGE_DELAY_MS));
}

static uint32_t cue_chunk_ms(const cue_chunk_t *chunk) {
    uint32_t ticks = 0;
    for (uint8_t i = 1; i < chunk->len; i += 2) ticks += chunk->notes[i];
    return ticks * 1000 / 64;
}

// Plays cue chunks one after another in slot 4. A new notification starts a
// different cue and drops the rest of the one that was playing.
static void cue_task(void *arg) {
    (void)arg;
    for (;;) {
        ulTaskNotifyTake(pdTRUE, portMAX_DELAY);
        const int id = s_cue_id;
        const uint32_t gen = s_cue_gen;
        if (id < 0 || (unsigned)id >= CUE_COUNT) continue;
        const cue_t *cue = &CUES[id];
        for (uint8_t i = 0; i < cue->nchunks; i++) {
            if (s_cue_gen != gen) break;
            const cue_chunk_t *chunk = &cue->chunks[i];
            const uint8_t header[] = {OP_SONG, LONG_SONG_SLOT, chunk->len / 2};
            const uint8_t play[] = {OP_PLAY, LONG_SONG_SLOT};
            lock();
            if (s_cue_gen != gen) {
                unlock();
                break;
            }
            send(header, sizeof(header));
            send(chunk->notes, chunk->len);
            send(play, sizeof(play));
            unlock();
            vTaskDelay(pdMS_TO_TICKS(cue_chunk_ms(chunk) + LONG_SONG_GAP_MS));
        }
    }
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
    if (xTaskCreate(cue_task, "cue_song", 3072, NULL, 5, &s_cue_task) != pdPASS) {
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

    // Store the web app's songs: [140][slot][note count][note][duration]...
    for (uint8_t i = 0; i < SONG_COUNT; i++) {
        const uint8_t header[] = {OP_SONG, i, SONGS[i].len / 2};
        send(header, sizeof(header));
        send(SONGS[i].notes, SONGS[i].len);
    }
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
    const bool is_long = id == ROOMBA_SONG_LIKE_THAT;
    const bool is_cue = id >= SONG_COUNT && id < SONG_COUNT + CUE_COUNT;
    if (id >= SONG_COUNT && !is_long && !is_cue) return;

    // A new request drops any cue that is still playing, and any song other
    // than the long tune cancels the rest of that tune.
    s_cue_gen++;
    lock();
    s_long_song_on = is_long;
    if (!is_cue && !is_long) {
        const uint8_t cmd[] = {OP_PLAY, id};
        send(cmd, sizeof(cmd));
    }
    unlock();
    if (is_cue) {
        s_cue_id = (int)(id - SONG_COUNT);
        xTaskNotifyGive(s_cue_task);
    } else if (is_long) {
        xTaskNotifyGive(s_long_song_task);
    }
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
