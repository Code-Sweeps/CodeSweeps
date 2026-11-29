#include "camera.h"

#include <stdio.h>
#include <sys/socket.h>
#include <unistd.h>
#include "esp_camera.h"
#include "esp_http_server.h"
#include "esp_psram.h"
#include "esp_timer.h"
#include "freertos/FreeRTOS.h"
#include "freertos/semphr.h"
#include "freertos/task.h"

// Pins for the OV2640 connector on the Freenove ESP32-S3 / ESP32-S3-EYE layout.
// The Roomba UART (GPIO 21/42) and the SD slot (GPIO 38-40) don't overlap these.
#define CAM_PIN_PWDN   -1
#define CAM_PIN_RESET  -1
#define CAM_PIN_XCLK   15
#define CAM_PIN_SIOD    4
#define CAM_PIN_SIOC    5
#define CAM_PIN_Y9     16
#define CAM_PIN_Y8     17
#define CAM_PIN_Y7     18
#define CAM_PIN_Y6     12
#define CAM_PIN_Y5     10
#define CAM_PIN_Y4      8
#define CAM_PIN_Y3      9
#define CAM_PIN_Y2     11
#define CAM_PIN_VSYNC   6
#define CAM_PIN_HREF    7
#define CAM_PIN_PCLK   13

#define TARGET_FPS      10
#define MAX_VIEWERS     3     // each frame is sent to every viewer
#define JPEG_QUALITY    12    // 0-63, lower is better quality and bigger frames

static httpd_handle_t s_server;
static bool s_running;

// Open /camera WebSockets. Guarded by s_viewers_lock.
static SemaphoreHandle_t s_viewers_lock;
static int s_viewers[MAX_VIEWERS] = {-1, -1, -1};

// The camera task waits on this until the server task has finished sending a frame.
static SemaphoreHandle_t s_frame_sent;

static volatile float s_fps;
static volatile size_t s_last_frame_bytes;

static int viewer_count(void) {
    int n = 0;
    xSemaphoreTake(s_viewers_lock, portMAX_DELAY);
    for (int i = 0; i < MAX_VIEWERS; i++) n += s_viewers[i] >= 0;
    xSemaphoreGive(s_viewers_lock);
    return n;
}

// ---- Sending frames -------------------------------------------------------

// Runs on the camera server's task, which owns its sockets.
static void send_frame_work(void *arg) {
    camera_fb_t *fb = arg;
    httpd_ws_frame_t frame = {
        .type = HTTPD_WS_TYPE_BINARY,
        .payload = fb->buf,
        .len = fb->len,
    };
    int fds[MAX_VIEWERS];
    xSemaphoreTake(s_viewers_lock, portMAX_DELAY);
    for (int i = 0; i < MAX_VIEWERS; i++) fds[i] = s_viewers[i];
    xSemaphoreGive(s_viewers_lock);

    for (int i = 0; i < MAX_VIEWERS; i++) {
        if (fds[i] >= 0) httpd_ws_send_frame_async(s_server, fds[i], &frame);
    }
    esp_camera_fb_return(fb);
    xSemaphoreGive(s_frame_sent);
}

static void camera_task(void *arg) {
    const int64_t frame_us = 1000000 / TARGET_FPS;
    int64_t next_us = esp_timer_get_time();
    int64_t window_start_us = next_us;
    int frames_in_window = 0;

    for (;;) {
        if (viewer_count() == 0) {  // nobody watching: don't use the radio
            s_fps = 0;
            vTaskDelay(pdMS_TO_TICKS(100));
            next_us = esp_timer_get_time();
            continue;
        }

        camera_fb_t *fb = esp_camera_fb_get();
        if (!fb) {
            vTaskDelay(pdMS_TO_TICKS(50));
            continue;
        }
        s_last_frame_bytes = fb->len;

        if (httpd_queue_work(s_server, send_frame_work, fb) != ESP_OK) {
            esp_camera_fb_return(fb);
        } else if (xSemaphoreTake(s_frame_sent, pdMS_TO_TICKS(2000)) != pdTRUE) {
            // A stuck viewer. The frame is returned when the send finishes.
            printf("camera: a viewer is very slow, skipping frames\n");
        }

        frames_in_window++;
        const int64_t now = esp_timer_get_time();
        if (now - window_start_us >= 1000000) {
            s_fps = frames_in_window * 1e6f / (float)(now - window_start_us);
            frames_in_window = 0;
            window_start_us = now;
        }

        // Pace to TARGET_FPS. If sending was slow, just carry on.
        next_us += frame_us;
        const int64_t wait_us = next_us - esp_timer_get_time();
        if (wait_us > 0) vTaskDelay(pdMS_TO_TICKS(wait_us / 1000));
        else next_us = esp_timer_get_time();
    }
}

// ---- HTTP handlers --------------------------------------------------------

static esp_err_t camera_ws_handler(httpd_req_t *req) {
    const int fd = httpd_req_to_sockfd(req);
    if (req->method == HTTP_GET) {
        bool added = false;
        xSemaphoreTake(s_viewers_lock, portMAX_DELAY);
        for (int i = 0; i < MAX_VIEWERS && !added; i++) {
            if (s_viewers[i] < 0) {
                s_viewers[i] = fd;
                added = true;
            }
        }
        xSemaphoreGive(s_viewers_lock);
        if (!added) {
            printf("camera: already %d viewers, refusing another\n", MAX_VIEWERS);
            return ESP_FAIL;  // closes the connection
        }
        printf("\ncamera: viewer connected (%d watching)\n", viewer_count());
        return ESP_OK;
    }
    // Viewers don't send anything we use. Read and drop it.
    httpd_ws_frame_t frame = {0};
    esp_err_t err = httpd_ws_recv_frame(req, &frame, 0);
    if (err != ESP_OK) return err;
    if (frame.len > 64) return ESP_FAIL;
    uint8_t buf[64];
    frame.payload = buf;
    return frame.len ? httpd_ws_recv_frame(req, &frame, frame.len) : ESP_OK;
}

