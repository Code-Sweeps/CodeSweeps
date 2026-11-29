// Small driver for the iRobot Roomba 600 Open Interface (OI) over UART.
// Reference: iRobot Roomba 600 Open Interface Spec.
// All functions are thread-safe: each one holds the UART for its whole exchange.
#pragma once

#include <stdbool.h>
#include <stdint.h>
#include "driver/uart.h"
#include "esp_err.h"

#define ROOMBA_MAX_SPEED      500     // mm/s, OI limit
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
    uint16_t enc_left;   // raw wheel encoder counts, 0..65535, wrap around
    uint16_t enc_right;
} roomba_status_t;

// Open the UART at 115200 8N1, the Roomba 600 default.
esp_err_t roomba_init(uart_port_t port, int tx_pin, int rx_pin);

// Send Start (128) then Safe (131), and store the web app's four songs in
// slots 0 to 3. Safe mode keeps cliff and wheel-drop protection on. Call once
// the Roomba is awake.
void roomba_start_safe(void);

// Re-enter Safe mode. After a cliff or wheel drop the Roomba falls back to
// Passive and ignores drive commands until told to go back to Safe.
void roomba_safe(void);

// Drive each wheel at its own speed in mm/s (-500..500). Positive is forward.
void roomba_drive_direct(int left_mm_s, int right_mm_s);
void roomba_stop(void);

// Short beep (song 1, "beep beep"). Checks the TX wire without moving the robot.
void roomba_beep(void);

// Song ids, as sent in {"cmd":"sound","id":N}:
//   0 to 3  the web app's first songs, stored on the Roomba: happy, beep beep, victory, oh no
//   4 to 8  the web app's longer songs (same notes as the smartboard): baby shark,
//           clown horn, barbie, celebrate, tung tung tung sahur
//   9       a test tune the web app doesn't list, the "Like That" intro riff (12 s)
#define ROOMBA_SONG_LIKE_THAT 9
#define ROOMBA_SONG_MAX       9

// Play a song by id. Ids above ROOMBA_SONG_MAX do nothing. Songs 4 and up are
// longer than one Roomba song, so a background task sends them a part at a
// time (they borrow slot 3); asking for another song cuts them short. Only
// works in Safe mode.
void roomba_play_song(uint8_t id);

// Read bumpers, wheel drops, OI mode and wheel encoders. Returns false if the Roomba did not
// answer within timeout_ms (asleep, or the RX wire is missing).
bool roomba_read_status(roomba_status_t *out, uint32_t timeout_ms);

// How long to spin in place at `speed` mm/s to turn `degrees`. Time-based,
// so expect a few degrees of error.
uint32_t roomba_spin_time_ms(float degrees, int speed);
