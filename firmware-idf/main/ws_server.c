#include "ws_server.h"

#include <math.h>
#include <stdarg.h>
#include <stdatomic.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <sys/socket.h>
#include <unistd.h>
#include "cJSON.h"
#include "link.h"
#include "board_io.h"
#include "esp_http_server.h"
#include "esp_timer.h"
#include "freertos/FreeRTOS.h"
#include "motion.h"
#include "roomba.h"
#include "sdkconfig.h"

#if !CONFIG_HTTPD_WS_SUPPORT
#error "WebSocket support is off. Delete firmware-idf/sdkconfig and rebuild, so it picks up sdkconfig.defaults."
#endif

#define MAX_MESSAGE_LEN 256
#define MAX_WATCHERS    3    // test pages watching at once; a 4th replaces the oldest
#define TICK_MS         66   // watchdog check and dry-run sensors, ~15 per second
// [suggested] No real sensor reading for this long (no RX wire, or the Roomba
// is asleep): send estimated wheel counts instead, so the web app's moves
// still finish. Real readings come every 66 ms, so this allows a few misses.
#define REAL_SENSORS_STALE_MS 500

// Same maths as web/src/robot/encoders.ts: 72 mm wheel, 508.8 counts per turn.
#define MM_PER_COUNT (3.14159265f * 72.0f / 508.8f)

static httpd_handle_t s_server;
static atomic_int s_client_fd = -1;  // the one controlling connection, -1 = none
static atomic_int s_watch_fd[MAX_WATCHERS] = {[0 ... MAX_WATCHERS - 1] = -1};  // -1 = free
static atomic_int s_next_evict;
static atomic_bool s_dry_run;
static atomic_uint s_real_sensors_ms;     // when the last real reading went out (wraps; compare by subtracting)
static atomic_bool s_estimating;           // sending estimated counts (no RX)

static long long now_ms(void) { return esp_timer_get_time() / 1000; }

// ---- Messages out ---------------------------------------------------------

typedef struct {
    int fd;
    int len;
    char json[160];
} out_msg_t;

static bool is_watcher(int fd) {
    for (int i = 0; i < MAX_WATCHERS; i++) {
        if (atomic_load(&s_watch_fd[i]) == fd) return true;
    }
    return false;
}

// Runs on the server task, which owns the sockets.
static void send_work(void *arg) {
    out_msg_t *msg = arg;
    if (msg->fd == atomic_load(&s_client_fd) || is_watcher(msg->fd)) {
        httpd_ws_frame_t frame = {
            .type = HTTPD_WS_TYPE_TEXT,
            .payload = (uint8_t *)msg->json,
            .len = msg->len,
        };
        httpd_ws_send_frame_async(s_server, msg->fd, &frame);
    }
    free(msg);
}

static void send_vjson(int fd, const char *fmt, va_list args) {
    if (fd < 0) return;
    out_msg_t *msg = malloc(sizeof(*msg));
    if (!msg) return;
    msg->fd = fd;
    msg->len = vsnprintf(msg->json, sizeof(msg->json), fmt, args);
    if (msg->len < 0 || msg->len >= (int)sizeof(msg->json) ||
        httpd_queue_work(s_server, send_work, msg) != ESP_OK) {
        free(msg);
    }
}

// Send a JSON message from any task. Dropped if that connection is gone.
static void send_to(int fd, const char *fmt, ...) __attribute__((format(printf, 2, 3)));
static void send_to(int fd, const char *fmt, ...) {
    va_list args;
    va_start(args, fmt);
    send_vjson(fd, fmt, args);
    va_end(args);
}

// To the controller.
#define send_json(...) send_to(atomic_load(&s_client_fd), __VA_ARGS__)

// To every watching test page.
static void tell_watchers(const char *fmt, ...) __attribute__((format(printf, 1, 2)));
static void tell_watchers(const char *fmt, ...) {
    for (int i = 0; i < MAX_WATCHERS; i++) {
        const int fd = atomic_load(&s_watch_fd[i]);
        if (fd < 0) continue;
        va_list args;
        va_start(args, fmt);
        send_vjson(fd, fmt, args);
        va_end(args);
    }
}

#define TELEMETRY_FMT "{\"bumpLeft\":%s,\"bumpRight\":%s,\"encLeft\":%u,\"encRight\":%u%s}"

