#include "wifi.h"

#include <stdio.h>
#include <string.h>
#include "esp_event.h"
#include "esp_netif.h"
#include "esp_wifi.h"
#include "secrets.h"
#include "ws_server.h"

// Shows up in the hotspot's list of connected devices.
#define HOSTNAME "roomba"

static esp_netif_t *s_netif;
static volatile bool s_connected;
static volatile uint8_t s_last_reason;

static const char *reason_hint(uint8_t reason) {
    switch (reason) {
        case WIFI_REASON_NO_AP_FOUND:
            return "network not found: check WIFI_SSID, and that the hotspot uses 2.4 GHz "
                   "(iPhone: turn on Maximize Compatibility)";
        case WIFI_REASON_AUTH_FAIL:
        case WIFI_REASON_4WAY_HANDSHAKE_TIMEOUT:
        case WIFI_REASON_HANDSHAKE_TIMEOUT:
            return "wrong password? check WIFI_PASSWORD";
        default:
            return "retrying";
    }
}

static void on_event(void *arg, esp_event_base_t base, int32_t id, void *data) {
    if (base == WIFI_EVENT && id == WIFI_EVENT_STA_START) {
        esp_wifi_connect();
    } else if (base == WIFI_EVENT && id == WIFI_EVENT_STA_DISCONNECTED) {
        const wifi_event_sta_disconnected_t *e = data;
        const bool was_connected = s_connected;
        s_connected = false;
        // Print once per change of reason, not on every retry.
        if (was_connected || e->reason != s_last_reason) {
            printf("wifi: disconnected from \"%s\" (reason %d, %s)\n", WIFI_SSID, e->reason,
                   reason_hint(e->reason));
        }
        s_last_reason = e->reason;
        // Asks the driver to try again; returns at once, so nothing blocks.
        esp_wifi_connect();
    } else if (base == IP_EVENT && id == IP_EVENT_STA_GOT_IP) {
        const ip_event_got_ip_t *e = data;
        s_connected = true;
        s_last_reason = 0;
        printf("wifi: connected to \"%s\". Robot address: ws://" IPSTR ":%d\n", WIFI_SSID,
               IP2STR(&e->ip_info.ip), WS_SERVER_PORT);
    }
}

void wifi_start(void) {
    ESP_ERROR_CHECK(esp_netif_init());
    ESP_ERROR_CHECK(esp_event_loop_create_default());
    s_netif = esp_netif_create_default_wifi_sta();
    ESP_ERROR_CHECK(esp_netif_set_hostname(s_netif, HOSTNAME));

    const wifi_init_config_t init = WIFI_INIT_CONFIG_DEFAULT();
    ESP_ERROR_CHECK(esp_wifi_init(&init));
    ESP_ERROR_CHECK(esp_event_handler_register(WIFI_EVENT, ESP_EVENT_ANY_ID, on_event, NULL));
    ESP_ERROR_CHECK(esp_event_handler_register(IP_EVENT, IP_EVENT_STA_GOT_IP, on_event, NULL));

    wifi_config_t cfg = {0};
    strncpy((char *)cfg.sta.ssid, WIFI_SSID, sizeof(cfg.sta.ssid));
    strncpy((char *)cfg.sta.password, WIFI_PASSWORD, sizeof(cfg.sta.password));
    // WPA2 or better, unless the network has no password at all.
    cfg.sta.threshold.authmode = WIFI_PASSWORD[0] ? WIFI_AUTH_WPA2_PSK : WIFI_AUTH_OPEN;
    cfg.sta.sae_pwe_h2e = WPA3_SAE_PWE_BOTH;  // also join WPA3 hotspots

    ESP_ERROR_CHECK(esp_wifi_set_mode(WIFI_MODE_STA));
    ESP_ERROR_CHECK(esp_wifi_set_config(WIFI_IF_STA, &cfg));
    // Saved credentials would hide a changed secrets.h, so keep them in RAM only.
    ESP_ERROR_CHECK(esp_wifi_set_storage(WIFI_STORAGE_RAM));
    ESP_ERROR_CHECK(esp_wifi_start());
    // Power save makes the radio doze between beacons, which can hold a drive
    // command for 100-300 ms. The watchdog allows 500 ms, so keep it awake.
    ESP_ERROR_CHECK(esp_wifi_set_ps(WIFI_PS_NONE));

    printf("wifi: joining \"%s\"...\n", WIFI_SSID);
}

bool wifi_connected(void) {
    return s_connected;
}

void wifi_ip(char *buf, size_t len) {
    esp_netif_ip_info_t info;
    if (!s_connected || !s_netif || esp_netif_get_ip_info(s_netif, &info) != ESP_OK) {
        if (len) buf[0] = '\0';
        return;
    }
    snprintf(buf, len, IPSTR, IP2STR(&info.ip));
}

void wifi_print_status(void) {
    if (!s_connected) {
        printf("wifi: not connected to \"%s\" yet (%s)\n", WIFI_SSID,
               s_last_reason ? reason_hint(s_last_reason) : "connecting");
        return;
    }
    char ip[16];
    wifi_ip(ip, sizeof(ip));
    wifi_ap_record_t ap;
    const int rssi = esp_wifi_sta_get_ap_info(&ap) == ESP_OK ? ap.rssi : 0;
    printf("wifi: connected to \"%s\", signal %d dBm. Robot address: ws://%s:%d\n", WIFI_SSID, rssi, ip,
           WS_SERVER_PORT);
}
