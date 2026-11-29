#include "wifi.h"

#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include "esp_event.h"
#include "esp_netif.h"
#include "esp_timer.h"
#include "esp_wifi.h"
#include "mdns.h"
#include "nvs.h"
#include "nvs_flash.h"

#define NVS_NAMESPACE  "wifi"
#define RETRY_DELAY_US (2 * 1000 * 1000)

static esp_netif_t *s_netif;
static esp_timer_handle_t s_retry_timer;
static char s_ssid[33];            // empty = no network saved
static volatile bool s_connected;
static volatile bool s_failure_reported;  // print the first failure only, not every retry

// ---- Saved network (NVS) -------------------------------------------------

static bool load_network(char *ssid, size_t ssid_len, char *pass, size_t pass_len) {
    nvs_handle_t h;
    if (nvs_open(NVS_NAMESPACE, NVS_READONLY, &h) != ESP_OK) return false;
    const bool ok = nvs_get_str(h, "ssid", ssid, &ssid_len) == ESP_OK &&
                    nvs_get_str(h, "pass", pass, &pass_len) == ESP_OK;
    nvs_close(h);
    return ok;
}

static esp_err_t save_network(const char *ssid, const char *pass) {
    nvs_handle_t h;
    esp_err_t err = nvs_open(NVS_NAMESPACE, NVS_READWRITE, &h);
    if (err != ESP_OK) return err;
    err = nvs_set_str(h, "ssid", ssid);
    if (err == ESP_OK) err = nvs_set_str(h, "pass", pass);
    if (err == ESP_OK) err = nvs_commit(h);
    nvs_close(h);
    return err;
}

// ---- Connecting -----------------------------------------------------------

static void connect_to(const char *ssid, const char *pass) {
    wifi_config_t cfg = {0};
    strlcpy((char *)cfg.sta.ssid, ssid, sizeof(cfg.sta.ssid));
    strlcpy((char *)cfg.sta.password, pass, sizeof(cfg.sta.password));
    cfg.sta.threshold.authmode = pass[0] ? WIFI_AUTH_WPA2_PSK : WIFI_AUTH_OPEN;
    cfg.sta.sae_pwe_h2e = WPA3_SAE_PWE_BOTH;  // phone hotspots often use WPA2/WPA3

    strlcpy(s_ssid, ssid, sizeof(s_ssid));
    s_failure_reported = false;
    s_connected = false;
    esp_timer_stop(s_retry_timer);
    esp_wifi_disconnect();
    esp_wifi_set_config(WIFI_IF_STA, &cfg);
    esp_wifi_connect();
}

static void retry(void *arg) {
    if (s_ssid[0] && !s_connected) esp_wifi_connect();
}

static const char *reason_hint(uint8_t reason) {
    switch (reason) {
        case WIFI_REASON_NO_AP_FOUND:
        case WIFI_REASON_NO_AP_FOUND_W_COMPATIBLE_SECURITY:
        case WIFI_REASON_NO_AP_FOUND_IN_AUTHMODE_THRESHOLD:
            return "network not found: check the name, and that it's 2.4 GHz "
                   "(iPhone hotspot: turn on Maximize Compatibility)";
        case WIFI_REASON_AUTH_FAIL:
        case WIFI_REASON_4WAY_HANDSHAKE_TIMEOUT:
        case WIFI_REASON_HANDSHAKE_TIMEOUT:
            return "wrong password?";
        default:
            return "will keep retrying";
    }
}

