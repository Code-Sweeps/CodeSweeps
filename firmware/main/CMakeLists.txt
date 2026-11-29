idf_component_register(SRCS "main.c" "roomba.c" "motion.c" "link.c" "wifi.c" "ws_server.c" "board_io.c"
                       INCLUDE_DIRS "."
                       EMBED_TXTFILES "test_page.html"
                       PRIV_REQUIRES console driver esp_timer esp_wifi esp_netif
                                     esp_event nvs_flash esp_http_server json)
