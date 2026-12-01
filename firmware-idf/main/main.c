// ESP32-S3 -> Roomba 650 bring-up firmware (ESP-IDF).
//
// Drive the Roomba two ways:
//   - USB: type commands at the "roomba>" prompt in the serial monitor.
//   - Wi-Fi: a robot link at ws://roomba.local/ws and a test page at
//     http://roomba.local/ (see ws_server.h).
//     Save the network once with: wifi <name> <password>
// Every move is timed and stops on its own. With the RX wire connected,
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
#include <string.h>
#include "esp_console.h"
#include "board_io.h"
#include "esp_err.h"
#include "motion.h"
#include "roomba.h"
#include "wifi.h"
#include "ws_server.h"

#define ROOMBA_UART        UART_NUM_1
#define ROOMBA_TX_PIN      21
#define ROOMBA_RX_PIN      42

#define DEFAULT_SPEED      150     // mm/s, slow enough for a classroom
#define DEFAULT_MOVE_MS    1000
#define DEFAULT_TURN_DEG   90.0f
#define STATUS_TIMEOUT_MS  50      // the reply normally arrives in ~1 ms

static int s_speed = DEFAULT_SPEED;  // only touched by the console task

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
    printf("mode=%s bumpL=%d bumpR=%d dropL=%d dropR=%d encL=%u encR=%u\n",
           mode_name(st.mode), st.bump_left, st.bump_right,
           st.wheel_drop_left, st.wheel_drop_right, st.enc_left, st.enc_right);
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
    motion_drive(s_speed, s_speed, true, ms, "done");
    return 0;
}

static int cmd_backward(int argc, char **argv) {
    const uint32_t ms = arg_ms(argc, argv);
    printf("backward %d mm/s for %lu ms\n", s_speed, (unsigned long)ms);
    motion_drive(-s_speed, -s_speed, true, ms, "done");
    return 0;
}

static int cmd_left(int argc, char **argv) {
    const float deg = arg_deg(argc, argv);
    const uint32_t ms = roomba_spin_time_ms(deg, s_speed);
    printf("turn left %.0f deg (%lu ms)\n", deg, (unsigned long)ms);
    motion_drive(-s_speed, s_speed, true, ms, "done");
    return 0;
}

static int cmd_right(int argc, char **argv) {
    const float deg = arg_deg(argc, argv);
    const uint32_t ms = roomba_spin_time_ms(deg, s_speed);
    printf("turn right %.0f deg (%lu ms)\n", deg, (unsigned long)ms);
    motion_drive(s_speed, -s_speed, true, ms, "done");
    return 0;
}

static int cmd_stop(int argc, char **argv) {
    motion_stop();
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
    const long n = argc == 2 ? strtol(argv[1], &end, 10) : -1;
    if (n < 0 || n > ROOMBA_SONG_MAX || *end != '\0') {
        printf("usage: song <0-9>   (0 happy, 1 beep beep, 2 victory, 3 oh no, 4 baby shark,\n"
               "                     5 clown horn, 6 barbie, 7 celebrate, 8 tung tung tung sahur,\n"
               "                     9 like that)\n");
        return 1;
    }
    roomba_play_song((uint8_t)n);
    return 0;
}

static int cmd_status(int argc, char **argv) {
    print_status();
    wifi_print_status();
    if (ws_server_dry_run()) printf("dry run: on (Wi-Fi commands don't reach the Roomba)\n");
    return 0;
}

static int cmd_dryrun(int argc, char **argv) {
    if (argc == 2 && (strcmp(argv[1], "on") == 0 || strcmp(argv[1], "off") == 0)) {
        ws_server_set_dry_run(strcmp(argv[1], "on") == 0);
    } else if (argc == 1) {
        printf("dry run is %s\n", ws_server_dry_run() ? "on" : "off");
    } else {
        printf("usage: dryrun [on|off]\n");
        return 1;
    }
    return 0;
}

static int cmd_wifi(int argc, char **argv) {
    if (argc == 1) {
        wifi_print_status();
        return 0;
    }
    if (argc == 2 && strcmp(argv[1], "scan") == 0) {
        wifi_scan();
        return 0;
    }
    if (argc == 2 && strcmp(argv[1], "forget") == 0) {
        if (wifi_forget() != ESP_OK) {
            printf("couldn't erase the saved network\n");
            return 1;
        }
        printf("wifi: network forgotten\n");
        return 0;
    }
    if (argc > 3) {
        printf("too many words. Put a name or password with spaces in quotes:\n"
               "  wifi \"My Hotspot\" password123\n");
        return 1;
    }
    const char *ssid = argv[1];
    const char *pass = argc == 3 ? argv[2] : "";
    const esp_err_t err = wifi_set_network(ssid, pass);
    if (err == ESP_ERR_INVALID_ARG) {
        printf("network name must be 1-32 characters, password 8-63 (or none for an open network)\n");
        return 1;
    }
    if (err != ESP_OK) {
        printf("couldn't save the network: %s\n", esp_err_to_name(err));
        return 1;
    }
    printf("wifi: saved \"%s\", connecting...\n", ssid);
    return 0;
}

// Latency test: BOOT button -> browser. The time comes back in on_button_ack().
static void on_boot_button(int64_t pressed_at_us) {
    if (!ws_server_button_pressed(pressed_at_us)) {
        printf("BOOT pressed (no Wi-Fi controller connected)\n");
    }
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
    ESP_ERROR_CHECK(roomba_init(ROOMBA_UART, ROOMBA_TX_PIN, ROOMBA_RX_PIN));
    motion_start();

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
    add_command("song",   "<0-9>",   "Play a song: 0 happy, 1 beep beep, 2 victory, 3 oh no, 4 baby shark, "
                                     "5 clown horn, 6 barbie, 7 celebrate, 8 tung tung tung sahur, "
                                     "9 like that", cmd_song);
    add_command("status", NULL,      "Show OI mode, bumpers, wheel drops, encoders, and Wi-Fi", cmd_status);
    add_command("dryrun", "[on|off]",
                "Wi-Fi commands are shown on the test page but not sent to the Roomba (it can stay charging)",
                cmd_dryrun);
    add_command("wifi",   "[<name> [password] | scan | forget]",
                "Save a Wi-Fi network and join it; scan lists networks; no arguments shows the connection", cmd_wifi);

    printf("\nESP32 Roomba bridge ready.\n"
           "Wake the Roomba (press CLEAN once so the lights come on), then type: init\n"
           "Type 'help' for all commands.\n\n");

    ESP_ERROR_CHECK(wifi_start());
    ESP_ERROR_CHECK(ws_server_start());
    board_io_start(on_boot_button);

    ESP_ERROR_CHECK(esp_console_start_repl(repl));
}
