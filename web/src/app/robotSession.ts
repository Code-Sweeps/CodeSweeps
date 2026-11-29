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
// robot is something the teacher turned on in this lesson.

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

/** ESP32 in access-point mode is 192.168.4.1; on our router it gets another address. */
export const DEFAULT_ESP32_URL = "ws://192.168.4.1:81";
const URL_KEY = "roomba.esp32Url";

/** Accept "192.168.4.1", "192.168.4.1:81" or a full ws:// URL. */
export function normaliseUrl(input: string): string {
  let u = input.trim();
  if (!/^wss?:\/\//.test(u)) u = `ws://${u}`;
  if (!/:\d+(\/|$)/.test(u.replace(/^wss?:\/\//, ""))) u = u.replace(/\/?$/, ":81");
  return u;
}

/**
 * The ESP32 address: `?robot=<ip>` in the page URL wins, then the last one
 * used. It only fills the address box; nothing switches to the real robot by itself.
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

export function saveUrl(url: string): void {
  try {
    localStorage.setItem(URL_KEY, url); // only the address; never programs or camera data
  } catch {
    /* private window etc.: just don't remember it */
  }
}
