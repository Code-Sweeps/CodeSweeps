import type { Robot, Telemetry } from "./types";
import { playBrowserSong } from "./songs";

// The real Roomba, reached through the ESP32 over a WebSocket.
// Speaks the "Runtime <-> ESP32" contract from the planning doc:
//   sends:    {"cmd":"drive","left":150,"right":150} | {"cmd":"stop"} | {"cmd":"sound","id":0}
//   receives: {"bumpLeft":false,"bumpRight":true,"encLeft":1234,"encRight":1250} at 10-20 Hz
//
// It reconnects by itself if the link drops (after 0.5, 1, 2, then every 4 s),
// except when the ESP32 says another tab took over (close code 4001): then two
// open tabs would keep taking the robot from each other.
// While it's down, commands are dropped: the runtime notices the missing
// telemetry and stops the program, and the ESP32's 500 ms watchdog stops the
// wheels on its side.
//
// There is no drive heartbeat here: the runtime re-sends drive every 200 ms
// while a move runs, so the link sends exactly what it is given.

export type ConnectionStatus =
  /** Not trying to connect. */
  | "off"
  /** Opening the first connection. */
  | "connecting"
  /** Connected and telemetry is arriving. */
  | "connected"
  /** Connected, but no telemetry lately (firmware stuck, Roomba asleep or unplugged). */
  | "silent"
  /** The link dropped; trying again. */
  | "reconnecting"
  /** Another tab took the robot. Not retrying; connect again to take it back. */
  | "replaced";

export interface Esp32Robot extends Robot {
  /** Connect (or switch) to an ESP32, e.g. "ws://192.168.4.1:81". */
  connect(url: string): void;
  /** Stop the wheels and close the connection. */
  disconnect(): void;
  getUrl(): string | null;
  getStatus(): ConnectionStatus;
  /** Subscribe to status changes. Returns an unsubscribe function. */
  onStatus(cb: (s: ConnectionStatus) => void): () => void;
  dispose(): void;
}

/** The parts of the browser WebSocket class we use, so tests can swap it. */
export interface WebSocketLike {
  readonly readyState: number;
  send(data: string): void;
  close(): void;
  onopen: ((ev: unknown) => void) | null;
  onclose: ((ev: unknown) => void) | null;
  onerror: ((ev: unknown) => void) | null;
  onmessage: ((ev: { data: unknown }) => void) | null;
}

export interface Esp32RobotOptions {
  WebSocketImpl?: new (url: string) => WebSocketLike;
  /** First reconnect delay, ms (default 500); doubles up to `maxReconnectMs` (default 4000). */
  reconnectMs?: number;
  maxReconnectMs?: number;
  /** No telemetry for this long while connected = "silent". */
  silentMs?: number;
  /** Called with a short description of each command sent. */
  onCommand?: (msg: string) => void;
  /**
   * Where to listen for `pagehide`, to send a last stop when the page closes.
   * Defaults to `window` in the browser; pass null to turn it off.
   */
  pageEvents?: Pick<EventTarget, "addEventListener" | "removeEventListener"> | null;
}

const OPEN = 1;
/** Close code the firmware sends to a tab when a newer one takes over. */
export const CLOSE_REPLACED = 4001;

/**
 * The real robot. Pass the ESP32's address to connect straight away, or null
 * and call `connect(url)` later (from the teacher setup screen).
 */
