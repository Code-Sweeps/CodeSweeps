// Wi-Fi station: joins the network saved with the `wifi` console command,
// keeps retrying if it drops, and announces itself as roomba.local (mDNS).
#pragma once

#include <stdbool.h>
#include "esp_err.h"

#define WIFI_HOSTNAME "roomba"   // reachable as roomba.local

// Start Wi-Fi. Connects right away if a network was saved before.
esp_err_t wifi_start(void);

// Save a network to flash and connect to it. `password` may be "" for an open
// network. Returns ESP_ERR_INVALID_ARG if the name or password is the wrong length.
esp_err_t wifi_set_network(const char *ssid, const char *password);

// Forget the saved network and disconnect.
esp_err_t wifi_forget(void);

// Print the saved network, connection state and IP address.
void wifi_print_status(void);

// List the networks the ESP32 can see right now, with their exact names.
void wifi_scan(void);
