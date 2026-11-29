#include "board_io.h"

#include "driver/gpio.h"
#include "esp_attr.h"
#include "esp_timer.h"
#include "freertos/FreeRTOS.h"
#include "freertos/queue.h"
#include "freertos/task.h"

#define BUTTON_GPIO   GPIO_NUM_0
#define LED_GPIO      GPIO_NUM_2
#define DEBOUNCE_US   (50 * 1000)

static QueueHandle_t s_presses;
static board_button_cb_t s_on_press;

static void IRAM_ATTR button_isr(void *arg) {
    static int64_t last_us;
    const int64_t now = esp_timer_get_time();
    if (now - last_us < DEBOUNCE_US) return;  // contact bounce
    last_us = now;
    BaseType_t woken = pdFALSE;
    xQueueSendFromISR(s_presses, &now, &woken);
    if (woken) portYIELD_FROM_ISR();
}

static void board_io_task(void *arg) {
    int64_t pressed_at_us;
    for (;;) {
        if (xQueueReceive(s_presses, &pressed_at_us, portMAX_DELAY) == pdTRUE && s_on_press) {
            s_on_press(pressed_at_us);
        }
    }
}

void board_led_set(bool on) {
    gpio_set_level(LED_GPIO, on);
}

void board_io_start(board_button_cb_t on_press) {
    s_on_press = on_press;
    s_presses = xQueueCreate(8, sizeof(int64_t));

    const gpio_config_t led = {
        .pin_bit_mask = 1ULL << LED_GPIO,
        .mode = GPIO_MODE_OUTPUT,
    };
    gpio_config(&led);
    board_led_set(false);

    const gpio_config_t button = {
        .pin_bit_mask = 1ULL << BUTTON_GPIO,
        .mode = GPIO_MODE_INPUT,
        .pull_up_en = GPIO_PULLUP_ENABLE,  // the board has one too; pressed = low
        .intr_type = GPIO_INTR_NEGEDGE,
    };
    gpio_config(&button);
    gpio_install_isr_service(0);
    gpio_isr_handler_add(BUTTON_GPIO, button_isr, NULL);

    xTaskCreate(board_io_task, "board_io", 3072, NULL, 5, NULL);
}
