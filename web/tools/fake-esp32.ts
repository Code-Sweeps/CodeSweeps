// A pretend ESP32 + Roomba that speaks the same WebSocket contract as the real
// firmware, so the web app can be tested end to end without hardware.
// It is also a reference for the firmware: same messages, same 500 ms watchdog.
//
//   npm run fake-esp32            # listens on ws://localhost:8181
//   npm run fake-esp32 -- 9000    # another port
//
// Keys while running: b = bump both, l = bump left, r = bump right,
// s = go silent / resume (no telemetry, to test "robot not answering"), q = quit.

import { WebSocketServer, type WebSocket } from "ws";
import { MM_PER_COUNT } from "../src/robot/encoders.ts";

export interface FakeEsp32Options {
  /** 0 picks a free port. */
  port?: number;
  telemetryHz?: number;
  watchdogMs?: number;
  log?: (msg: string) => void;
}

export interface FakeEsp32 {
  /** Resolves with the port once listening. */
  ready: Promise<number>;
  bump(side: "left" | "right" | "both"): void;
  /** Stop sending telemetry (true) or resume (false). */
  setSilent(silent: boolean): void;
  /** Current wheel speeds, for tests. */
  wheels(): { left: number; right: number };
  /** Every valid command received, for tests. */
  received: object[];
  close(): Promise<void>;
}

/** A bump stays pressed for this many packets, like a bumper held against a wall. */
const BUMP_PACKETS = 3;

export function startFakeEsp32(opts: FakeEsp32Options = {}): FakeEsp32 {
  const hz = opts.telemetryHz ?? 20;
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
  const received: object[] = [];

  const wss = new WebSocketServer({ port: opts.port ?? 8181 });
  const ready = new Promise<number>((resolve, reject) => {
    wss.once("listening", () => {
      const addr = wss.address();
      resolve(typeof addr === "object" && addr ? addr.port : 0);
    });
    wss.once("error", reject);
  });

  wss.on("connection", (ws: WebSocket, req) => {
    log(`app connected from ${req.socket.remoteAddress}`);
    ws.on("message", (raw) => handle(String(raw)));
    ws.on("close", () => log("app disconnected"));
  });

  function handle(text: string) {
    let m: Record<string, unknown>;
    try {
      m = JSON.parse(text);
    } catch {
      log(`!! not JSON: ${text}`);
      return;
    }
    const isSpeed = (v: unknown) => Number.isInteger(v) && Math.abs(v as number) <= 500;
    switch (m.cmd) {
      case "drive":
        if (!isSpeed(m.left) || !isSpeed(m.right)) {
          log(`!! bad drive (need integers -500..500): ${text}`);
          return;
        }
        if (m.left !== left || m.right !== right) log(`drive left=${m.left} right=${m.right}`);
        left = m.left as number;
        right = m.right as number;
        break;
      case "stop":
        if (left || right) log("stop");
        left = right = 0;
        break;
      case "sound":
        if (!Number.isInteger(m.id) || (m.id as number) < 0) {
          log(`!! bad sound id: ${text}`);
          return;
        }
        log(`♪ sound ${m.id}`);
        break;
      default:
        log(`!! unknown command: ${text}`);
        return;
    }
    lastCommand = Date.now();
    received.push(m);
  }

  const dt = 1 / hz;
  const timer = setInterval(() => {
    // Firmware watchdog: no command for a while = stop the wheels.
    if ((left || right) && Date.now() - lastCommand > watchdogMs) {
      log(`watchdog: no command for ${watchdogMs} ms, stopping`);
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
    bump(side) {
      if (side !== "right") bumpL = BUMP_PACKETS;
      if (side !== "left") bumpR = BUMP_PACKETS;
      log(`bump ${side}`);
    },
    setSilent(s) {
      silent = s;
      log(s ? "going silent (no telemetry)" : "telemetry resumed");
    },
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
  const port = Number(process.argv[2] ?? 8181);
  const esp = startFakeEsp32({ port, log: (m) => console.log(`[fake-esp32] ${m}`) });
  esp.ready.then((p) => {
    console.log(`[fake-esp32] listening on ws://localhost:${p}`);
    console.log("[fake-esp32] keys: b/l/r = bump both/left/right, s = toggle silent, q = quit");
  });

  let silent = false;
  if (process.stdin.isTTY) process.stdin.setRawMode(true);
  process.stdin.setEncoding("utf8");
  process.stdin.on("data", (key: string) => {
    const k = key.toLowerCase();
    if (k === "b") esp.bump("both");
    else if (k === "l") esp.bump("left");
    else if (k === "r") esp.bump("right");
    else if (k === "s") esp.setSilent((silent = !silent));
    else if (k === "q" || key === "\u0003") esp.close().then(() => process.exit(0));
  });
}
