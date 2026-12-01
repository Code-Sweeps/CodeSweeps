// ESP32-S3 -> Roomba 650 firmware (ESP-IDF).
//
// Two ways to drive the Roomba:
// - The smartboard tab, over Wi-Fi: the ESP32 joins the network in secrets.h
//   and takes JSON commands on ws://<address>:81 (see protocol.h). If no
//   command arrives for 500 ms, or the tab disconnects, the wheels stop.
//   Bumps and encoder counts go back to the tab about 17 times a second.
// - The "roomba>" prompt in the serial monitor, for checking wiring. Every
//   console move is timed and stops on its own. With the RX wire connected,
//   it also stops if a bumper is hit or the robot drops out of Safe mode.
//
// Wiring (ESP32 -> Roomba mini-DIN):
//   GPIO 21 (TX) -> pin 3 (RXD into Roomba)
//   GPIO 42 (RX) <- pin 4 (TXD out of Roomba)  ** 5 V signal: 1k/2k divider, never direct **
//   GND          -> pin 6 (GND)
// RX is optional for the console: without it, driving works but status and
// bump-stop don't. The tab needs RX: it gets no sensor updates without it.
// Pins 17/18 from the first version aren't usable on this board.

#include <stdio.h>
#include <stdlib.h>
#include "esp_console.h"
#include "esp_err.h"
#include "esp_timer.h"
#include "freertos/FreeRTOS.h"
#include "freertos/semphr.h"
#include "freertos/task.h"
#include "link.h"
#include "nvs_flash.h"
#include "protocol.h"
#include "roomba.h"
#include "watchdog.h"
#include "wifi.h"
#include "ws_server.h"

#define ROOMBA_UART        UART_NUM_1
#define ROOMBA_TX_PIN      21
#define ROOMBA_RX_PIN      42

#define DEFAULT_SPEED      150     // mm/s, slow enough for a classroom
#define DEFAULT_MOVE_MS    1000
#define DEFAULT_TURN_DEG   90.0f
#define STATUS_TIMEOUT_MS  50      // a stream frame arrives every 15 ms
// Sensor updates to the tab: 10 to 20 a second. With the default 10 ms tick
// this comes to every 60 ms, about 17 a second.
#define TELEMETRY_MS       66
// Stream frames sent just before the Roomba took the Safe command still say
// Passive. Don't judge a console move by its sensors until those have passed.
#define MOVE_SETTLE_MS     50

static int s_speed = DEFAULT_SPEED;  // only touched by the console task

// What the wheels are doing, guarded by s_move_lock. Shared between the
// console task, the web server's task (link_*) and motion_task.
static SemaphoreHandle_t s_move_lock;
static bool s_moving;            // a timed console move is running
static int64_t s_stop_at_us;
static int64_t s_settled_at_us;  // when bump-stop starts watching this move
static link_t s_link;            // what the tab last asked the wheels to do
static watchdog_t s_watchdog;    // fed by every valid command from the tab
static int s_invalid_count;

static uint32_t now_ms(void) {
    return (uint32_t)(esp_timer_get_time() / 1000);
}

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
    printf("mode=%s bumpL=%d bumpR=%d dropL=%d dropR=%d encL=%u encR=%u (bad frames: %lu)\n",
           mode_name(st.mode), st.bump_left, st.bump_right,
           st.wheel_drop_left, st.wheel_drop_right,
           (unsigned)st.enc_left, (unsigned)st.enc_right, (unsigned long)roomba_bad_frames());
}

// Start a timed move. The Roomba falls back to Passive mode after a cliff or
// wheel drop and then ignores drive commands, so re-enter Safe first.
static void start_move(int left, int right, uint32_t duration_ms) {
    xSemaphoreTake(s_move_lock, portMAX_DELAY);
    roomba_safe();
    roomba_drive_direct(left, right);
    s_moving = true;
    link_halt(&s_link);  // the console has the wheels now
    const int64_t now_us = esp_timer_get_time();
    s_stop_at_us = now_us + (int64_t)duration_ms * 1000;
    s_settled_at_us = now_us + MOVE_SETTLE_MS * 1000;
    xSemaphoreGive(s_move_lock);
}

