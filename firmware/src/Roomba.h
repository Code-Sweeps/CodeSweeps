// Small driver for the iRobot Roomba 600 Open Interface (OI) over UART.
// Reference: iRobot Roomba 600 Open Interface Spec.
#pragma once

#include <Arduino.h>

class Roomba {
public:
  // OI modes, as reported by sensor packet 35.
  enum Mode : uint8_t { OFF = 0, PASSIVE = 1, SAFE = 2, FULL = 3, UNKNOWN = 0xFF };

  struct Status {
    bool ok;            // false if the Roomba did not answer
    Mode mode;
    bool bumpLeft;
    bool bumpRight;
    bool wheelDropLeft;
    bool wheelDropRight;
  };

  // Distance between the two drive wheels, used to estimate turn times.
  static constexpr float WHEEL_BASE_MM = 235.0f;
  static constexpr int16_t MAX_SPEED = 500;  // mm/s, OI limit

  explicit Roomba(HardwareSerial &port) : port_(port) {}

  // Open the UART. 115200 8N1 is the Roomba 600 default.
  void begin(int rxPin, int txPin, uint32_t baud = 115200);

  // Send Start (128) then Safe (131). Safe mode keeps cliff and wheel-drop
  // protection on. Call this after the Roomba is awake.
  void startSafe();

  // Re-enter Safe mode. The Roomba drops to Passive after a cliff or wheel
  // drop, and ignores drive commands until told to go back to Safe.
  void safe();

  // Drive each wheel at its own speed in mm/s (-500..500). Positive is forward.
  void driveDirect(int16_t leftMmS, int16_t rightMmS);

  void forward(int16_t speed)  { driveDirect(speed, speed); }
  void backward(int16_t speed) { driveDirect(-speed, -speed); }
  void spinLeft(int16_t speed) { driveDirect(-speed, speed); }  // counter-clockwise, in place
  void spinRight(int16_t speed){ driveDirect(speed, -speed); }  // clockwise, in place
  void stop()                  { driveDirect(0, 0); }

  // How long to spin in place at `speed` mm/s to turn `degrees`. Time-based,
  // so expect a few degrees of error depending on floor and battery.
  static uint32_t spinTimeMs(float degrees, int16_t speed);

  // Short beep through the Roomba speaker. Handy for checking TX wiring
  // without moving the robot.
  void beep();

  // Ask for bumpers, wheel drops and OI mode. Checks RX wiring.
  Status readStatus(uint32_t timeoutMs = 100);

private:
  HardwareSerial &port_;

  void send(const uint8_t *bytes, size_t len);
  void send(uint8_t b) { send(&b, 1); }
};