static void on_event(void *arg, esp_event_base_t base, int32_t id, void *data) {
    if (base == WIFI_EVENT && id == WIFI_EVENT_STA_START) {
        if (s_ssid[0]) esp_wifi_connect();
    } else if (base == WIFI_EVENT && id == WIFI_EVENT_STA_DISCONNECTED) {
        const wifi_event_sta_disconnected_t *e = data;
        const bool was_connected = s_connected;
        s_connected = false;
        // ASSOC_LEAVE is our own esp_wifi_disconnect(): switching networks
        // (connect_to has already started the new connection) or forgetting.
        if (!s_ssid[0] || e->reason == WIFI_REASON_ASSOC_LEAVE) return;
        if (was_connected) {
            printf("\nwifi: lost \"%s\", reconnecting\n", s_ssid);
        } else if (!s_failure_reported) {
            printf("\nwifi: can't join \"%s\" (reason %d: %s)\n", s_ssid, e->reason, reason_hint(e->reason));
            s_failure_reported = true;
        }
        esp_timer_stop(s_retry_timer);
        esp_timer_start_once(s_retry_timer, RETRY_DELAY_US);
    } else if (base == IP_EVENT && id == IP_EVENT_STA_GOT_IP) {
        const ip_event_got_ip_t *e = data;
        s_connected = true;
        s_failure_reported = false;
        printf("\nwifi: connected to \"%s\", ip " IPSTR "\n"
               "      robot link: ws://" WIFI_HOSTNAME ".local/ws   test page: http://" WIFI_HOSTNAME ".local/\n",
               s_ssid, IP2STR(&e->ip_info.ip));
    }
}

// ---- Public API -----------------------------------------------------------

esp_err_t wifi_start(void) {
    esp_err_t err = nvs_flash_init();
    if (err == ESP_ERR_NVS_NO_FREE_PAGES || err == ESP_ERR_NVS_NEW_VERSION_FOUND) {
        ESP_ERROR_CHECK(nvs_flash_erase());
        err = nvs_flash_init();
    }
    if (err != ESP_OK) return err;

    ESP_ERROR_CHECK(esp_netif_init());
    ESP_ERROR_CHECK(esp_event_loop_create_default());
    s_netif = esp_netif_create_default_wifi_sta();
    esp_netif_set_hostname(s_netif, WIFI_HOSTNAME);

    const wifi_init_config_t init = WIFI_INIT_CONFIG_DEFAULT();
    ESP_ERROR_CHECK(esp_wifi_init(&init));
    ESP_ERROR_CHECK(esp_wifi_set_storage(WIFI_STORAGE_RAM));  // we keep the network in our own NVS keys
    ESP_ERROR_CHECK(esp_event_handler_register(WIFI_EVENT, ESP_EVENT_ANY_ID, on_event, NULL));
    ESP_ERROR_CHECK(esp_event_handler_register(IP_EVENT, IP_EVENT_STA_GOT_IP, on_event, NULL));

    const esp_timer_create_args_t timer = {.callback = retry, .name = "wifi_retry"};
    ESP_ERROR_CHECK(esp_timer_create(&timer, &s_retry_timer));

    ESP_ERROR_CHECK(esp_wifi_set_mode(WIFI_MODE_STA));
    ESP_ERROR_CHECK(esp_wifi_start());
    // Power saving adds ~100 ms or more to every command. The robot needs to stop on time.
    esp_wifi_set_ps(WIFI_PS_NONE);

    ESP_ERROR_CHECK(mdns_init());
    mdns_hostname_set(WIFI_HOSTNAME);
    mdns_instance_name_set("Roomba bridge");
    mdns_service_add(NULL, "_http", "_tcp", 80, NULL, 0);

    char ssid[33], pass[65];
    if (load_network(ssid, sizeof(ssid), pass, sizeof(pass))) {
        printf("wifi: joining saved network \"%s\"\n", ssid);
        connect_to(ssid, pass);
    } else {
        printf("wifi: no network saved yet. Type: wifi <name> <password>\n");
    }
    return ESP_OK;
}

esp_err_t wifi_set_network(const char *ssid, const char *password) {
    const size_t ssid_len = strlen(ssid), pass_len = strlen(password);
    if (ssid_len < 1 || ssid_len > 32) return ESP_ERR_INVALID_ARG;
    if (pass_len != 0 && (pass_len < 8 || pass_len > 63)) return ESP_ERR_INVALID_ARG;

    const esp_err_t err = save_network(ssid, password);
    if (err != ESP_OK) return err;
    connect_to(ssid, password);
    return ESP_OK;
}