// `estimated`: the counts are worked out from the speeds asked for, not read
// from the Roomba (no RX wire). Bumps are then always false.
static void send_telemetry(bool bump_left, bool bump_right, unsigned enc_left, unsigned enc_right,
                           bool estimated) {
    const char *bl = bump_left ? "true" : "false";
    const char *br = bump_right ? "true" : "false";
    const char *extra = atomic_load(&s_dry_run) ? ",\"dryRun\":true" : estimated ? ",\"estimated\":true" : "";
    send_json(TELEMETRY_FMT, bl, br, enc_left, enc_right, extra);
    tell_watchers(TELEMETRY_FMT, bl, br, enc_left, enc_right, extra);
}

// Runs on the motion task, ~15 times a second, with real readings (RX wire).
static void on_telemetry(const roomba_status_t *st) {
    if (atomic_load(&s_dry_run)) return;  // the pretend wheels report instead
    atomic_store(&s_real_sensors_ms, (unsigned)now_ms());
    if (atomic_exchange(&s_estimating, false)) printf("\nws: sensor readings from the Roomba again\n");
    send_telemetry(st->bump_left, st->bump_right, st->enc_left, st->enc_right, false);
}

// ---- What the controller asked for ------------------------------------------
//
// Kept for two things: telling watchers when the 500 ms watchdog stops the
// wheels, and in dry run, turning pretend wheels so the web app gets encoder
// counts. Written by the server task, read by the tick timer.

static portMUX_TYPE s_drive_mux = portMUX_INITIALIZER_UNLOCKED;
static struct {
    int left, right;            // mm/s
    bool moving;
    int64_t last_us;            // when the last drive arrived
    int64_t tick_us;            // the pretend wheels are worked out up to here
    float enc_left, enc_right;  // pretend encoder counts, 0..65536
} s_drive;

static float wrap_counts(float c) {
    if (c >= 65536.0f) c -= 65536.0f;
    if (c < 0.0f) c += 65536.0f;
    return c;
}

// Caller holds s_drive_mux. Turn the pretend wheels up to `now`, stopping
// them where the watchdog would have.
static void advance_locked(int64_t now) {
    int64_t until = now;
    const int64_t deadline = s_drive.last_us + WS_WATCHDOG_MS * 1000LL;
    if (until > deadline) until = deadline;
    if (s_drive.moving && until > s_drive.tick_us) {
        const float secs = (until - s_drive.tick_us) / 1e6f;
        s_drive.enc_left = wrap_counts(s_drive.enc_left + s_drive.left * secs / MM_PER_COUNT);
        s_drive.enc_right = wrap_counts(s_drive.enc_right + s_drive.right * secs / MM_PER_COUNT);
    }
    s_drive.tick_us = now;
}

static void note_drive(int left, int right) {
    const int64_t now = esp_timer_get_time();
    taskENTER_CRITICAL(&s_drive_mux);
    advance_locked(now);
    s_drive.left = left;
    s_drive.right = right;
    s_drive.moving = left != 0 || right != 0;
    s_drive.last_us = now;
    taskEXIT_CRITICAL(&s_drive_mux);
}

// Runs on the esp_timer task every TICK_MS.
static void tick(void *arg) {
    const int64_t now = esp_timer_get_time();
    long long watchdog_at_ms = -1;
    taskENTER_CRITICAL(&s_drive_mux);
    advance_locked(now);
    if (s_drive.moving && now - s_drive.last_us > WS_WATCHDOG_MS * 1000LL) {
        s_drive.moving = false;
        s_drive.left = s_drive.right = 0;
        watchdog_at_ms = s_drive.last_us / 1000 + WS_WATCHDOG_MS;
    }
    const unsigned enc_left = (unsigned)lroundf(s_drive.enc_left) & 0xFFFF;
    const unsigned enc_right = (unsigned)lroundf(s_drive.enc_right) & 0xFFFF;
    taskEXIT_CRITICAL(&s_drive_mux);

    if (watchdog_at_ms >= 0) tell_watchers("{\"type\":\"watchdog\",\"t\":%lld}", watchdog_at_ms);
    if (atomic_load(&s_client_fd) < 0) return;
    if (atomic_load(&s_dry_run)) {
        send_telemetry(false, false, enc_left, enc_right, false);
    } else if ((unsigned)(now / 1000) - atomic_load(&s_real_sensors_ms) > REAL_SENSORS_STALE_MS) {
        // No RX wire, or the Roomba is asleep: the pretend wheels stand in, as in
        // dry run, while the commands still go to the Roomba.
        if (!atomic_exchange(&s_estimating, true)) {
            printf("\nws: no sensor readings from the Roomba (RX wire?): sending estimated wheel counts,"
                   " no bumps\n");
        }
        send_telemetry(false, false, enc_left, enc_right, true);
    }
}