static esp_err_t capture_handler(httpd_req_t *req) {
    camera_fb_t *fb = esp_camera_fb_get();
    if (!fb) {
        httpd_resp_send_err(req, HTTPD_500_INTERNAL_SERVER_ERROR, "no frame from camera");
        return ESP_FAIL;
    }
    httpd_resp_set_type(req, "image/jpeg");
    // Let a page served from the laptop read the pixels (canvas / TensorFlow.js).
    httpd_resp_set_hdr(req, "Access-Control-Allow-Origin", "*");
    httpd_resp_set_hdr(req, "Cache-Control", "no-store");
    const esp_err_t err = httpd_resp_send(req, (const char *)fb->buf, fb->len);
    esp_camera_fb_return(fb);
    return err;
}

static void on_close(httpd_handle_t hd, int fd) {
    bool was_viewer = false;
    xSemaphoreTake(s_viewers_lock, portMAX_DELAY);
    for (int i = 0; i < MAX_VIEWERS; i++) {
        if (s_viewers[i] == fd) {
            s_viewers[i] = -1;
            was_viewer = true;
        }
    }
    xSemaphoreGive(s_viewers_lock);
    if (was_viewer) printf("\ncamera: viewer disconnected (%d watching)\n", viewer_count());
    close(fd);
}

// ---- Start ----------------------------------------------------------------

esp_err_t camera_start(void) {
    const bool psram = esp_psram_is_initialized();
    const camera_config_t cfg = {
        .pin_pwdn = CAM_PIN_PWDN,
        .pin_reset = CAM_PIN_RESET,
        .pin_xclk = CAM_PIN_XCLK,
        .pin_sccb_sda = CAM_PIN_SIOD,
        .pin_sccb_scl = CAM_PIN_SIOC,
        .pin_d7 = CAM_PIN_Y9,
        .pin_d6 = CAM_PIN_Y8,
        .pin_d5 = CAM_PIN_Y7,
        .pin_d4 = CAM_PIN_Y6,
        .pin_d3 = CAM_PIN_Y5,
        .pin_d2 = CAM_PIN_Y4,
        .pin_d1 = CAM_PIN_Y3,
        .pin_d0 = CAM_PIN_Y2,
        .pin_vsync = CAM_PIN_VSYNC,
        .pin_href = CAM_PIN_HREF,
        .pin_pclk = CAM_PIN_PCLK,
        .xclk_freq_hz = 20000000,
        .ledc_timer = LEDC_TIMER_0,
        .ledc_channel = LEDC_CHANNEL_0,
        .pixel_format = PIXFORMAT_JPEG,
        .frame_size = FRAMESIZE_QVGA,  // 320x240: plenty for a 224x224 vision model
        .jpeg_quality = JPEG_QUALITY,
        // With PSRAM, two buffers so the camera fills one while the other is sent.
        .fb_count = psram ? 2 : 1,
        .fb_location = psram ? CAMERA_FB_IN_PSRAM : CAMERA_FB_IN_DRAM,
        .grab_mode = CAMERA_GRAB_LATEST,  // always the newest frame, never a backlog
    };

    esp_err_t err = esp_camera_init(&cfg);
    if (err != ESP_OK) {
        printf("camera: not found (%s). Check the ribbon cable is in and latched. "
               "Driving still works.\n", esp_err_to_name(err));
        return err;
    }

    s_viewers_lock = xSemaphoreCreateMutex();
    s_frame_sent = xSemaphoreCreateBinary();

    httpd_config_t hcfg = HTTPD_DEFAULT_CONFIG();
    hcfg.server_port = CAMERA_PORT;
    hcfg.ctrl_port = 32769;  // the robot link's server uses the default 32768
    hcfg.max_open_sockets = MAX_VIEWERS + 1;  // + one for /capture
    hcfg.close_fn = on_close;
    hcfg.lru_purge_enable = true;
    hcfg.send_wait_timeout = 1;  // seconds: don't let one slow viewer stall everyone for long

    err = httpd_start(&s_server, &hcfg);
    if (err != ESP_OK) {
        printf("camera: couldn't start the server on port %d (%s)\n", CAMERA_PORT, esp_err_to_name(err));
        return err;
    }
    const httpd_uri_t ws = {
        .uri = "/camera",
        .method = HTTP_GET,
        .handler = camera_ws_handler,
        .is_websocket = true,
    };
    const httpd_uri_t capture = {
        .uri = "/capture",
        .method = HTTP_GET,
        .handler = capture_handler,
    };
    httpd_register_uri_handler(s_server, &ws);
    httpd_register_uri_handler(s_server, &capture);

    // Below the motion task (5), so the wheels always come first.
    xTaskCreate(camera_task, "camera", 4096, NULL, 4, NULL);
    s_running = true;

    sensor_t *s = esp_camera_sensor_get();
    printf("camera: %s ready, 320x240 JPEG%s\n",
           s && s->id.PID == OV2640_PID ? "OV2640" : "sensor",
           psram ? "" : " (no PSRAM: one frame buffer, lower frame rate)");
    return ESP_OK;
}

void camera_print_status(void) {
    if (!s_running) {
        printf("camera: not running (not found at start-up)\n");
        return;
    }
    const int n = viewer_count();
    if (n == 0) {
        printf("camera: ready, nobody watching\n");
    } else {
        printf("camera: %d watching, %.1f fps, last frame %u bytes\n",
               n, s_fps, (unsigned)s_last_frame_bytes);
    }
}