esp_err_t wifi_forget(void) {
    s_ssid[0] = '\0';
    esp_timer_stop(s_retry_timer);
    esp_wifi_disconnect();

    nvs_handle_t h;
    esp_err_t err = nvs_open(NVS_NAMESPACE, NVS_READWRITE, &h);
    if (err != ESP_OK) return err;
    nvs_erase_all(h);
    err = nvs_commit(h);
    nvs_close(h);
    return err;
}

void wifi_print_status(void) {
    if (!s_ssid[0]) {
        printf("wifi: no network saved. Type: wifi <name> <password>\n");
        return;
    }
    esp_netif_ip_info_t ip;
    if (s_connected && esp_netif_get_ip_info(s_netif, &ip) == ESP_OK) {
        wifi_ap_record_t ap;
        const int rssi = esp_wifi_sta_get_ap_info(&ap) == ESP_OK ? ap.rssi : 0;
        printf("wifi: connected to \"%s\" (signal %d dBm), ip " IPSTR ", also " WIFI_HOSTNAME ".local\n",
               s_ssid, rssi, IP2STR(&ip.ip));
    } else {
        printf("wifi: trying to join \"%s\" (not connected yet)\n", s_ssid);
    }
}

static const char *auth_name(wifi_auth_mode_t a) {
    switch (a) {
        case WIFI_AUTH_OPEN:          return "open";
        case WIFI_AUTH_WEP:           return "WEP";
        case WIFI_AUTH_WPA_PSK:       return "WPA";
        case WIFI_AUTH_WPA2_PSK:      return "WPA2";
        case WIFI_AUTH_WPA_WPA2_PSK:  return "WPA/WPA2";
        case WIFI_AUTH_WPA3_PSK:      return "WPA3";
        case WIFI_AUTH_WPA2_WPA3_PSK: return "WPA2/WPA3";
        case WIFI_AUTH_WPA2_ENTERPRISE:
        case WIFI_AUTH_WPA3_ENTERPRISE:
        case WIFI_AUTH_WPA2_WPA3_ENTERPRISE:
            return "enterprise (won't work)";
        default:                      return "other";
    }
}

// Print a name with anything that isn't plain ASCII shown as \xNN, so a curly
// apostrophe (\xe2\x80\x99) can't hide behind a straight one.
static void print_ssid(const uint8_t *ssid) {
    putchar('"');
    for (const uint8_t *p = ssid; *p; p++) {
        if (*p >= 0x20 && *p < 0x7f) putchar(*p);
        else printf("\\x%02x", *p);
    }
    putchar('"');
}

void wifi_scan(void) {
    // A scan can't run while a connection attempt is in progress, so pause retrying.
    esp_timer_stop(s_retry_timer);
    if (!s_connected) esp_wifi_disconnect();

    printf("scanning...\n");
    esp_err_t err = esp_wifi_scan_start(NULL, true);  // blocks for ~2 s
    uint16_t n = 0;
    wifi_ap_record_t *aps = NULL;
    if (err == ESP_OK) {
        esp_wifi_scan_get_ap_num(&n);
        aps = calloc(n ? n : 1, sizeof(*aps));
        if (aps) esp_wifi_scan_get_ap_records(&n, aps);
        else esp_wifi_clear_ap_list();
    }

    if (err != ESP_OK) {
        printf("scan failed: %s\n", esp_err_to_name(err));
    } else if (!aps || n == 0) {
        printf("no networks found. The ESP32 only sees 2.4 GHz.\n");
    } else {
        printf("%d networks (strongest first):\n", n);
        for (int i = 0; i < n; i++) {
            printf("  %4d dBm  ch %2d  %-10s ", aps[i].rssi, aps[i].primary, auth_name(aps[i].authmode));
            if (aps[i].ssid[0]) print_ssid(aps[i].ssid);
            else printf("(hidden)");
            if (s_ssid[0] && strcmp((const char *)aps[i].ssid, s_ssid) == 0) printf("   <- saved network");
            putchar('\n');
        }
    }
    free(aps);

    if (s_ssid[0] && !s_connected) esp_wifi_connect();  // resume
}