// ---- Dry run ----------------------------------------------------------------

void ws_server_set_dry_run(bool on) {
    if (atomic_exchange(&s_dry_run, on) == on) return;
    if (on) {
        motion_stop();
        motion_set_telemetry_cb(NULL);  // stop asking the Roomba for sensors
    } else if (atomic_load(&s_client_fd) >= 0) {
        roomba_start_safe();            // what a new controller would get
        motion_set_telemetry_cb(on_telemetry);
    }
    printf("\ndry run %s\n", on ? "on: Wi-Fi commands are shown on the test page, not sent to the Roomba"
                                : "off: Wi-Fi commands go to the Roomba again");
    tell_watchers("{\"type\":\"dryRun\",\"on\":%s}", on ? "true" : "false");
}

bool ws_server_dry_run(void) {
    return atomic_load(&s_dry_run);
}

// ---- Latency test: BOOT button -> browser -> back ---------------------------
//
// Only the ESP32's own clock is used, so the timing is exact: it measures the
// round trip from the button press to the browser's "ack" coming back. One way
// is about half of that.

#define PRESS_HISTORY 8
static int64_t s_press_us[PRESS_HISTORY];
static atomic_int s_press_seq;

bool ws_server_button_pressed(int64_t pressed_at_us) {
    if (atomic_load(&s_client_fd) < 0) return false;
    const int seq = atomic_fetch_add(&s_press_seq, 1) + 1;
    s_press_us[seq % PRESS_HISTORY] = pressed_at_us;
    send_json("{\"type\":\"button\",\"seq\":%d}", seq);
    return true;
}

static void on_button_ack(int seq) {
    const int latest = atomic_load(&s_press_seq);
    if (seq < 1 || seq > latest || latest - seq >= PRESS_HISTORY) return;
    const float ms = (esp_timer_get_time() - s_press_us[seq % PRESS_HISTORY]) / 1000.0f;
    printf("BOOT -> browser -> back: %.1f ms (one way about %.1f ms)\n", ms, ms / 2);
    send_json("{\"type\":\"buttonRtt\",\"seq\":%d,\"ms\":%.1f}", seq, ms);
}

// ---- Commands in ----------------------------------------------------------

// What the controller last asked the wheels to do, so a repeated drive never
// re-enters Safe mode after a cliff (link.h). Only touched on the server task,
// where every controller message and connection is handled.
static link_t s_link;

static int clamp_speed(double v) {
    if (v > ROOMBA_MAX_SPEED) return ROOMBA_MAX_SPEED;
    if (v < -ROOMBA_MAX_SPEED) return -ROOMBA_MAX_SPEED;
    return (int)v;
}

static int seq_of(const cJSON *root) {
    const cJSON *seq = cJSON_GetObjectItem(root, "seq");
    return cJSON_IsNumber(seq) ? seq->valueint : 0;
}

static void ignored(const char *why) {
    tell_watchers("{\"type\":\"ignored\",\"why\":\"%s\",\"t\":%lld}", why, now_ms());
}

