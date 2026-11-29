idf_component_register(SRCS "main.c" "roomba.c" "motion.c" "wifi.c" "ws_server.c"
                       INCLUDE_DIRS "."
                       PRIV_REQUIRES console driver esp_timer esp_wifi esp_netif
                                     esp_event nvs_flash esp_http_server json)
