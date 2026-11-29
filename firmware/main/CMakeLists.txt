# The Wi-Fi name and password live in main/secrets.h, which is not committed.
if(NOT EXISTS "${CMAKE_CURRENT_LIST_DIR}/secrets.h")
    message(FATAL_ERROR
        "main/secrets.h is missing. Copy main/secrets.example.h to main/secrets.h "
        "and put in the hotspot's name and password.")
endif()

idf_component_register(SRCS "main.c" "roomba.c" "oi.c" "stream.c" "protocol.c" "link.c" "watchdog.c" "wifi.c" "ws_server.c"
                       INCLUDE_DIRS ".")