// A message from the controller (the web app, or the test page's drive pad).
static void handle_message(const char *text) {
    cJSON *root = cJSON_Parse(text);
    const cJSON *cmd = cJSON_GetObjectItem(root, "cmd");
    const bool dry = atomic_load(&s_dry_run);
    if (!cJSON_IsString(cmd)) {
        printf("ws: ignored message without \"cmd\": %.60s\n", text);
        ignored(root ? "no cmd" : "not JSON");
    } else if (strcmp(cmd->valuestring, "drive") == 0) {
        const cJSON *l = cJSON_GetObjectItem(root, "left");
        const cJSON *r = cJSON_GetObjectItem(root, "right");
        if (cJSON_IsNumber(l) && cJSON_IsNumber(r)) {
            const int left = clamp_speed(l->valuedouble);
            const int right = clamp_speed(r->valuedouble);
            // Each drive buys WS_WATCHDOG_MS more. The web app repeats it every 200 ms;
            // only a change of speeds is a new move. Tracked in dry run too, so
            // switching it off doesn't turn a repeat into a new move.
            const bool new_move = link_drive(&s_link, left, right);
            if (!dry) motion_drive(left, right, new_move, WS_WATCHDOG_MS, "no command from Wi-Fi for 500 ms");
            note_drive(left, right);
            tell_watchers("{\"type\":\"cmd\",\"cmd\":\"drive\",\"left\":%d,\"right\":%d,\"t\":%lld}",
                          left, right, now_ms());
        } else {
            ignored("drive without numbers for left and right");
        }
    } else if (strcmp(cmd->valuestring, "stop") == 0) {
        link_stop(&s_link);  // the move is over: the same speeds again are a new one
        if (!dry) motion_stop();
        note_drive(0, 0);
        tell_watchers("{\"type\":\"cmd\",\"cmd\":\"stop\",\"t\":%lld}", now_ms());
    } else if (strcmp(cmd->valuestring, "sound") == 0) {
        const cJSON *id = cJSON_GetObjectItem(root, "id");
        const int song = cJSON_IsNumber(id) ? id->valueint : 0;
        if (!dry) roomba_play_song((uint8_t)song);
        tell_watchers("{\"type\":\"cmd\",\"cmd\":\"sound\",\"id\":%d,\"t\":%lld}", song, now_ms());
    } else if (strcmp(cmd->valuestring, "led") == 0) {
        // Latency test: the browser times click -> LED on -> this reply.
        const bool on = cJSON_IsTrue(cJSON_GetObjectItem(root, "on"));
        board_led_set(on);
        send_json("{\"type\":\"led\",\"on\":%s,\"seq\":%d}", on ? "true" : "false", seq_of(root));
    } else if (strcmp(cmd->valuestring, "ping") == 0) {
        send_json("{\"type\":\"pong\",\"seq\":%d}", seq_of(root));
    } else if (strcmp(cmd->valuestring, "ack") == 0) {
        on_button_ack(seq_of(root));
    } else {
        printf("ws: unknown cmd \"%.20s\"\n", cmd->valuestring);
        ignored("unknown cmd");
    }
    cJSON_Delete(root);
}

// A message from a watching test page. Watchers can't drive; they can only
// switch dry run.
static void handle_watch_message(const char *text) {
    cJSON *root = cJSON_Parse(text);
    const cJSON *cmd = cJSON_GetObjectItem(root, "cmd");
    if (cJSON_IsString(cmd) && strcmp(cmd->valuestring, "dryRun") == 0) {
        ws_server_set_dry_run(cJSON_IsTrue(cJSON_GetObjectItem(root, "on")));
    }
    cJSON_Delete(root);
}

// Read one text frame into buf (MAX_MESSAGE_LEN + 1 bytes). Returns ESP_OK with
// buf[0] == '\0' for frames that aren't text.
static esp_err_t recv_text(httpd_req_t *req, char *buf) {
    buf[0] = '\0';
    httpd_ws_frame_t frame = {0};
    esp_err_t err = httpd_ws_recv_frame(req, &frame, 0);  // length only
    if (err != ESP_OK) return err;
    if (frame.len > MAX_MESSAGE_LEN) return ESP_FAIL;  // closes the connection

    frame.payload = (uint8_t *)buf;
    if (frame.len > 0) {
        err = httpd_ws_recv_frame(req, &frame, frame.len);
        if (err != ESP_OK) return err;
    }
    buf[frame.len] = '\0';
    if (frame.type != HTTPD_WS_TYPE_TEXT) buf[0] = '\0';
    return ESP_OK;
}

static esp_err_t ws_handler(httpd_req_t *req) {
    const int fd = httpd_req_to_sockfd(req);

    if (req->method == HTTP_GET) {
        // Handshake done: this connection becomes the controller.
        const int old = atomic_exchange(&s_client_fd, fd);
        if (old >= 0 && old != fd) {
            printf("\nws: new controller connected, dropping the old one\n");
            // Close code 4001 tells the old page it was replaced, so it doesn't
            // reconnect and grab control straight back.
            uint8_t code[2] = {WS_CLOSE_REPLACED >> 8, WS_CLOSE_REPLACED & 0xFF};
            httpd_ws_frame_t bye = {.type = HTTPD_WS_TYPE_CLOSE, .payload = code, .len = sizeof(code)};
            httpd_ws_send_frame_async(s_server, old, &bye);
            httpd_sess_trigger_close(s_server, old);
        } else {
            printf("\nws: controller connected%s\n", atomic_load(&s_dry_run) ? " (dry run)" : "");
        }
        note_drive(0, 0);
        link_init(&s_link);  // this controller's first drive is a new move
        atomic_store(&s_real_sensors_ms, (unsigned)now_ms());  // wait for real readings first
        if (!atomic_load(&s_dry_run)) {
            motion_stop();
            roomba_start_safe();  // so nobody has to type `init`
            motion_set_telemetry_cb(on_telemetry);
        }
        tell_watchers("{\"type\":\"controller\",\"on\":true,\"t\":%lld}", now_ms());
        return ESP_OK;
    }

    char buf[MAX_MESSAGE_LEN + 1];
    const esp_err_t err = recv_text(req, buf);
    if (err != ESP_OK) return err;
    if (!buf[0]) return ESP_OK;
    if (fd != atomic_load(&s_client_fd)) return ESP_OK;  // taken over, closing
    handle_message(buf);
    return ESP_OK;
}

