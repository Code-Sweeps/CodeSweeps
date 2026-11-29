#include "motion.h"

#include <stdio.h>
#include "esp_timer.h"
#include "freertos/FreeRTOS.h"
#include "freertos/semphr.h"
#include "freertos/task.h"

#define SENSOR_POLL_MS     66   // ~15 readings per second
#define STATUS_TIMEOUT_MS  50   // the 6-byte reply normally arrives in ~1 ms

static SemaphoreHandle_t s_lock;
static bool s_moving;
static int64_t s_stop_at_us;
static const char *s_expire_msg;
static volatile motion_telemetry_cb_t s_telemetry_cb;

void motion_drive(int left, int right, uint32_t duration_ms, const char *expire_msg) {
    xSemaphoreTake(s_lock, portMAX_DELAY);
    // The Roomba falls back to Passive after a cliff or wheel drop and then
    // ignores drive commands, so re-enter Safe at the start of each move.
    // Not on every update: Wi-Fi sends one every 200 ms.
    if (!s_moving) roomba_safe();
    roomba_drive_direct(left, right);
    s_moving = true;
    s_stop_at_us = esp_timer_get_time() + (int64_t)duration_ms * 1000;
    s_expire_msg = expire_msg;
    xSemaphoreGive(s_lock);
}

bool motion_stop(void) {
    xSemaphoreTake(s_lock, portMAX_DELAY);
    const bool was_moving = s_moving;
    roomba_stop();
    s_moving = false;
    xSemaphoreGive(s_lock);
    return was_moving;
}

void motion_set_telemetry_cb(motion_telemetry_cb_t cb) {
    s_telemetry_cb = cb;
}

static void motion_task(void *arg) {
    int64_t last_poll_us = 0;
    for (;;) {
        vTaskDelay(pdMS_TO_TICKS(10));

        // 1. End the move when its deadline passes.
        xSemaphoreTake(s_lock, portMAX_DELAY);
        const bool moving = s_moving;
        const bool expired = moving && esp_timer_get_time() >= s_stop_at_us;
        const char *msg = s_expire_msg;
        if (expired) {
            roomba_stop();
            s_moving = false;
        }
        xSemaphoreGive(s_lock);
        if (expired && msg) printf("stopped (%s)\n", msg);

        // 2. Read the sensors while moving, or while someone wants telemetry.
        const motion_telemetry_cb_t cb = s_telemetry_cb;
        if (!(moving && !expired) && !cb) continue;

        const int64_t now = esp_timer_get_time();
        if (now - last_poll_us < SENSOR_POLL_MS * 1000) continue;
        last_poll_us = now;

        roomba_status_t st;
        if (!roomba_read_status(&st, STATUS_TIMEOUT_MS)) continue;  // no RX wire: timer only

        if (cb) cb(&st);

        // 3. Safety stop. Done here rather than in the browser, because the
        //    browser only hears about a bump after a Wi-Fi round trip.
        const char *reason = NULL;
        if (st.bump_left)                        reason = "left bumper";
        else if (st.bump_right)                  reason = "right bumper";
        else if (st.mode == ROOMBA_MODE_PASSIVE) reason = "Roomba dropped to Passive: cliff or wheel drop";

        if (reason && motion_stop()) printf("stopped (%s)\n", reason);
    }
}

void motion_start(void) {
    s_lock = xSemaphoreCreateMutex();
    xTaskCreate(motion_task, "motion", 3072, NULL, 5, NULL);
}
