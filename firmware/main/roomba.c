#include "roomba.h"

#include <math.h>
#include "esp_timer.h"
#include "freertos/FreeRTOS.h"
#include "freertos/semphr.h"
#include "freertos/task.h"
#include "stream.h"

// The command bytes themselves are built in oi.c, where they are tested.

#define BEEP_SONG 1  // "beep beep"

// The spec asks for a short pause after a mode change before the next command.
#define MODE_CHANGE_DELAY_MS 20

// Sensor values older than this are not trusted. A frame comes every 15 ms,
// so this allows for a few lost ones.
#define SENSOR_FRESH_MS 100

// Extra wait after a cue chunk, in case the Roomba's clock runs a little slow.
#define CUE_GAP_MS 30
#define CUE_SLOT (OI_SONG_SLOTS - 1)

static uart_port_t s_port;
static SemaphoreHandle_t s_uart_lock;  // guards sending; only reader_task receives
static TaskHandle_t s_cue_task;
static volatile int s_cue_id;
static volatile uint32_t s_cue_gen;

// The newest frame from the sensor stream, written by reader_task.
static portMUX_TYPE s_sensor_mux = portMUX_INITIALIZER_UNLOCKED;
static oi_sensors_t s_sensors;
static int64_t s_sensors_at_us;
static bool s_have_sensors;
static uint32_t s_bad_frames;

static void lock(void)   { xSemaphoreTake(s_uart_lock, portMAX_DELAY); }
static void unlock(void) { xSemaphoreGive(s_uart_lock); }

// Caller must hold the lock.
static void send(const uint8_t *bytes, size_t len) {
    uart_write_bytes(s_port, bytes, len);
    uart_wait_tx_done(s_port, pdMS_TO_TICKS(50));
}

static void send_safe_locked(void) {
    uint8_t cmd[OI_MAX_COMMAND];
    send(cmd, oi_safe(cmd));
    vTaskDelay(pdMS_TO_TICKS(MODE_CHANGE_DELAY_MS));
}

// The only reader of the UART. Follows the sensor stream and keeps the newest
// values. Everything else reads those, so nothing else waits on the Roomba.
static void reader_task(void *arg) {
    oi_stream_t stream;
    oi_stream_init(&stream);
    uint8_t buf[64];

    for (;;) {
        // Wait for a byte, then take whatever else has already arrived.
        int n = uart_read_bytes(s_port, buf, 1, portMAX_DELAY);
        if (n != 1) {
            vTaskDelay(pdMS_TO_TICKS(10));
            continue;
        }
        size_t waiting = 0;
        uart_get_buffered_data_len(s_port, &waiting);
        if (waiting > sizeof(buf) - 1) waiting = sizeof(buf) - 1;
        if (waiting > 0) {
            const int more = uart_read_bytes(s_port, buf + 1, waiting, 0);
            if (more > 0) n += more;
        }

        oi_sensors_t sensors = {0};
        bool decoded = false;
        for (int i = 0; i < n; i++) decoded |= oi_stream_feed(&stream, buf[i], &sensors);

        portENTER_CRITICAL(&s_sensor_mux);
        if (decoded) {
            s_sensors = sensors;
            s_sensors_at_us = esp_timer_get_time();
            s_have_sensors = true;
        }
        s_bad_frames = stream.bad_frames;
        portEXIT_CRITICAL(&s_sensor_mux);
    }
}

static uint32_t cue_chunk_ms(const oi_song_t *chunk) {
    uint32_t ticks = 0;
    for (size_t i = 0; i < chunk->count; i++) ticks += chunk->notes[i].duration;
    return ticks * 1000 / 64;
}

