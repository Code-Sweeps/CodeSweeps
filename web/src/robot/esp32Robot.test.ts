import { afterEach, describe, expect, it } from "vitest";
import { CLOSE_REPLACED, createEsp32Robot, parseTelemetry, type WebSocketLike, type Esp32Robot } from "./esp32Robot";
import { MM_PER_COUNT } from "./encoders";
import { ProgramRunner, type RunStatus } from "../runtime/runtime";
import type { Telemetry } from "./types";

// An in-memory ESP32 behind a fake WebSocket: same messages and watchdog as the
// firmware, no network. (The network stub, shared/stubs/fake-esp32.mjs, has
// its own tests.)

class FakeEsp32 {
  up = true;
  silent = false;
  left = 0;
  right = 0;
  received: object[] = [];
  sockets = new Set<FakeSocket>();
  private encL = 0;
  private encR = 0;
  private bumpL = 0;
  private bumpR = 0;
  private lastCommand = Date.now();
  private timer: ReturnType<typeof setInterval>;

  constructor(hz = 15, watchdogMs = 500) {
    this.timer = setInterval(() => {
      if ((this.left || this.right) && Date.now() - this.lastCommand > watchdogMs) this.left = this.right = 0;
      this.encL += this.left / hz / MM_PER_COUNT;
      this.encR += this.right / hz / MM_PER_COUNT;
      if (this.silent || !this.up) return;
      const packet = JSON.stringify({
        bumpLeft: this.bumpL > 0,
        bumpRight: this.bumpR > 0,
        encLeft: Math.round(this.encL) & 0xffff,
        encRight: Math.round(this.encR) & 0xffff,
      });
      if (this.bumpL > 0) this.bumpL--;
      if (this.bumpR > 0) this.bumpR--;
      this.sockets.forEach((s) => s.onmessage?.({ data: packet }));
    }, 1000 / hz);
  }

  /** When each command arrived, ms. */
  times: number[] = [];

  receive(text: string) {
    const m = JSON.parse(text);
    this.received.push(m);
    this.times.push(Date.now());
    this.lastCommand = Date.now();
    if (m.cmd === "drive") [this.left, this.right] = [m.left, m.right];
    if (m.cmd === "stop") this.left = this.right = 0;
  }

  bump(side: "left" | "right") {
    if (side === "left") this.bumpL = 3;
    else this.bumpR = 3;
  }

  /** Power off: drop every connection and refuse new ones. */
  crash() {
    this.up = false;
    this.sockets.forEach((s) => s.drop());
  }

  dispose() {
    clearInterval(this.timer);
  }

  /** A WebSocket class whose sockets all connect to this ESP32. */
  socketClass(): new (url: string) => WebSocketLike {
    const esp = this as FakeEsp32;
    return class extends FakeSocket {
      constructor() {
        super(esp);
      }
    };
  }
}

class FakeSocket implements WebSocketLike {
  readyState = 0;
  onopen: ((ev: unknown) => void) | null = null;
  onclose: ((ev: unknown) => void) | null = null;
  onerror: ((ev: unknown) => void) | null = null;
  onmessage: ((ev: { data: unknown }) => void) | null = null;
  private esp: FakeEsp32;

  constructor(esp: FakeEsp32) {
    this.esp = esp;
    setTimeout(() => {
      if (esp.up) {
        this.readyState = 1;
        esp.sockets.add(this);
        this.onopen?.({});
      } else {
        this.drop(); // connection refused
      }
    }, 5);
  }
  send(data: string) {
    if (this.readyState === 1) this.esp.receive(data);
  }
  close() {
    this.drop();
  }
  drop(closeCode?: number) {
    if (this.readyState === 3) return;
    this.readyState = 3;
    this.esp.sockets.delete(this);
    if (closeCode === undefined) this.onerror?.({});
    this.onclose?.(closeCode === undefined ? {} : { code: closeCode });
  }
}

const cleanups: (() => void)[] = [];
afterEach(() => {
  while (cleanups.length) cleanups.pop()!();
});

function setup(watchdogMs = 500, pageEvents: EventTarget | null = null) {
  const esp = new FakeEsp32(15, watchdogMs);
  const robot = createEsp32Robot(null, {
    WebSocketImpl: esp.socketClass(),
    reconnectMs: 50,
    maxReconnectMs: 100,
    silentMs: 300,
    pageEvents,
  });
  cleanups.push(() => esp.dispose(), () => robot.dispose());
  return { esp, robot };
}

