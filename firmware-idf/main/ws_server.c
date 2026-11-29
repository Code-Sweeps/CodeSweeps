#include "ws_server.h"

#include <stdatomic.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <sys/socket.h>
#include <unistd.h>
#include "cJSON.h"
#include "esp_http_server.h"
#include "motion.h"
#include "roomba.h"
#include "sdkconfig.h"

#if !CONFIG_HTTPD_WS_SUPPORT
#error "WebSocket support is off. Delete firmware-idf/sdkconfig and rebuild, so it picks up sdkconfig.defaults."
#endif

#define MAX_MESSAGE_LEN 256

static httpd_handle_t s_server;
static atomic_int s_client_fd = -1;  // the one controlling connection, -1 = none

// ---- Telemetry out --------------------------------------------------------

typedef struct {
    int fd;
    int len;
    char json[96];
} telemetry_msg_t;

// Runs on the server task, which owns the sockets.
static void send_telemetry_work(void *arg) {
    telemetry_msg_t *msg = arg;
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

// Runs on the motion task, ~15 times a second.
static void on_telemetry(const roomba_status_t *st) {
    const int fd = atomic_load(&s_client_fd);
    if (fd < 0) return;
    telemetry_msg_t *msg = malloc(sizeof(*msg));
    if (!msg) return;
    msg->fd = fd;
    msg->len = snprintf(msg->json, sizeof(msg->json),
                        "{\"bumpLeft\":%s,\"bumpRight\":%s,\"encLeft\":%u,\"encRight\":%u}",
                        st->bump_left ? "true" : "false", st->bump_right ? "true" : "false",
                        st->enc_left, st->enc_right);
    if (httpd_queue_work(s_server, send_telemetry_work, msg) != ESP_OK) free(msg);
}

// ---- Commands in ----------------------------------------------------------

static int clamp_speed(double v) {
    if (v > ROOMBA_MAX_SPEED) return ROOMBA_MAX_SPEED;
    if (v < -ROOMBA_MAX_SPEED) return -ROOMBA_MAX_SPEED;
    return (int)v;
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

// Hold a button to drive. It repeats the command every 200 ms, like the web app,
// so letting go (or closing the tab) stops the robot through the watchdog.
static const char TEST_PAGE[] =
    "<!doctype html><meta charset=utf-8><meta name=viewport content='width=device-width,initial-scale=1'>"
    "<title>Roomba test</title>"
    "<style>body{font:16px system-ui;max-width:420px;margin:2em auto;text-align:center}"
    "button{font-size:1.4em;width:4.5em;height:3em;margin:.25em;touch-action:none}"
    "pre{text-align:left;background:#eee;padding:.6em}"
    "#cam{width:100%;aspect-ratio:4/3;background:#222;display:block}</style>"
    "<h2>Roomba test</h2><img id=cam alt='camera (port 81)'><p id=st>connecting...</p>"
    "<div><button data-l=150 data-r=150>&uarr;</button></div>"
    "<div><button data-l=-150 data-r=150>&larr;</button>"
    "<button id=stop>stop</button>"
    "<button data-l=150 data-r=-150>&rarr;</button></div>"
    "<div><button data-l=-150 data-r=-150>&darr;</button></div>"
    "<p><button id=beep style='width:auto;padding:0 1em'>beep</button></p><pre id=t>-</pre>"
    "<script>"
    "let ws,timer;const st=document.getElementById('st'),t=document.getElementById('t');"
    "const send=o=>ws&&ws.readyState==1&&ws.send(JSON.stringify(o));"
    "function open(){ws=new WebSocket('ws://'+location.host+'/ws');"
    "ws.onopen=()=>st.textContent='connected';"
    "ws.onclose=()=>{st.textContent='disconnected, retrying...';setTimeout(open,1000)};"
    "ws.onmessage=e=>t.textContent=e.data}"
    "function stop(){clearInterval(timer);timer=null;send({cmd:'stop'})}"
    "document.querySelectorAll('[data-l]').forEach(b=>{"
    "b.onpointerdown=()=>{const c={cmd:'drive',left:+b.dataset.l,right:+b.dataset.r};"
    "send(c);clearInterval(timer);timer=setInterval(()=>send(c),200)};"
    "b.onpointerup=b.onpointerleave=b.onpointercancel=stop});"
    "document.getElementById('stop').onclick=stop;"
    "document.getElementById('beep').onclick=()=>send({cmd:'sound',id:0});"
    "const cam=document.getElementById('cam');"
    "function openCam(){const c=new WebSocket('ws://'+location.hostname+':81/camera');"
    "c.binaryType='blob';"
    "c.onmessage=e=>{const u=URL.createObjectURL(e.data);cam.onload=()=>URL.revokeObjectURL(u);cam.src=u};"
    "c.onclose=()=>setTimeout(openCam,2000)}"
    "open();openCam()</script>";

static esp_err_t page_handler(httpd_req_t *req) {
    httpd_resp_set_type(req, "text/html");
    return httpd_resp_send(req, TEST_PAGE, sizeof(TEST_PAGE) - 1);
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