// Stop the current move, if any. Returns true if something was moving.
static bool stop_move(void) {
    xSemaphoreTake(s_move_lock, portMAX_DELAY);
    const bool was_moving = s_moving || s_link.driving;
    roomba_stop();
    s_moving = false;
    link_halt(&s_link);
    xSemaphoreGive(s_move_lock);
    return was_moving;
}

// ---- Commands from the smartboard tab --------------------------------------

static void link_on_connect(void) {
    // Start + Safe, so nobody has to type `init` before a lesson. This also
    // (re)starts the sensor stream that telemetry_task forwards.
    roomba_start_safe();
    xSemaphoreTake(s_move_lock, portMAX_DELAY);
    link_init(&s_link);  // this tab's first drive is a new move
    xSemaphoreGive(s_move_lock);
}

static void link_on_text(const char *text, size_t len) {
    const command_t c = parse_command(text, len);
    if (c.kind == CMD_INVALID) {
        s_invalid_count++;
        printf("link: ignored invalid message (%d so far): %.*s\n", s_invalid_count,
               (int)(len > 80 ? 80 : len), text);
        return;
    }

    bool no_such_song = false;
    xSemaphoreTake(s_move_lock, portMAX_DELAY);
    watchdog_feed(&s_watchdog, now_ms());
    switch (c.kind) {
        case CMD_DRIVE:
            // The tab repeats the same drive every 200 ms as a heartbeat. Only
            // re-enter Safe when the speeds change: after a cliff or wheel drop
            // the robot then stays stopped until the program asks for a new
            // move, even if the watchdog stopped the wheels in between.
            if (link_drive(&s_link, c.left, c.right)) roomba_safe();
            roomba_drive_direct(c.left, c.right);
            s_moving = false;  // ends any console move
            break;
        case CMD_STOP:
            roomba_stop();
            s_moving = false;
            link_stop(&s_link);
            break;
        case CMD_SOUND:
            // The parser lets 0..255 through until the command schema (WS0-1)
            // fixes the range. roomba_play accepts the web app's ids.
            no_such_song = !roomba_play(c.sound_id);
            break;
        default:
            break;
    }
    xSemaphoreGive(s_move_lock);
    if (no_such_song) printf("link: no song %d (there are 0 to %d)\n", c.sound_id, oi_web_song_count() - 1);
}

static void link_on_disconnect(void) {
    // Faster than waiting for the watchdog.
    if (stop_move()) printf("stopped (tab disconnected)\n");
}

// ---- Safety task -----------------------------------------------------------

// Ends timed moves, stops on a bumper hit or a drop out of Safe mode, and
// stops the tab's drive when its commands go quiet.
static void motion_task(void *arg) {
    for (;;) {
        vTaskDelay(pdMS_TO_TICKS(10));

        xSemaphoreTake(s_move_lock, portMAX_DELAY);
        // Fires once per silence. Only acts if the tab has the wheels turning,
        // so it never cuts short a console move.
        const bool silent = watchdog_check(&s_watchdog, now_ms()) && s_link.driving;
        if (silent) {
            roomba_stop();
            link_halt(&s_link);
        }
        xSemaphoreGive(s_move_lock);
        if (silent) printf("watchdog stop (no command from the tab for %d ms)\n", WATCHDOG_TIMEOUT_MS);

        xSemaphoreTake(s_move_lock, portMAX_DELAY);
        const bool moving = s_moving;
        const bool expired = moving && esp_timer_get_time() >= s_stop_at_us;
        const bool settled = esp_timer_get_time() >= s_settled_at_us;
        if (expired) {
            roomba_stop();
            s_moving = false;
        }
        xSemaphoreGive(s_move_lock);

        if (expired) {
            printf("stopped (done)\n");
            continue;
        }
        if (!moving || !settled) continue;

        // The newest values from the sensor stream; this never waits.
        roomba_status_t st;
        if (!roomba_read_status(&st, 0)) continue;  // no RX wire: timer only

        const char *reason = NULL;
        if (st.bump_left)                        reason = "left bumper";
        else if (st.bump_right)                  reason = "right bumper";
        else if (st.mode == ROOMBA_MODE_PASSIVE) reason = "Roomba dropped to Passive: cliff or wheel drop";

        if (reason && stop_move()) printf("stopped (%s)\n", reason);
    }
}

