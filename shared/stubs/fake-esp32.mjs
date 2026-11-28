// A pretend ESP32 + Roomba on the network (WS0-3). It sits exactly where the
// ESP32 sits, speaks the same WebSocket contract as the firmware, and has the
// same 500 ms watchdog, so the web app's robot link can be tested with no hardware.
//
//   cd shared && npm install
//   npm run fake-esp32            # listens on ws://localhost:81, like the firmware
//   npm run fake-esp32 -- 8181    # another port
//
// Keys while running: b = bump both, l = bump left, r = bump right,
// s = go silent / resume (no telemetry, to test "robot not answering"), q = quit.
//
// Message checks are written out by hand for now. When the WS0-1 schemas land
// (shared/schemas/command.schema.json), validate against those instead.

import { WebSocketServer } from "ws";

// Same maths as web/src/robot/encoders.ts: 72 mm wheel, 508.8 counts per turn.
const MM_PER_COUNT = (Math.PI * 72) / 508.8;

/** A bump stays pressed for this many packets, like a bumper held against a wall. */
const BUMP_PACKETS = 3;

/**
 * @param {{ port?: number, telemetryHz?: number, watchdogMs?: number, log?: (msg: string) => void }} [opts]
 *   port 0 picks a free port.
 */
export function startFakeEsp32(opts = {}) {
  const hz = opts.telemetryHz ?? 15;
  const watchdogMs = opts.watchdogMs ?? 500;
  const log = opts.log ?? (() => {});

  let left = 0;
  let right = 0;
  let encL = 0;
  let encR = 0;
  let bumpL = 0; // packets left to report
  let bumpR = 0;
  let silent = false;
  let lastCommand = Date.now();
  /** Every accepted command, for tests. */
  const received = [];

  const wss = new WebSocketServer({ port: opts.port ?? 81 });
  /** Resolves with the port once listening. */
  const ready = new Promise((resolve, reject) => {
    wss.once("listening", () => {
      const addr = wss.address();
      resolve(typeof addr === "object" && addr ? addr.port : 0);
    });
    wss.once("error", reject);
  });

  wss.on("connection", (ws, req) => {
    log(`app connected from ${req.socket.remoteAddress}`);
    ws.on("message", (raw) => handle(String(raw)));
    ws.on("close", () => log("app disconnected"));
  });

  function handle(text) {
    let m;
    try {
      m = JSON.parse(text);
    } catch {
      log(`rejected (not JSON): ${text}`);
      return;
    }
    const isSpeed = (v) => Number.isInteger(v) && Math.abs(v) <= 500;
    switch (m?.cmd) {
      case "drive":
        if (!isSpeed(m.left) || !isSpeed(m.right)) {
          log(`rejected (speeds must be integers -500..500): ${text}`);
          return;
        }
        if (m.left !== left || m.right !== right) log(`drive left=${m.left} right=${m.right}`);
        left = m.left;
        right = m.right;
        break;
      case "stop":
        if (left || right) log("stop");
        left = right = 0;
        break;
      case "sound":
        if (!Number.isInteger(m.id) || m.id < 0) {
          log(`rejected (bad sound id): ${text}`);
          return;
        }
        log(`sound ${m.id}`);
        break;
      default:
        log(`rejected (unknown command): ${text}`);
        return;
    }
    lastCommand = Date.now();
    received.push(m);
  }

  const dt = 1 / hz;
  const timer = setInterval(() => {
    // Firmware watchdog: no command for a while = stop the wheels.
    if ((left || right) && Date.now() - lastCommand > watchdogMs) {
      log("watchdog stop");
      left = right = 0;
    }
    encL += (left * dt) / MM_PER_COUNT;
    encR += (right * dt) / MM_PER_COUNT;
    if (silent) return;
    const packet = JSON.stringify({
      bumpLeft: bumpL > 0,
      bumpRight: bumpR > 0,
      encLeft: Math.round(encL) & 0xffff,
      encRight: Math.round(encR) & 0xffff,
    });
    if (bumpL > 0) bumpL--;
    if (bumpR > 0) bumpR--;
    wss.clients.forEach((c) => c.readyState === c.OPEN && c.send(packet));
  }, 1000 / hz);

  return {
    ready,
    received,
    /** @param {"left" | "right" | "both"} side */
    bump(side) {
      if (side !== "right") bumpL = BUMP_PACKETS;
      if (side !== "left") bumpR = BUMP_PACKETS;
      log(`bump ${side}`);
    },
    /** Stop sending telemetry (true) or resume (false). */
    setSilent(s) {
      silent = s;
      log(s ? "going silent (no telemetry)" : "telemetry resumed");
    },
    /** Current wheel speeds, for tests. */
    wheels: () => ({ left, right }),
    close() {
      clearInterval(timer);
      wss.clients.forEach((c) => c.terminate());
      return new Promise((resolve) => wss.close(() => resolve()));
    },
  };
}

// ------------------------------------------------------------------ CLI

if (import.meta.main) {
  const port = Number(process.argv[2] ?? 81);
  const esp = startFakeEsp32({ port, log: (m) => console.log(`[fake-esp32] ${m}`) });
  esp.ready.then(
    (p) => {
      console.log(`[fake-esp32] listening on ws://localhost:${p}`);
      console.log("[fake-esp32] keys: b/l/r = bump both/left/right, s = toggle silent, q = quit");
    },
    (err) => {
      console.error(`[fake-esp32] could not listen on port ${port}: ${err.message}`);
      process.exit(1);
    },
  );

  let silent = false;
  if (process.stdin.isTTY) process.stdin.setRawMode(true);
  process.stdin.setEncoding("utf8");
  process.stdin.on("data", (key) => {
    const k = key.toLowerCase();
    if (k === "b") esp.bump("both");
    else if (k === "l") esp.bump("left");
    else if (k === "r") esp.bump("right");
    else if (k === "s") esp.setSilent((silent = !silent));
    else if (k === "q" || key === "\u0003") esp.close().then(() => process.exit(0));
  });
}
