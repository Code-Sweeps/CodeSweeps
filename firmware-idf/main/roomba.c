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

#define BEEP_SONG 0

// The spec asks for a short pause after a mode change before the next command.
#define MODE_CHANGE_DELAY_MS 20

static uart_port_t s_port;
static SemaphoreHandle_t s_uart_lock;

static void lock(void)   { xSemaphoreTake(s_uart_lock, portMAX_DELAY); }
static void unlock(void) { xSemaphoreGive(s_uart_lock); }

// Caller must hold the lock.
static void send(const uint8_t *bytes, size_t len) {
    uart_write_bytes(s_port, bytes, len);
    uart_wait_tx_done(s_port, pdMS_TO_TICKS(50));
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
    return s_uart_lock ? ESP_OK : ESP_ERR_NO_MEM;
}

void roomba_start_safe(void) {
    lock();
    const uint8_t start = OP_START;
    send(&start, 1);
    vTaskDelay(pdMS_TO_TICKS(MODE_CHANGE_DELAY_MS));
    send_safe_locked();

    // One-note song in slot 0 for roomba_beep(): note 72 (C5), 16/64 s long.
    const uint8_t song[] = {OP_SONG, BEEP_SONG, 1, 72, 16};
    send(song, sizeof(song));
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
    if (id > 4) return;  // the OI has song slots 0..4
    const uint8_t cmd[] = {OP_PLAY, id};
    lock();
    send(cmd, sizeof(cmd));
    unlock();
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
