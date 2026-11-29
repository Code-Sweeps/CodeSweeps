// Joins the Wi-Fi network named in secrets.h (the hotspot or travel router the
// laptop is on). Reconnects by itself if the link drops. Never blocks.
#pragma once

#include <stdbool.h>
#include <stddef.h>

// Start connecting in the background. Needs NVS (nvs_flash_init) first.
void wifi_start(void);

// True once the network has given the ESP32 an address.
bool wifi_connected(void);

// Writes "a.b.c.d" (or "" when not connected) into buf.
void wifi_ip(char *buf, size_t len);

// One line about the connection, for the console's `wifi` command.
void wifi_print_status(void);
