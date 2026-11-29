// Copy this file to secrets.h (same folder) and fill in the network the
// laptop is on: the hotspot or travel router. secrets.h is in .gitignore, so
// the password is never committed.
//
// The ESP32-S3 only uses 2.4 GHz. On an iPhone hotspot, turn on
// "Maximize Compatibility". Campus or school Wi-Fi usually won't work.
#pragma once

#define WIFI_SSID     "your-hotspot-name"
#define WIFI_PASSWORD "your-hotspot-password"   // "" for a network with no password
