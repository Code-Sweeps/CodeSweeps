// ESP32-S3 -> Roomba 650 bring-up firmware (ESP-IDF).
//
// Type commands at the "roomba>" prompt in the serial monitor to drive the
// Roomba. Every move is timed and stops on its own. With the RX wire connected,
// the robot also stops if a bumper is hit or it drops out of Safe mode.
//
// Wiring (ESP32 -> Roomba mini-DIN):
//   GPIO 21 (TX) -> pin 3 (RXD into Roomba)
//   GPIO 42 (RX) <- pin 4 (TXD out of Roomba)  ** 5 V signal: 1k/2k divider, never direct **
//   GND          -> pin 6 (GND)
// RX is optional: without it, driving works but status and bump-stop don't.
// Pins 17/18 from the first version aren't usable on this board.

#include <stdio.h>
#include <stdlib.h>
#include "esp_console.h"
#include "esp_err.h"
#include "esp_timer.h"
#include "freertos/FreeRTOS.h"
#include "freertos/semphr.h"
#include "freertos/task.h"
#include "roomba.h"

#define ROOMBA_UART        UART_NUM_1
#define ROOMBA_TX_PIN      21
#define ROOMBA_RX_PIN      42

#define DEFAULT_SPEED      150     // mm/s, slow enough for a classroom
#define DEFAULT_MOVE_MS    1000
#define DEFAULT_TURN_DEG   90.0f
#define BUMP_POLL_MS       100
#define STATUS_TIMEOUT_MS  50      // the 2-byte reply normally arrives in ~1 ms

static int s_speed = DEFAULT_SPEED;  // only touched by the console task

// Current timed move. Shared between the console task and motion_task.
static SemaphoreHandle_t s_move_lock;
static bool s_moving;
static int64_t s_stop_at_us;

static const char *mode_name(roomba_mode_t m) {
    switch (m) {
        case ROOMBA_MODE_OFF:     return "off";
        case ROOMBA_MODE_PASSIVE: return "passive";
        case ROOMBA_MODE_SAFE:    return "safe";
        case ROOMBA_MODE_FULL:    return "full";
        default:                  return "unknown";
    }
}

static void print_status(void) {
    roomba_status_t st;
    if (!roomba_read_status(&st, STATUS_TIMEOUT_MS)) {
        printf("no reply from Roomba (check it is awake, and the RX wire on GPIO 42)\n");
        return;
    }
    printf("mode=%s bumpL=%d bumpR=%d dropL=%d dropR=%d\n",
           mode_name(st.mode), st.bump_left, st.bump_right,
           st.wheel_drop_left, st.wheel_drop_right);
}

// Start a timed move. The Roomba falls back to Passive mode after a cliff or
// wheel drop and then ignores drive commands, so re-enter Safe first.
static void start_move(int left, int right, uint32_t duration_ms) {
    xSemaphoreTake(s_move_lock, portMAX_DELAY);
    roomba_safe();
    roomba_drive_direct(left, right);
    s_moving = true;
    s_stop_at_us = esp_timer_get_time() + (int64_t)duration_ms * 1000;
    xSemaphoreGive(s_move_lock);
}

// Stop the current move, if any. Returns true if something was moving.
static bool stop_move(void) {
    xSemaphoreTake(s_move_lock, portMAX_DELAY);
    const bool was_moving = s_moving;
    roomba_stop();
    s_moving = false;
    xSemaphoreGive(s_move_lock);
    return was_moving;
}

// Ends timed moves, and stops on a bumper hit or a drop out of Safe mode.
static void motion_task(void *arg) {
    int64_t last_poll_us = 0;
    for (;;) {
        vTaskDelay(pdMS_TO_TICKS(10));

        xSemaphoreTake(s_move_lock, portMAX_DELAY);
        const bool moving = s_moving;
        const bool expired = moving && esp_timer_get_time() >= s_stop_at_us;
        if (expired) {
            roomba_stop();
            s_moving = false;
        }
        xSemaphoreGive(s_move_lock);

        if (expired) {
            printf("stopped (done)\n");
            continue;
        }
        if (!moving) continue;

        const int64_t now = esp_timer_get_time();
        if (now - last_poll_us < BUMP_POLL_MS * 1000) continue;
        last_poll_us = now;

        roomba_status_t st;
        if (!roomba_read_status(&st, STATUS_TIMEOUT_MS)) continue;  // no RX wire: timer only

        const char *reason = NULL;
        if (st.bump_left)                        reason = "left bumper";
        else if (st.bump_right)                  reason = "right bumper";
        else if (st.mode == ROOMBA_MODE_PASSIVE) reason = "Roomba dropped to Passive: cliff or wheel drop";

        if (reason && stop_move()) printf("stopped (%s)\n", reason);
    }
}

// ---- Console commands ------------------------------------------------------