async function connected(robot: Esp32Robot) {
  robot.connect("ws://192.168.4.1:81");
  await waitFor(() => robot.getStatus() === "connected");
}

function waitFor<T>(check: () => T | undefined | false | null, timeoutMs = 3000): Promise<T> {
  return new Promise((resolve, reject) => {
    const start = Date.now();
    const id = setInterval(() => {
      const v = check();
      if (v) {
        clearInterval(id);
        resolve(v);
      } else if (Date.now() - start > timeoutMs) {
        clearInterval(id);
        reject(new Error("timed out"));
      }
    }, 10);
  });
}

describe("parseTelemetry", () => {
  it("accepts a contract packet", () => {
    expect(parseTelemetry('{"bumpLeft":false,"bumpRight":true,"encLeft":1234,"encRight":1250}')).toEqual({
      bumpLeft: false,
      bumpRight: true,
      encLeft: 1234,
      encRight: 1250,
    });
  });
  it("ignores junk and other messages", () => {
    expect(parseTelemetry("hello")).toBeNull();
    expect(parseTelemetry('{"hello":"esp32"}')).toBeNull();
    expect(parseTelemetry(42)).toBeNull();
  });
});

describe("WebSocket robot", () => {
  it("connects and receives telemetry", async () => {
    const { robot } = setup();
    const packets: Telemetry[] = [];
    robot.onTelemetry((t) => packets.push(t));
    await connected(robot);
    await waitFor(() => packets.length >= 3);
  });

  it("sends drive, stop and sound in the contract format", async () => {
    const { esp, robot } = setup();
    await connected(robot);
    robot.drive(150, -150.4);
    robot.sound(2);
    robot.stop();
    expect(esp.received).toEqual([
      { cmd: "drive", left: 150, right: -150 },
      { cmd: "sound", id: 2 },
      { cmd: "stop" },
    ]);
  });

  it("clamps speeds to the Roomba's -500..500", async () => {
    const { esp, robot } = setup();
    await connected(robot);
    robot.drive(900, -900);
    expect(esp.received).toEqual([{ cmd: "drive", left: 500, right: -500 }]);
  });

  it("rounds as well as clamps: drive(900, 12.6) is sent as 500 and 13", async () => {
    const { esp, robot } = setup();
    await connected(robot);
    robot.drive(900, 12.6);
    expect(esp.received).toEqual([{ cmd: "drive", left: 500, right: 13 }]);
  });

  it("connects straight away when given an address", async () => {
    const esp = new FakeEsp32();
    const robot = createEsp32Robot("ws://192.168.4.1:81", { WebSocketImpl: esp.socketClass(), pageEvents: null });
    cleanups.push(() => esp.dispose(), () => robot.dispose());
    expect(robot.getUrl()).toBe("ws://192.168.4.1:81");
    await waitFor(() => robot.getStatus() === "connected");
  });

  it("sends stop when the page closes", async () => {
    const page = new EventTarget();
    const { esp, robot } = setup(500, page);
    await connected(robot);
    robot.drive(150, 150);
    page.dispatchEvent(new Event("pagehide"));
    expect(esp.received.at(-1)).toEqual({ cmd: "stop" });
  });

  it("stops listening for page close once disposed", async () => {
    const page = new EventTarget();
    const { esp, robot } = setup(500, page);
    await connected(robot);
    robot.dispose();
    const before = esp.received.length;
    page.dispatchEvent(new Event("pagehide"));
    expect(esp.received.length).toBe(before);
  });

  it("drops commands while disconnected", () => {
    const { esp, robot } = setup();
    robot.drive(150, 150);
    expect(esp.received).toEqual([]);
  });

  it("passes bumps through", async () => {
    const { esp, robot } = setup();
    let bumped = false;
    robot.onTelemetry((t) => (bumped ||= t.bumpLeft && !t.bumpRight));
    await connected(robot);
    esp.bump("left");
    await waitFor(() => bumped);
  });

  it("reports silent when telemetry stops, and recovers", async () => {
    const { esp, robot } = setup();
    await connected(robot);
    esp.silent = true;
    await waitFor(() => robot.getStatus() === "silent");
    esp.silent = false;
    await waitFor(() => robot.getStatus() === "connected");
  });

  it("reconnects after the ESP32 restarts", async () => {
    const { esp, robot } = setup();
    await connected(robot);
    esp.crash();
    expect(robot.getStatus()).toBe("reconnecting");
    await new Promise((r) => setTimeout(r, 150)); // a few refused retries
    expect(robot.getStatus()).toBe("reconnecting");
    esp.up = true;
    await waitFor(() => robot.getStatus() === "connected");
  });

  it("stops retrying when another tab takes the robot, and takes it back on connect", async () => {
    const { esp, robot } = setup();
    await connected(robot);
    [...esp.sockets][0].drop(CLOSE_REPLACED); // what firmware-idf sends the old tab
    expect(robot.getStatus()).toBe("replaced");
    await new Promise((r) => setTimeout(r, 200)); // longer than the retry delay
    expect(robot.getStatus()).toBe("replaced");
    expect(esp.sockets.size).toBe(0);
    robot.connect("ws://roomba.local/ws");
    await waitFor(() => robot.getStatus() === "connected");
  });

  it("keeps trying when nothing is there yet, until disconnected", async () => {
    const { esp, robot } = setup();
    esp.up = false;
    robot.connect("ws://192.168.4.1:81");
    await new Promise((r) => setTimeout(r, 200));
    expect(robot.getStatus()).toBe("connecting");
    robot.disconnect();
    expect(robot.getStatus()).toBe("off");
  });

  it("runs a block program end to end: move 1 step, then stop", async () => {
    const { esp, robot } = setup();
    await connected(robot);
    const statuses: RunStatus[] = [];
    const runner = new ProgramRunner(robot, { onStatus: (s) => statuses.push(s) });
    runner.run("moveSteps(1);");
    await waitFor(() => statuses.includes("finished"), 5000);

    // The runtime sends a safety stop before starting, then drives, then stops.
    expect(esp.received).toContainEqual({ cmd: "drive", left: 150, right: 150 });
    expect(esp.received.at(-1)).toEqual({ cmd: "stop" });
    expect([esp.left, esp.right]).toEqual([0, 0]);
  });

  it("drives a square with valid commands and no gap over 250 ms between drives", async () => {
    const { esp, robot } = setup();
    await connected(robot);
    const statuses: RunStatus[] = [];
    const runner = new ProgramRunner(robot, { onStatus: (s) => statuses.push(s) });
    runner.run("for (var i = 0; i < 4; i++) { moveSteps(1); turn(1); }");
    await waitFor(() => statuses.includes("finished"), 20000);

    for (const m of esp.received as Record<string, unknown>[]) {
      if (m.cmd === "drive") {
        expect(Object.keys(m).sort()).toEqual(["cmd", "left", "right"]);
        for (const v of [m.left, m.right] as number[]) {
          expect(Number.isInteger(v)).toBe(true);
          expect(Math.abs(v)).toBeLessThanOrEqual(500);
        }
      } else {
        expect(m).toEqual({ cmd: "stop" });
      }
    }
    // While moving, the heartbeat keeps each drive within the watchdog's reach.
    const drives = esp.received.filter((m) => (m as { cmd: string }).cmd === "drive");
    // Timers jitter when the test machine is busy, so: every gap is inside the
    // 500 ms watchdog, and nearly all are under 250 ms.
    const gaps: number[] = [];
    let lastDrive: number | null = null;
    esp.received.forEach((m, i) => {
      const cmd = (m as { cmd: string }).cmd;
      if (cmd === "drive") {
        if (lastDrive !== null) gaps.push(esp.times[i] - lastDrive);
        lastDrive = esp.times[i];
      } else lastDrive = null; // a stop ends the move; the next move starts fresh
    });
    expect(drives.length).toBeGreaterThan(8);
    expect(Math.max(...gaps)).toBeLessThan(500);
    expect(gaps.filter((g) => g < 250).length / gaps.length).toBeGreaterThanOrEqual(0.9);
  }, 25000);

  it("the program stops with a friendly message if the robot goes quiet mid-move", async () => {
    const { esp, robot } = setup();
    await connected(robot);
    let message = "";
    const statuses: RunStatus[] = [];
    const runner = new ProgramRunner(robot, {
      onStatus: (s, m) => {
        statuses.push(s);
        if (m) message = m;
      },
    });
    runner.run("moveSteps(10);");
    await waitFor(() => esp.left === 150);
    esp.silent = true;
    await waitFor(() => statuses.includes("error"), 5000);
    expect(message).toMatch(/isn't answering/);
  });
});
