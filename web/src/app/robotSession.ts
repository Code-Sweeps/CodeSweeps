import { useSyncExternalStore } from "react";
import { createFakeRobot, type FakeRobot } from "../robot/fakeRobot";
import { createEsp32Robot, type Esp32Robot } from "../robot/esp32Robot";
import { withCommandTracking, type TrackedRobot } from "../levels/odometry";
import { RunRecorder } from "../levels/runRecorder";
import type { Target } from "../run/runControlsLogic";

// The robots for the whole visit, shared by the play pages and the teacher's
// setup panel. Only the teacher chooses which robot programs run on (#41):
// kids see which one is in use but can't switch it.
//
// Every page load starts on the simulator [suggested], so moving the real
// robot is something the teacher turned on in this lesson. The link itself
// opens by itself (startRobotLink, below).

export interface RobotSession {
  fake: FakeRobot;
  real: Esp32Robot;
  /** Each robot wrapped to remember its last wheel speeds, which odometry needs. */
  tracked: Record<Target, TrackedRobot>;
  /** Sends run records to the Go recorder (#59) while a play page is open. */
  recorder: RunRecorder;
}

/** Listeners for the robot's command log (the grown-ups panel). */
export const logListeners = new Set<(msg: string) => void>();

let session: RobotSession | null = null;
export function getSession(): RobotSession {
  if (!session) {
    const onCommand = (m: string) => logListeners.forEach((f) => f(m));
    const fake = createFakeRobot({ onCommand });
    const real = createEsp32Robot(null, { onCommand });
    session = {
      fake,
      real,
      tracked: { sim: withCommandTracking(fake), real: withCommandTracking(real) },
      recorder: new RunRecorder(),
    };
  }
  return session;
}

// ---------------------------------------------------------------- the target

let target: Target = "sim";
const targetListeners = new Set<() => void>();

export function getTarget(): Target {
  return target;
}

/** The teacher's choice. Play pages follow it. */
export function setTarget(t: Target): void {
  if (t === target) return;
  target = t;
  targetListeners.forEach((f) => f());
}

function subscribeTarget(cb: () => void): () => void {
  targetListeners.add(cb);
  return () => {
    targetListeners.delete(cb);
  };
}

/** Which robot programs run on, kept in step with the teacher's choice. */
export function useTarget(): Target {
  return useSyncExternalStore(subscribeTarget, getTarget, getTarget);
}

// ---------------------------------------------------------------- the address

/**
 * The robot's link (firmware-idf): it announces itself on the Wi-Fi as
 * roomba.local, whatever IP the hotspot gives it, so nobody types an address.
 */
export const DEFAULT_ESP32_URL = "ws://roomba.local/ws";
// A new key, so an address saved by an older version (ws://192.168.4.1:81) is ignored.
const URL_KEY = "roomba.robotAddress";

/**
 * Accept "roomba.local", "192.168.1.5", "localhost:81" or a full ws:// URL.
 * Adds ws:// and the /ws path when they're missing. No port is added: the
 * firmware listens on 80, the default for ws://.
 */
export function normaliseUrl(input: string): string {
  let u = input.trim();
  if (!u) return DEFAULT_ESP32_URL;
  if (!/^wss?:\/\//i.test(u)) u = `ws://${u}`;
  let url: URL;
  try {
    url = new URL(u);
  } catch {
    return u; // not an address; connecting will fail and say so
  }
  if (url.pathname === "/") url.pathname = "/ws";
  return url.toString();
}

/**
 * The ESP32 address: `?robot=<ip>` in the page URL wins, then one the teacher
 * typed, then roomba.local.
 */
export function loadUrl(): string {
  const fromPage = typeof window === "undefined" ? null : new URLSearchParams(window.location.search).get("robot");
  if (fromPage) return normaliseUrl(fromPage);
  try {
    return localStorage.getItem(URL_KEY) || DEFAULT_ESP32_URL;
  } catch {
    return DEFAULT_ESP32_URL;
  }
}

/** Remember a typed address. The default isn't stored, so it stays the default. */
export function saveUrl(url: string): void {
  try {
    if (url === DEFAULT_ESP32_URL) localStorage.removeItem(URL_KEY);
    else localStorage.setItem(URL_KEY, url); // only the address; never programs or camera data
  } catch {
    /* private window etc.: just don't remember it */
  }
}

/**
 * Called when the app opens: connect to the robot in the background, and keep
 * retrying until it's there. Connecting only puts the Roomba in Safe mode;
 * programs still run in the simulator until the teacher picks the real robot.
 */
export function startRobotLink(): void {
  const { real } = getSession();
  if (real.getStatus() === "off" && !real.getUrl()) real.connect(loadUrl());
}