static uint32_t arg_ms(int argc, char **argv) {
    return argc > 1 ? (uint32_t)strtoul(argv[1], NULL, 10) : DEFAULT_MOVE_MS;
}

static float arg_deg(int argc, char **argv) {
    return argc > 1 ? strtof(argv[1], NULL) : DEFAULT_TURN_DEG;
}

static int cmd_init(int argc, char **argv) {
    roomba_start_safe();
    roomba_beep();
    printf("sent Start + Safe\n");
    print_status();
    return 0;
}

static int cmd_forward(int argc, char **argv) {
    const uint32_t ms = arg_ms(argc, argv);
    printf("forward %d mm/s for %lu ms\n", s_speed, (unsigned long)ms);
    start_move(s_speed, s_speed, ms);
    return 0;
}

static int cmd_backward(int argc, char **argv) {
    const uint32_t ms = arg_ms(argc, argv);
    printf("backward %d mm/s for %lu ms\n", s_speed, (unsigned long)ms);
    start_move(-s_speed, -s_speed, ms);
    return 0;
}

static int cmd_left(int argc, char **argv) {
    const float deg = arg_deg(argc, argv);
    const uint32_t ms = roomba_spin_time_ms(deg, s_speed);
    printf("turn left %.0f deg (%lu ms)\n", deg, (unsigned long)ms);
    start_move(-s_speed, s_speed, ms);
    return 0;
}

static int cmd_right(int argc, char **argv) {
    const float deg = arg_deg(argc, argv);
    const uint32_t ms = roomba_spin_time_ms(deg, s_speed);
    printf("turn right %.0f deg (%lu ms)\n", deg, (unsigned long)ms);
    start_move(s_speed, -s_speed, ms);
    return 0;
}

static int cmd_stop(int argc, char **argv) {
    stop_move();
    printf("stopped\n");
    return 0;
}

static int cmd_speed(int argc, char **argv) {
    const long n = argc > 1 ? strtol(argv[1], NULL, 10) : 0;
    if (n < 1 || n > ROOMBA_MAX_SPEED) {
        printf("usage: speed <1-500>   (now %d mm/s)\n", s_speed);
        return 1;
    }
    s_speed = (int)n;
    printf("speed = %d mm/s\n", s_speed);
    return 0;
}

static int cmd_beep(int argc, char **argv) {
    roomba_beep();
    return 0;
}

static int cmd_status(int argc, char **argv) {
    print_status();
    return 0;
}

static void add_command(const char *name, const char *hint, const char *help,
                        esp_console_cmd_func_t func) {
    const esp_console_cmd_t cmd = {
        .command = name,
        .hint = hint,
        .help = help,
        .func = func,
    };
    ESP_ERROR_CHECK(esp_console_cmd_register(&cmd));
}

void app_main(void) {
    s_move_lock = xSemaphoreCreateMutex();
    ESP_ERROR_CHECK(roomba_init(ROOMBA_UART, ROOMBA_TX_PIN, ROOMBA_RX_PIN));
    xTaskCreate(motion_task, "motion", 3072, NULL, 5, NULL);

    // Command prompt over the built-in USB-Serial/JTAG port.
    esp_console_repl_t *repl = NULL;
    esp_console_repl_config_t repl_cfg = ESP_CONSOLE_REPL_CONFIG_DEFAULT();
    repl_cfg.prompt = "roomba>";
    esp_console_dev_usb_serial_jtag_config_t hw_cfg = ESP_CONSOLE_DEV_USB_SERIAL_JTAG_CONFIG_DEFAULT();
    ESP_ERROR_CHECK(esp_console_new_repl_usb_serial_jtag(&hw_cfg, &repl_cfg, &repl));

    esp_console_register_help_command();
    add_command("init",   NULL,      "Start the OI and enter Safe mode (run this first)", cmd_init);
    add_command("f",      "[ms]",    "Drive forward (default 1000 ms)", cmd_forward);
    add_command("b",      "[ms]",    "Drive backward (default 1000 ms)", cmd_backward);
    add_command("l",      "[deg]",   "Turn left in place (default 90)", cmd_left);
    add_command("r",      "[deg]",   "Turn right in place (default 90)", cmd_right);
    add_command("s",      NULL,      "Stop", cmd_stop);
    add_command("speed",  "<1-500>", "Set speed in mm/s (default 150)", cmd_speed);
    add_command("beep",   NULL,      "Play a beep (tests the TX wire)", cmd_beep);
    add_command("status", NULL,      "Show OI mode, bumpers, wheel drops (tests the RX wire)", cmd_status);

    printf("\nESP32 Roomba bridge ready.\n"
           "Wake the Roomba (press CLEAN once so the lights come on), then type: init\n"
           "Type 'help' for all commands.\n\n");

    ESP_ERROR_CHECK(esp_console_start_repl(repl));
}
