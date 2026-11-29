#include "ws_server.h"

#include <stdarg.h>
#include <stdatomic.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <sys/socket.h>
#include <unistd.h>
#include "cJSON.h"
#include "board_io.h"
#include "esp_http_server.h"
#include "esp_timer.h"
#include "motion.h"
#include "roomba.h"
#include "sdkconfig.h"

#if !CONFIG_HTTPD_WS_SUPPORT
#error "WebSocket support is off. Delete firmware-idf/sdkconfig and rebuild, so it picks up sdkconfig.defaults."
#endif

#define MAX_MESSAGE_LEN 256

static httpd_handle_t s_server;
static atomic_int s_client_fd = -1;  // the one controlling connection, -1 = none

// ---- Messages out ---------------------------------------------------------

typedef struct {
    int fd;
    int len;
    char json[128];
} out_msg_t;

// Runs on the server task, which owns the sockets.
static void send_work(void *arg) {
    out_msg_t *msg = arg;
    if (msg->fd == atomic_load(&s_client_fd)) {
        httpd_ws_frame_t frame = {
            .type = HTTPD_WS_TYPE_TEXT,
            .payload = (uint8_t *)msg->json,
            .len = msg->len,
        };
        httpd_ws_send_frame_async(s_server, msg->fd, &frame);
    }
    free(msg);
}

// Send a JSON message to the controller, from any task. Drops it if nobody's connected.
static void send_json(const char *fmt, ...) __attribute__((format(printf, 1, 2)));
static void send_json(const char *fmt, ...) {
    const int fd = atomic_load(&s_client_fd);
    if (fd < 0) return;
    out_msg_t *msg = malloc(sizeof(*msg));
    if (!msg) return;
    msg->fd = fd;
    va_list args;
    va_start(args, fmt);
    msg->len = vsnprintf(msg->json, sizeof(msg->json), fmt, args);
    va_end(args);
    if (msg->len >= (int)sizeof(msg->json) || httpd_queue_work(s_server, send_work, msg) != ESP_OK) free(msg);
}

// Runs on the motion task, ~15 times a second.
static void on_telemetry(const roomba_status_t *st) {
    send_json("{\"bumpLeft\":%s,\"bumpRight\":%s,\"encLeft\":%u,\"encRight\":%u}",
              st->bump_left ? "true" : "false", st->bump_right ? "true" : "false",
              st->enc_left, st->enc_right);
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

static int clamp_speed(double v) {
    if (v > ROOMBA_MAX_SPEED) return ROOMBA_MAX_SPEED;
    if (v < -ROOMBA_MAX_SPEED) return -ROOMBA_MAX_SPEED;
    return (int)v;
}

static int seq_of(const cJSON *root) {
    const cJSON *seq = cJSON_GetObjectItem(root, "seq");
    return cJSON_IsNumber(seq) ? seq->valueint : 0;
}

static void handle_message(const char *text) {
    cJSON *root = cJSON_Parse(text);
    const cJSON *cmd = cJSON_GetObjectItem(root, "cmd");
    if (!cJSON_IsString(cmd)) {
        printf("ws: ignored message without \"cmd\": %.60s\n", text);
    } else if (strcmp(cmd->valuestring, "drive") == 0) {
        const cJSON *l = cJSON_GetObjectItem(root, "left");
        const cJSON *r = cJSON_GetObjectItem(root, "right");
        if (cJSON_IsNumber(l) && cJSON_IsNumber(r)) {
            // Each drive buys WS_WATCHDOG_MS more. The web app repeats it every 200 ms.
            motion_drive(clamp_speed(l->valuedouble), clamp_speed(r->valuedouble), WS_WATCHDOG_MS,
                         "no command from Wi-Fi for 500 ms");
        }
    } else if (strcmp(cmd->valuestring, "stop") == 0) {
        motion_stop();
    } else if (strcmp(cmd->valuestring, "sound") == 0) {
        const cJSON *id = cJSON_GetObjectItem(root, "id");
        roomba_play_song(cJSON_IsNumber(id) ? (uint8_t)id->valueint : 0);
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
    }
    cJSON_Delete(root);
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
            printf("\nws: controller connected\n");
        }
        motion_stop();
        roomba_start_safe();  // so nobody has to type `init`
        motion_set_telemetry_cb(on_telemetry);
        return ESP_OK;
    }

    httpd_ws_frame_t frame = {0};
    esp_err_t err = httpd_ws_recv_frame(req, &frame, 0);  // length only
    if (err != ESP_OK) return err;
    if (frame.len > MAX_MESSAGE_LEN) return ESP_FAIL;  // closes the connection

    char buf[MAX_MESSAGE_LEN + 1];
    frame.payload = (uint8_t *)buf;
    if (frame.len > 0) {
        err = httpd_ws_recv_frame(req, &frame, frame.len);
        if (err != ESP_OK) return err;
    }
    buf[frame.len] = '\0';

    if (frame.type != HTTPD_WS_TYPE_TEXT) return ESP_OK;
    if (fd != atomic_load(&s_client_fd)) return ESP_OK;  // taken over, closing
    handle_message(buf);
    return ESP_OK;
}

// Called for every closed socket, WebSocket or not. Must close it itself.
static void on_close(httpd_handle_t hd, int fd) {
    int expected = fd;
    if (atomic_compare_exchange_strong(&s_client_fd, &expected, -1)) {
        motion_set_telemetry_cb(NULL);
        if (motion_stop()) printf("\nstopped (Wi-Fi controller disconnected)\n");
        else printf("\nws: controller disconnected\n");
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
    const httpd_uri_t page = {
        .uri = "/",
        .method = HTTP_GET,
        .handler = page_handler,
    };
    httpd_register_uri_handler(s_server, &ws);
    httpd_register_uri_handler(s_server, &page);
    return ESP_OK;
}
