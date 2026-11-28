// ESP32-S3 -> Roomba 650 bring-up firmware.
//
// Type commands into the USB serial console (pio device monitor) to drive the
// Roomba. Every move is timed and stops on its own, and the robot also stops
// if a bumper is hit.
//
// Wiring (ESP32 -> Roomba mini-DIN):
//   GPIO 17 (TX) -> pin 3 (RXD into Roomba)
//   GPIO 18 (RX) <- pin 4 (TXD out of Roomba)  ** 5 V signal: use a divider **
//   GND          -> pin 6 (GND)

#include <Arduino.h>
#include "Roomba.h"

constexpr int ROOMBA_TX_PIN = 17;
constexpr int ROOMBA_RX_PIN = 18;

constexpr int16_t  DEFAULT_SPEED   = 150;   // mm/s, slow enough for a classroom
constexpr uint32_t DEFAULT_MOVE_MS = 1000;
constexpr float    DEFAULT_TURN_DEG = 90;
constexpr uint32_t BUMP_POLL_MS    = 100;

Roomba roomba(Serial1);

int16_t  speed = DEFAULT_SPEED;
bool     moving = false;
uint32_t stopAtMs = 0;
uint32_t lastPollMs = 0;

const char *modeName(Roomba::Mode m) {
  switch (m) {
    case Roomba::OFF:     return "off";
    case Roomba::PASSIVE: return "passive";
    case Roomba::SAFE:    return "safe";
    case Roomba::FULL:    return "full";
    default:              return "unknown";
  }
}

void printHelp() {
  Serial.println();
  Serial.println("Roomba commands:");
  Serial.println("  init         start the OI and enter Safe mode (run this first)");
  Serial.println("  f [ms]       drive forward  (default 1000 ms)");
  Serial.println("  b [ms]       drive backward (default 1000 ms)");
  Serial.println("  l [deg]      turn left in place  (default 90)");
  Serial.println("  r [deg]      turn right in place (default 90)");
  Serial.println("  s            stop");
  Serial.println("  speed <n>    set speed in mm/s, 1-500 (now " + String(speed) + ")");
  Serial.println("  beep         play a beep");
  Serial.println("  status       show OI mode, bumpers and wheel drops");
  Serial.println("  help         show this list");
  Serial.println();
}

void stopMoving(const char *reason) {
  roomba.stop();
  if (moving) {
    Serial.printf("stopped (%s)\n", reason);
  }
  moving = false;
}

// Start a timed move. The Roomba falls back to Passive mode after a cliff or
// wheel drop and then ignores drive commands, so re-enter Safe first.
void startMove(int16_t left, int16_t right, uint32_t durationMs) {
  roomba.safe();
  roomba.driveDirect(left, right);
  moving = true;
  stopAtMs = millis() + durationMs;
  lastPollMs = millis();
}

void printStatus() {
  Roomba::Status st = roomba.readStatus();
  if (!st.ok) {
    Serial.println("no reply from Roomba (check it is awake, and the RX wire on GPIO 18)");
    return;
  }
  Serial.printf("mode=%s bumpL=%d bumpR=%d dropL=%d dropR=%d\n",
                modeName(st.mode), st.bumpLeft, st.bumpRight,
                st.wheelDropLeft, st.wheelDropRight);
}

void handleCommand(String line) {
  line.trim();
  if (line.isEmpty()) return;

  const int space = line.indexOf(' ');
  String cmd = (space < 0 ? line : line.substring(0, space));
  String arg = (space < 0 ? String() : line.substring(space + 1));
  cmd.toLowerCase();
  arg.trim();
  const bool hasArg = !arg.isEmpty();

  if (cmd == "init") {
    roomba.startSafe();
    roomba.beep();
    Serial.println("sent Start + Safe");
    printStatus();
  } else if (cmd == "f") {
    const uint32_t ms = hasArg ? arg.toInt() : DEFAULT_MOVE_MS;
    Serial.printf("forward %d mm/s for %lu ms\n", speed, ms);
    startMove(speed, speed, ms);
  } else if (cmd == "b") {
    const uint32_t ms = hasArg ? arg.toInt() : DEFAULT_MOVE_MS;
    Serial.printf("backward %d mm/s for %lu ms\n", speed, ms);
    startMove(-speed, -speed, ms);
  } else if (cmd == "l" || cmd == "r") {
    const float deg = hasArg ? arg.toFloat() : DEFAULT_TURN_DEG;
    const uint32_t ms = Roomba::spinTimeMs(deg, speed);
    Serial.printf("turn %s %.0f deg (%lu ms)\n", cmd == "l" ? "left" : "right", deg, ms);
    if (cmd == "l") startMove(-speed, speed, ms);
    else            startMove(speed, -speed, ms);
  } else if (cmd == "s" || cmd == "stop") {
    roomba.stop();
    moving = false;
    Serial.println("stopped");
  } else if (cmd == "speed") {
    const long n = arg.toInt();
    if (n < 1 || n > Roomba::MAX_SPEED) {
      Serial.println("speed must be 1-500 mm/s");
    } else {
      speed = n;
      Serial.printf("speed = %d mm/s\n", speed);
    }
  } else if (cmd == "beep") {
    roomba.beep();
  } else if (cmd == "status") {
    printStatus();
  } else if (cmd == "help" || cmd == "?") {
    printHelp();
  } else {
    Serial.println("unknown command: " + cmd + " (type help)");
  }
}

void setup() {
  Serial.begin(115200);
  roomba.begin(ROOMBA_RX_PIN, ROOMBA_TX_PIN);

  // Give the USB console a moment to connect so the banner is not lost.
  const uint32_t t0 = millis();
  while (!Serial && millis() - t0 < 2000) delay(10);

  Serial.println("\nESP32 Roomba bridge ready.");
  Serial.println("Wake the Roomba (press CLEAN once so the lights come on), then type: init");
  printHelp();
}

void loop() {
  // Read one console line at a time.
  static String buf;
  while (Serial.available()) {
    const char c = Serial.read();
    if (c == '\n' || c == '\r') {
      handleCommand(buf);
      buf = "";
    } else if (buf.length() < 64) {
      buf += c;
    }
  }

  if (!moving) return;

  // Timed moves stop on their own.
  if ((int32_t)(millis() - stopAtMs) >= 0) {
    stopMoving("done");
    return;
  }

  // While moving, stop if a bumper is hit or the Roomba left Safe mode.
  if (millis() - lastPollMs >= BUMP_POLL_MS) {
    lastPollMs = millis();
    Roomba::Status st = roomba.readStatus();
    if (!st.ok) return;  // no RX wire yet: rely on the timer alone
    if (st.bumpLeft || st.bumpRight) {
      stopMoving(st.bumpLeft ? "left bumper" : "right bumper");
    } else if (st.mode == Roomba::PASSIVE) {
      stopMoving("Roomba dropped to Passive: cliff or wheel drop");
    }
  }
}