static esp_err_t watch_handler(httpd_req_t *req) {
    const int fd = httpd_req_to_sockfd(req);

    if (req->method == HTTP_GET) {
        int slot = -1;
        for (int i = 0; i < MAX_WATCHERS && slot < 0; i++) {
            int expected = -1;
            if (atomic_compare_exchange_strong(&s_watch_fd[i], &expected, fd)) slot = i;
        }
        if (slot < 0) {
            // Full, most likely with pages that went away without closing:
            // replace the oldest one.
            slot = atomic_fetch_add(&s_next_evict, 1) % MAX_WATCHERS;
            const int old = atomic_exchange(&s_watch_fd[slot], fd);
            if (old >= 0) httpd_sess_trigger_close(s_server, old);
        }
        send_to(fd, "{\"type\":\"hello\",\"dryRun\":%s,\"controller\":%s,\"t\":%lld}",
                atomic_load(&s_dry_run) ? "true" : "false",
                atomic_load(&s_client_fd) >= 0 ? "true" : "false", now_ms());
        return ESP_OK;
    }

    char buf[MAX_MESSAGE_LEN + 1];
    const esp_err_t err = recv_text(req, buf);
    if (err != ESP_OK) return err;
    if (buf[0] && is_watcher(fd)) handle_watch_message(buf);
    return ESP_OK;
}

// Called for every closed socket, WebSocket or not. Must close it itself.
static void on_close(httpd_handle_t hd, int fd) {
    int expected = fd;
    if (atomic_compare_exchange_strong(&s_client_fd, &expected, -1)) {
        motion_set_telemetry_cb(NULL);
        note_drive(0, 0);
        if (!atomic_load(&s_dry_run) && motion_stop()) printf("\nstopped (Wi-Fi controller disconnected)\n");
        else printf("\nws: controller disconnected\n");
        tell_watchers("{\"type\":\"controller\",\"on\":false,\"t\":%lld}", now_ms());
    }
    for (int i = 0; i < MAX_WATCHERS; i++) {
        int mine = fd;
        atomic_compare_exchange_strong(&s_watch_fd[i], &mine, -1);
    }
    close(fd);
}

// ---- Test page ------------------------------------------------------------

// main/test_page.html, built into the firmware (EMBED_TXTFILES adds a final '\0').
extern const char test_page_start[] asm("_binary_test_page_html_start");
extern const char test_page_end[] asm("_binary_test_page_html_end");

static esp_err_t page_handler(httpd_req_t *req) {
    httpd_resp_set_type(req, "text/html");
    return httpd_resp_send(req, test_page_start, test_page_end - test_page_start - 1);
}

// ---- Start ----------------------------------------------------------------

esp_err_t ws_server_start(void) {
    httpd_config_t cfg = HTTPD_DEFAULT_CONFIG();
    cfg.close_fn = on_close;
    cfg.lru_purge_enable = true;  // a browser that vanished without closing frees its slot

    esp_err_t err = httpd_start(&s_server, &cfg);
    if (err != ESP_OK) return err;

    const httpd_uri_t ws = {
        .uri = "/ws",
        .method = HTTP_GET,
        .handler = ws_handler,
        .is_websocket = true,
    };
    const httpd_uri_t watch = {
        .uri = "/watch",
        .method = HTTP_GET,
        .handler = watch_handler,
        .is_websocket = true,
    };
    const httpd_uri_t page = {
        .uri = "/",
        .method = HTTP_GET,
        .handler = page_handler,
    };
    httpd_register_uri_handler(s_server, &ws);
    httpd_register_uri_handler(s_server, &watch);
    httpd_register_uri_handler(s_server, &page);

    const esp_timer_create_args_t timer_args = {.callback = tick, .name = "ws_tick"};
    esp_timer_handle_t timer;
    err = esp_timer_create(&timer_args, &timer);
    if (err == ESP_OK) err = esp_timer_start_periodic(timer, TICK_MS * 1000);
    return err;
}
