// Small driver for the iRobot Roomba 600 Open Interface (OI) over UART.
// Reference: iRobot Roomba 600 Open Interface Spec.
// All functions are thread-safe. Commands hold the UART while they send. One
// task reads the Roomba's sensor stream and keeps the newest values.
#pragma once

#include <stdbool.h>
#include <stdint.h>
#include "driver/uart.h"
#include "esp_err.h"
#include "oi.h"

#define ROOMBA_MAX_SPEED      500     // mm/s, OI limit
#define ROOMBA_SONG_COUNT     OI_SONG_COUNT  // stored at boot: 0..3 happy, beep beep, victory, oh no
#define ROOMBA_WHEEL_BASE_MM  235.0f  // distance between the drive wheels

// OI modes, as reported by sensor packet 35.
typedef enum {
    ROOMBA_MODE_OFF     = 0,
    ROOMBA_MODE_PASSIVE = 1,
    ROOMBA_MODE_SAFE    = 2,
    ROOMBA_MODE_FULL    = 3,
    ROOMBA_MODE_UNKNOWN = 0xFF,
} roomba_mode_t;

typedef struct {
    roomba_mode_t mode;
    bool bump_left;
    bool bump_right;
    bool wheel_drop_left;
    bool wheel_drop_right;
    uint16_t enc_left;   // raw 16-bit encoder counts as 0..65535; they wrap around
    uint16_t enc_right;
} roomba_status_t;

// Open the UART at 115200 8N1, the Roomba 600 default, and start the task
// that reads the sensor stream.
esp_err_t roomba_init(uart_port_t port, int tx_pin, int rx_pin);

// Send Start (128) then Safe (131), store the web app's four songs, and start
// the sensor stream (148) for bumps and wheel drops, OI mode and both
// encoders. Safe mode keeps cliff and wheel-drop protection on. Call once the
// Roomba is awake.
void roomba_start_safe(void);

// Re-enter Safe mode. After a cliff or wheel drop the Roomba falls back to
// Passive and ignores drive commands until told to go back to Safe.
void roomba_safe(void);

// Drive each wheel at its own speed in mm/s (-500..500). Positive is forward.
void roomba_drive_direct(int left_mm_s, int right_mm_s);
void roomba_stop(void);

// Play a web song id. 0 to 3 are stored by roomba_start_safe(). 4 to 8 (baby
// shark, clown horn, barbie, celebrate, tung tung tung sahur) are loaded into
// the free slot one chunk at a time by a background task, waiting for each
// chunk to finish before the next. A new play request cancels a cue that is
// still going.
// Returns false for any other number. The Roomba only plays in Safe mode, so
// after a cliff or wheel drop it stays quiet until the next move.
bool roomba_play(int song);

// Two short beeps (song 1). Checks the TX wire without moving the robot.
void roomba_beep(void);

// The newest bumpers, wheel drops, OI mode and encoder counts from the sensor
// stream. Never talks to the Roomba itself. Returns false if no frame has
// arrived lately (asleep, not started, or the RX wire is missing); waits up
// to timeout_ms for one, and 0 means don't wait.
bool roomba_read_status(roomba_status_t *out, uint32_t timeout_ms);

// How many times the stream reader threw out what looked like a frame: a bad
// checksum, or a 19 in the data taken for a header while getting in step. A
// few after each start are normal. A number that keeps climbing points at
// noise on the RX wire.
uint32_t roomba_bad_frames(void);

// How long to spin in place at `speed` mm/s to turn `degrees`. Time-based,
// so expect a few degrees of error.
uint32_t roomba_spin_time_ms(float degrees, int speed);