// Plays cue chunks one after another in the free slot. A new notification
// starts a different cue and drops the rest of the one that was playing.
static void cue_task(void *arg) {
    (void)arg;
    for (;;) {
        ulTaskNotifyTake(pdTRUE, portMAX_DELAY);
        const int id = s_cue_id;
        const uint32_t gen = s_cue_gen;
        const int nchunks = oi_cue_chunk_count(id);
        for (int i = 0; i < nchunks; i++) {
            if (s_cue_gen != gen) break;
            const oi_song_t *chunk = oi_cue_chunk(id, i);
            if (!chunk) break;
            uint8_t cmd[OI_MAX_COMMAND];
            lock();
            if (s_cue_gen != gen) {
                unlock();
                break;
            }
            send(cmd, oi_song(cmd, CUE_SLOT, chunk->notes, chunk->count));
            send(cmd, oi_play(cmd, CUE_SLOT));
            unlock();
            vTaskDelay(pdMS_TO_TICKS(cue_chunk_ms(chunk) + CUE_GAP_MS));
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
    if (xTaskCreate(reader_task, "oi_reader", 3072, NULL, 5, NULL) != pdPASS) return ESP_ERR_NO_MEM;
    if (xTaskCreate(cue_task, "cue_song", 3072, NULL, 5, &s_cue_task) != pdPASS) return ESP_ERR_NO_MEM;
    return ESP_OK;
}

void roomba_start_safe(void) {
    uint8_t cmd[OI_MAX_COMMAND];
    lock();
    send(cmd, oi_start(cmd));
    vTaskDelay(pdMS_TO_TICKS(MODE_CHANGE_DELAY_MS));
    send_safe_locked();

    // Store the web app's songs in slots 0 to 3.
    for (int i = 0; i < ROOMBA_SONG_COUNT; i++) {
        send(cmd, oi_song(cmd, i, OI_SONGS[i].notes, OI_SONGS[i].count));
    }

    // Start the sensor stream. Stop the old one first: this also runs when a
    // tab reconnects. [assumed] Issue #21 warns that two streams would
    // otherwise interleave; the spec doesn't say.
    send(cmd, oi_pause_stream(cmd));
    portENTER_CRITICAL(&s_sensor_mux);
    s_have_sensors = false;  // wait for a frame from the new stream
    portEXIT_CRITICAL(&s_sensor_mux);
    static const uint8_t packets[] = {
        OI_PKT_BUMPS_WHEELDROPS, OI_PKT_OI_MODE, OI_PKT_ENC_LEFT, OI_PKT_ENC_RIGHT,
    };
    send(cmd, oi_stream(cmd, packets, sizeof(packets)));
    unlock();
}

void roomba_safe(void) {
    lock();
    send_safe_locked();
    unlock();
}

void roomba_drive_direct(int left_mm_s, int right_mm_s) {
    uint8_t cmd[OI_MAX_COMMAND];
    const size_t len = oi_drive_direct(cmd, left_mm_s, right_mm_s);
    lock();
    send(cmd, len);
    unlock();
}

void roomba_stop(void) {
    roomba_drive_direct(0, 0);
}

bool roomba_play(int song) {
    const int slot = oi_song_slot(song);
    if (slot < 0) return false;
    // A new request drops any cue that is still playing.
    s_cue_gen++;
    if (oi_cue_chunk_count(song) > 0) {
        s_cue_id = song;
        xTaskNotifyGive(s_cue_task);
        return true;
    }
    uint8_t cmd[OI_MAX_COMMAND];
    lock();
    send(cmd, oi_play(cmd, slot));
    unlock();
    return true;
}

void roomba_beep(void) {
    roomba_play(BEEP_SONG);
}

bool roomba_read_status(roomba_status_t *out, uint32_t timeout_ms) {
    const int64_t deadline_us = esp_timer_get_time() + (int64_t)timeout_ms * 1000;
    for (;;) {
        portENTER_CRITICAL(&s_sensor_mux);
        const oi_sensors_t v = s_sensors;
        const int64_t at_us = s_sensors_at_us;
        const bool have = s_have_sensors;
        portEXIT_CRITICAL(&s_sensor_mux);

        const int64_t now_us = esp_timer_get_time();
        if (have && now_us - at_us <= SENSOR_FRESH_MS * 1000) {
            out->mode = v.oi_mode <= ROOMBA_MODE_FULL ? (roomba_mode_t)v.oi_mode : ROOMBA_MODE_UNKNOWN;
            out->bump_left = v.bump_left;
            out->bump_right = v.bump_right;
            out->wheel_drop_left = v.wheel_drop_left;
            out->wheel_drop_right = v.wheel_drop_right;
            out->enc_left = v.enc_left;
            out->enc_right = v.enc_right;
            return true;
        }
        if (now_us >= deadline_us) return false;
        vTaskDelay(pdMS_TO_TICKS(10));
    }
}

uint32_t roomba_bad_frames(void) {
    portENTER_CRITICAL(&s_sensor_mux);
    const uint32_t n = s_bad_frames;
    portEXIT_CRITICAL(&s_sensor_mux);
    return n;
}

uint32_t roomba_spin_time_ms(float degrees, int speed) {
    if (speed <= 0) return 0;
    // Spinning in place, each wheel travels an arc of radius WHEEL_BASE/2.
    const float arc_mm = fabsf(degrees) * ((float)M_PI / 180.0f) * (ROOMBA_WHEEL_BASE_MM / 2.0f);
    return (uint32_t)(arc_mm / (float)speed * 1000.0f);
}