export function createEsp32Robot(url: string | null = null, opts: Esp32RobotOptions = {}): Esp32Robot {
  const WS = opts.WebSocketImpl ?? (globalThis.WebSocket as unknown as new (url: string) => WebSocketLike);
  const baseDelay = opts.reconnectMs ?? 500;
  const maxDelay = opts.maxReconnectMs ?? 4000;
  const silentMs = opts.silentMs ?? 1000;
  const log = opts.onCommand ?? (() => {});

  let currentUrl: string | null = null;
  let sock: WebSocketLike | null = null;
  let status: ConnectionStatus = "off";
  let everConnected = false;
  let delay = baseDelay;
  let retryTimer: ReturnType<typeof setTimeout> | null = null;
  let lastTelemetry = 0;
  let lastDrive = { left: 0, right: 0 };

  const telemetrySubs = new Set<(t: Telemetry) => void>();
  const statusSubs = new Set<(s: ConnectionStatus) => void>();

  const setStatus = (s: ConnectionStatus) => {
    if (s === status) return;
    status = s;
    statusSubs.forEach((cb) => cb(s));
  };

  // Flip between connected and silent depending on whether telemetry arrives.
  const silentCheck = setInterval(() => {
    if (status !== "connected" && status !== "silent") return;
    setStatus(Date.now() - lastTelemetry > silentMs ? "silent" : "connected");
  }, 250);

  const send = (msg: object): boolean => {
    if (!sock || sock.readyState !== OPEN) return false;
    sock.send(JSON.stringify(msg));
    return true;
  };

  const onMessage = (data: unknown) => {
    const t = parseTelemetry(data);
    if (!t) return;
    lastTelemetry = Date.now();
    if (status === "silent" || status === "connecting" || status === "reconnecting") setStatus("connected");
    telemetrySubs.forEach((cb) => cb(t));
  };

  const open = () => {
    if (!currentUrl) return;
    retryTimer = null;
    let s: WebSocketLike;
    try {
      s = new WS(currentUrl);
    } catch {
      scheduleRetry(); // bad address or blocked by the browser
      return;
    }
    sock = s;
    s.onopen = () => {
      if (sock !== s) return;
      everConnected = true;
      delay = baseDelay;
      lastTelemetry = Date.now(); // give the first packet a moment to arrive
      setStatus("connected");
    };
    s.onmessage = (ev) => {
      if (sock === s) onMessage(ev.data);
    };
    s.onerror = () => {}; // a close event always follows
    s.onclose = (ev) => {
      if (sock !== s) return;
      sock = null;
      if ((ev as { code?: number } | null)?.code === CLOSE_REPLACED) {
        setStatus("replaced"); // the other tab has it now; don't grab it back
        return;
      }
      scheduleRetry();
    };
  };

  const scheduleRetry = () => {
    if (!currentUrl) return;
    setStatus(everConnected ? "reconnecting" : "connecting");
    retryTimer = setTimeout(open, delay);
    delay = Math.min(delay * 2, maxDelay);
  };

  const closeSocket = () => {
    if (retryTimer) clearTimeout(retryTimer);
    retryTimer = null;
    const s = sock;
    sock = null; // detach first so its close event is ignored
    s?.close();
  };

  // Closing or leaving the page: best-effort stop. The firmware watchdog is the guarantee.
  const pageEvents =
    opts.pageEvents === undefined ? (typeof window === "undefined" ? null : window) : opts.pageEvents;
  const onPageHide = () => send({ cmd: "stop" });
  pageEvents?.addEventListener("pagehide", onPageHide);

  const robot: Esp32Robot = {
    drive(left, right) {
      left = clampSpeed(left);
      right = clampSpeed(right);
      // The runtime re-sends the same drive every 200 ms as a heartbeat;
      // only log changes so the command list stays readable.
      if (send({ cmd: "drive", left, right }) && (left !== lastDrive.left || right !== lastDrive.right)) {
        log(`drive left=${left} right=${right}`);
      }
      lastDrive = { left, right };
    },
    stop() {
      if (send({ cmd: "stop" }) && (lastDrive.left !== 0 || lastDrive.right !== 0)) log("stop");
      lastDrive = { left: 0, right: 0 };
    },
    sound(id) {
      const n = Math.max(0, Math.round(id));
      if (send({ cmd: "sound", id: n })) {
        log(`sound ${id}`);
        playBrowserSong(n);
      }
    },
    onTelemetry(cb) {
      telemetrySubs.add(cb);
      return () => {
        telemetrySubs.delete(cb);
      };
    },

    connect(newUrl) {
      closeSocket();
      currentUrl = newUrl.trim();
      everConnected = false;
      delay = baseDelay;
      setStatus("connecting");
      open();
    },
    disconnect() {
      send({ cmd: "stop" });
      currentUrl = null;
      closeSocket();
      setStatus("off");
    },
    getUrl: () => currentUrl,
    getStatus: () => status,
    onStatus(cb) {
      statusSubs.add(cb);
      return () => {
        statusSubs.delete(cb);
      };
    },
    dispose() {
      robot.disconnect();
      clearInterval(silentCheck);
      pageEvents?.removeEventListener("pagehide", onPageHide);
      telemetrySubs.clear();
      statusSubs.clear();
    },
  };
  if (url) robot.connect(url);
  return robot;
}

function clampSpeed(v: number): number {
  return Math.max(-500, Math.min(500, Math.round(Number(v) || 0)));
}

/** Validate a telemetry packet; anything else from the ESP32 is ignored. */
export function parseTelemetry(data: unknown): Telemetry | null {
  if (typeof data !== "string") return null;
  let m: unknown;
  try {
    m = JSON.parse(data);
  } catch {
    return null;
  }
  if (typeof m !== "object" || m === null) return null;
  const o = m as Record<string, unknown>;
  if (typeof o.encLeft !== "number" || typeof o.encRight !== "number") return null;
  return {
    bumpLeft: o.bumpLeft === true,
    bumpRight: o.bumpRight === true,
    encLeft: o.encLeft & 0xffff,
    encRight: o.encRight & 0xffff,
  };
}

/** Friendly words for the connection light. */
export const STATUS_LABEL: Record<ConnectionStatus, string> = {
  off: "Robot off",
  connecting: "Finding robot…",
  connected: "Robot ready",
  silent: "Robot not answering",
  reconnecting: "Lost robot, retrying…",
  replaced: "Robot in use in another tab",
};
