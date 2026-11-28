#include "Roomba.h"

namespace {
// Opcodes from the Roomba 600 OI spec.
constexpr uint8_t OP_START        = 128;
constexpr uint8_t OP_SAFE         = 131;
constexpr uint8_t OP_SONG         = 140;
constexpr uint8_t OP_PLAY         = 141;
constexpr uint8_t OP_DRIVE_DIRECT = 145;
constexpr uint8_t OP_QUERY_LIST   = 149;

// Sensor packet IDs.
constexpr uint8_t PKT_BUMPS_WHEELDROPS = 7;   // 1 byte
constexpr uint8_t PKT_OI_MODE          = 35;  // 1 byte

constexpr uint8_t BEEP_SONG = 0;

// The spec asks for a short pause after a mode change before the next command.
constexpr uint32_t MODE_CHANGE_DELAY_MS = 20;
}  // namespace

void Roomba::begin(int rxPin, int txPin, uint32_t baud) {
  port_.begin(baud, SERIAL_8N1, rxPin, txPin);
}

void Roomba::send(const uint8_t *bytes, size_t len) {
  port_.write(bytes, len);
  port_.flush();  // wait until the bytes are on the wire
}

void Roomba::startSafe() {
  send(OP_START);
  delay(MODE_CHANGE_DELAY_MS);
  safe();

  // Store a one-note song in slot 0 for beep(): note 72 (C5), 16/64 s long.
  const uint8_t song[] = {OP_SONG, BEEP_SONG, 1, 72, 16};
  send(song, sizeof(song));
}

void Roomba::safe() {
  send(OP_SAFE);
  delay(MODE_CHANGE_DELAY_MS);
}

void Roomba::driveDirect(int16_t leftMmS, int16_t rightMmS) {
  leftMmS  = constrain(leftMmS,  -MAX_SPEED, MAX_SPEED);
  rightMmS = constrain(rightMmS, -MAX_SPEED, MAX_SPEED);

  // Drive Direct: [145][right hi][right lo][left hi][left lo], signed 16-bit
  // big-endian. Note the RIGHT wheel comes first.
  const uint8_t cmd[] = {
      OP_DRIVE_DIRECT,
      static_cast<uint8_t>((rightMmS >> 8) & 0xFF),
      static_cast<uint8_t>(rightMmS & 0xFF),
      static_cast<uint8_t>((leftMmS >> 8) & 0xFF),
      static_cast<uint8_t>(leftMmS & 0xFF),
  };
  send(cmd, sizeof(cmd));
}

uint32_t Roomba::spinTimeMs(float degrees, int16_t speed) {
  if (speed <= 0) return 0;
  // Spinning in place, each wheel travels an arc of radius WHEEL_BASE/2.
  const float arcMm = fabsf(degrees) * (PI / 180.0f) * (WHEEL_BASE_MM / 2.0f);
  return static_cast<uint32_t>(arcMm / speed * 1000.0f);
}

void Roomba::beep() {
  const uint8_t cmd[] = {OP_PLAY, BEEP_SONG};
  send(cmd, sizeof(cmd));
}

Roomba::Status Roomba::readStatus(uint32_t timeoutMs) {
  Status s{false, UNKNOWN, false, false, false, false};

  while (port_.available()) port_.read();  // drop any stale bytes

  const uint8_t cmd[] = {OP_QUERY_LIST, 2, PKT_BUMPS_WHEELDROPS, PKT_OI_MODE};
  send(cmd, sizeof(cmd));

  uint8_t reply[2];
  port_.setTimeout(timeoutMs);
  if (port_.readBytes(reply, sizeof(reply)) != sizeof(reply)) return s;

  const uint8_t bumps = reply[0];
  s.bumpRight      = bumps & 0x01;
  s.bumpLeft       = bumps & 0x02;
  s.wheelDropRight = bumps & 0x04;
  s.wheelDropLeft  = bumps & 0x08;
  s.mode           = reply[1] <= FULL ? static_cast<Mode>(reply[1]) : UNKNOWN;
  s.ok = true;
  return s;
}
