// The board's own button and LED, used for the Wi-Fi latency test.
//
//   BOOT button = GPIO 0. Only special while the chip powers up (held = download
//                 mode); after that it's a normal input. EN/RST can't be read:
//                 it's wired to the chip's reset line.
//   LED         = GPIO 2.
#pragma once

#include <stdbool.h>
#include <stdint.h>

// Called on the board_io task each time BOOT is pressed. `pressed_at_us` is
// esp_timer_get_time() taken in the interrupt, so it's the real press time.
typedef void (*board_button_cb_t)(int64_t pressed_at_us);

void board_io_start(board_button_cb_t on_press);
void board_led_set(bool on);