// ---- Sensor updates to the tab ---------------------------------------------

// Sends the newest bumps and encoder counts to the tab (the return half of
// step R5). When the Roomba sends nothing (asleep, or no RX wire), this sends
// nothing either, and the tab shows "Robot not answering".
static void telemetry_task(void *arg) {
    TickType_t last_wake = xTaskGetTickCount();
    for (;;) {
        vTaskDelayUntil(&last_wake, pdMS_TO_TICKS(TELEMETRY_MS));

        roomba_status_t st;
        if (!roomba_read_status(&st, 0)) continue;

        char msg[SENSOR_UPDATE_MAX];
        if (format_sensor_update(msg, sizeof(msg), st.bump_left, st.bump_right, st.enc_left, st.enc_right)) {
            ws_server_send_text(msg);  // does nothing when no tab is connected
        }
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

static int cmd_song(int argc, char **argv) {
    char *end = NULL;
    const long n = argc > 1 ? strtol(argv[1], &end, 10) : -1;
    if (argc < 2 || *end != '\0' || !roomba_play((int)n)) {
        printf("usage: song <0-%d>   (0 happy, 1 beep beep, 2 victory, 3 oh no, 4 baby shark,\n"
               "                     5 clown horn, 6 barbie, 7 celebrate, 8 tung tung tung sahur)\n",
               oi_web_song_count() - 1);
        return 1;
    }
    return 0;
}

static int cmd_status(int argc, char **argv) {
    print_status();
    return 0;
}

static int cmd_wifi(int argc, char **argv) {
    wifi_print_status();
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
    watchdog_init(&s_watchdog, WATCHDOG_TIMEOUT_MS);
    link_init(&s_link);
    ESP_ERROR_CHECK(roomba_init(ROOMBA_UART, ROOMBA_TX_PIN, ROOMBA_RX_PIN));
    xTaskCreate(motion_task, "motion", 3072, NULL, 5, NULL);
    xTaskCreate(telemetry_task, "telemetry", 3072, NULL, 4, NULL);

    // Wi-Fi needs NVS for its calibration data.
    esp_err_t err = nvs_flash_init();
    if (err == ESP_ERR_NVS_NO_FREE_PAGES || err == ESP_ERR_NVS_NEW_VERSION_FOUND) {
        ESP_ERROR_CHECK(nvs_flash_erase());
        err = nvs_flash_init();
    }
    ESP_ERROR_CHECK(err);
    wifi_start();  // connects in the background
    const ws_server_callbacks_t link = {
        .on_connect = link_on_connect,
        .on_text = link_on_text,
        .on_disconnect = link_on_disconnect,
    };
    ESP_ERROR_CHECK(ws_server_start(&link));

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
    add_command("beep",   NULL,      "Play two beeps (tests the TX wire)", cmd_beep);
    add_command("song",   "<0-8>",   "Play a web song. 4 to 8 load into the free Roomba slot", cmd_song);
    add_command("status", NULL,      "Show OI mode, bumpers, wheel drops, encoders (tests the RX wire)", cmd_status);
    add_command("wifi",   NULL,      "Show the Wi-Fi connection and the robot's address", cmd_wifi);

    printf("\nESP32 Roomba bridge ready.\n"
           "Wake the Roomba (press CLEAN once so the lights come on), then type: init\n"
           "Type 'help' for all commands.\n\n");

    ESP_ERROR_CHECK(esp_console_start_repl(repl));
}
