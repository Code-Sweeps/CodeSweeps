#include "ws_server.h"

#include <stdatomic.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <sys/select.h>
#include <unistd.h>
#include "esp_http_server.h"
#include "sdkconfig.h"

#if !CONFIG_HTTPD_WS_SUPPORT
#error "WebSocket support is off. Delete firmware/sdkconfig and build again, so sdkconfig.defaults turns on CONFIG_HTTPD_WS_SUPPORT."
#endif

// Command messages are about 40 bytes. Anything far bigger is not one of ours.
#define MAX_MESSAGE 256

static httpd_handle_t s_server;
static ws_server_callbacks_t s_cb;
static atomic_int s_client_fd = -1;  // the tab in control, or -1
static atomic_bool s_send_waiting;   // a send job is queued and hasn't run yet

static esp_err_t ws_handler(httpd_req_t *req) {
    const int fd = httpd_req_to_sockfd(req);

    if (req->method == HTTP_GET) {
        // Handshake done: this tab takes control. Close the previous one.
        const int old = atomic_exchange(&s_client_fd, fd);
        if (old >= 0 && old != fd) httpd_sess_trigger_close(s_server, old);
        printf("link: tab connected\n");
        if (s_cb.on_connect) s_cb.on_connect();
        return ESP_OK;
    }

    // A message from a tab that has since been replaced: ignore it.
    if (fd != atomic_load(&s_client_fd)) return ESP_OK;

    httpd_ws_frame_t frame = {0};
    esp_err_t err = httpd_ws_recv_frame(req, &frame, 0);  // reads the length only
    if (err != ESP_OK) return err;
    if (frame.type != HTTPD_WS_TYPE_TEXT || frame.len > MAX_MESSAGE) {
        // Returning an error closes the connection, which stops the wheels.
        printf("link: closing, got a %s message (%u bytes)\n",
               frame.type == HTTPD_WS_TYPE_TEXT ? "too long" : "non-text", (unsigned)frame.len);
        return ESP_FAIL;
    }

    uint8_t buf[MAX_MESSAGE];
    frame.payload = buf;
    err = httpd_ws_recv_frame(req, &frame, sizeof(buf));
    if (err != ESP_OK) return err;
    if (s_cb.on_text) s_cb.on_text((const char *)buf, frame.len);
    return ESP_OK;
}

// Called whenever any socket closes. Must close the socket itself.
static void on_close(httpd_handle_t hd, int fd) {
    int expected = fd;
    if (atomic_compare_exchange_strong(&s_client_fd, &expected, -1)) {
        printf("link: tab disconnected\n");
        if (s_cb.on_disconnect) s_cb.on_disconnect();
    }
    close(fd);
}

esp_err_t ws_server_start(const ws_server_callbacks_t *callbacks) {
    s_cb = *callbacks;

    httpd_config_t cfg = HTTPD_DEFAULT_CONFIG();
    cfg.server_port = WS_SERVER_PORT;
    cfg.close_fn = on_close;
    cfg.lru_purge_enable = true;  // never refuse a new tab because old sockets linger
    // A laptop lid closing leaves the socket open with nobody behind it. TCP
    // keep-alive notices after about 5 + 3 x 2 = 11 s. The watchdog (WS6-4)
    // stops the wheels long before that; this frees the socket.
    cfg.keep_alive_enable = true;
    cfg.keep_alive_idle = 5;
    cfg.keep_alive_interval = 2;
    cfg.keep_alive_count = 3;

    esp_err_t err = httpd_start(&s_server, &cfg);
    if (err != ESP_OK) return err;

    const httpd_uri_t ws = {
        .uri = "/",
        .method = HTTP_GET,
        .handler = ws_handler,
        .is_websocket = true,
    };
    return httpd_register_uri_handler(s_server, &ws);
}

// ---- Sending ---------------------------------------------------------------

typedef struct {
    int fd;
    size_t len;
    char text[];
} send_job_t;

// True if the socket can take a message right now without waiting.
static bool can_send_now(int fd) {
    fd_set writable;
    FD_ZERO(&writable);
    FD_SET(fd, &writable);
    struct timeval no_wait = {0};
    return select(fd + 1, NULL, &writable, NULL, &no_wait) > 0;
}

// Runs on the server's task, so it never races the socket's own traffic.
static void send_job(void *arg) {
    send_job_t *job = arg;
    // When the laptop's lid closes, nothing acknowledges our messages and the
    // socket fills up. A send would then hold this task for seconds, and
    // commands and new tabs would wait behind it. So if the socket is full,
    // drop this update; the next one replaces it anyway.
    if (job->fd == atomic_load(&s_client_fd) && can_send_now(job->fd)) {
        httpd_ws_frame_t frame = {
            .type = HTTPD_WS_TYPE_TEXT,
            .payload = (uint8_t *)job->text,
            .len = job->len,
        };
        if (httpd_ws_send_frame_async(s_server, job->fd, &frame) != ESP_OK) {
            // Part of a message may have gone out, and the next one would
            // land inside it. Close; the tab reconnects by itself.
            printf("link: closing, a message to the tab could not be sent\n");
            httpd_sess_trigger_close(s_server, job->fd);
        }
    }
    free(job);
    atomic_store(&s_send_waiting, false);
}

esp_err_t ws_server_send_text(const char *text) {
    const int fd = atomic_load(&s_client_fd);
    if (!s_server || fd < 0) return ESP_ERR_INVALID_STATE;

    // Sensor updates arrive about 17 times a second. If the server's task is
    // busy, don't let them pile up behind it: the next update replaces this
    // one anyway.
    if (atomic_exchange(&s_send_waiting, true)) return ESP_ERR_TIMEOUT;

    const size_t len = strlen(text);
    send_job_t *job = malloc(sizeof(*job) + len + 1);
    if (!job) {
        atomic_store(&s_send_waiting, false);
        return ESP_ERR_NO_MEM;
    }
    job->fd = fd;
    job->len = len;
    memcpy(job->text, text, len + 1);

    const esp_err_t err = httpd_queue_work(s_server, send_job, job);
    if (err != ESP_OK) {
        free(job);
        atomic_store(&s_send_waiting, false);
    }
    return err;
}
