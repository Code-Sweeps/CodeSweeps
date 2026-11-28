# firmware: ESP32 firmware (WS6)

Owned by **WS6 ESP32 firmware** (`stream:firmware`). In the diagram: the ESP32, and step R5 (serial
commands out, bumps and encoders back).

| Task                             | Issue | Goes here                                                               |
| -------------------------------- | ----- | ----------------------------------------------------------------------- |
| WS0-2 Scaffold                   | #3    | `platformio.ini` (`esp32dev` and `native`), `include/secrets.example.h` |
| WS6-1 Wi-Fi and WebSocket server | #19   | `src/net.cpp`, `lib/protocol/`                                          |
| WS6-2 Open Interface driver      | #20   | `src/roomba.cpp`, `lib/oi/`                                             |
| WS6-3 Sensor stream              | #21   | `src/sensors.cpp`, `lib/oi/stream.*`                                    |
| WS6-4 Watchdog                   | #22   | `lib/watchdog/`                                                         |

- **Receives:** commands from the web app's robot link (`web/src/robot/`, WS5-2) on `ws://<esp32-ip>:81`.
- **Sends:** Open Interface bytes to the Roomba on UART2 (115200 8N1), and sensor updates back.
- Logic lives in `lib/` as plain C++ so it can be tested on a computer (`pio test -e native`);
  `src/` holds the Arduino glue.
