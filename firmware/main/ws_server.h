// WebSocket server for the smartboard tab: ws://<robot address>:81
//
// One client at a time. When a new one connects, the old one is closed, so
// reloading the tab takes control back instead of being locked out by its own
// stale connection.
#pragma once

#include <stddef.h>
#include "esp_err.h"

#define WS_SERVER_PORT 81

typedef struct {
    void (*on_connect)(void);                         // a tab took control
    void (*on_text)(const char *text, size_t len);    // a text message (not NUL-terminated)
    void (*on_disconnect)(void);                      // the controlling tab went away
} ws_server_callbacks_t;

// Callbacks run on the HTTP server's task; keep them short.
esp_err_t ws_server_start(const ws_server_callbacks_t *callbacks);

// Queue a text message to the connected tab, if there is one. Safe to call
// from any task. For sensor updates (WS6-3): only one message waits at a
// time, so if the last one hasn't gone out yet this one is dropped.
esp_err_t ws_server_send_text(const char *text);
