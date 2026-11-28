import { afterEach, describe, expect, it } from "vitest";
import { createWsRobot, parseTelemetry, type ConnectionStatus, type WsRobot } from "./wsRobot";
import { startFakeEsp32 } from "../../tools/fake-esp32.ts";
import { ProgramRunner, type RunStatus } from "../runtime/runtime";
import type { Telemetry } from "./types";

// These run the real WebSocket client against the stub ESP32 over localhost.

const cleanups: (() => unknown)[] = [];
afterEach(async () => {
  while (cleanups.length) await cleanups.pop()!();
});

async function setup(espOpts = {}) {
  const esp = startFakeEsp32({ port: 0, ...espOpts });
  const port = await esp.ready;
  const robot = createWsRobot({ reconnectMs: 100, maxReconnectMs: 200, silentMs: 300 });
  cleanups.push(() => esp.close(), () => robot.dispose());
  return { esp, robot, port, url: `ws://127.0.0.1:${port}` };
}

function waitFor<T>(check: () => T | undefined | false, timeoutMs = 3000): Promise<T> {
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

function trackStatus(robot: WsRobot) {
  const seen: ConnectionStatus[] = [];
  robot.onStatus((s) => seen.push(s));
  return seen;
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

describe("WebSocket robot against the stub ESP32", () => {
  it("connects and receives telemetry", async () => {
    const { robot, url } = await setup();
    const packets: Telemetry[] = [];
    robot.onTelemetry((t) => packets.push(t));
    robot.connect(url);
    await waitFor(() => packets.length >= 3);
    expect(robot.getStatus()).toBe("connected");
  });

  it("sends drive, stop and sound in the contract format", async () => {
    const { esp, robot, url } = await setup();
    robot.connect(url);
    await waitFor(() => robot.getStatus() === "connected");

    robot.drive(150, -150.4);
    robot.sound(2);
    robot.stop();
    await waitFor(() => esp.received.length >= 3);
    expect(esp.received).toEqual([
      { cmd: "drive", left: 150, right: -150 },
      { cmd: "sound", id: 2 },
      { cmd: "stop" },
    ]);
  });

  it("encoders count up while driving", async () => {
    const { robot, url } = await setup();
    let latest: Telemetry | null = null;
    robot.onTelemetry((t) => (latest = t));
    robot.connect(url);
    await waitFor(() => latest);
    const start = latest!.encLeft;
    robot.drive(200, 200);
    await waitFor(() => latest!.encLeft - start > 100);
  });

  it("stub watchdog stops the wheels if commands stop arriving", async () => {
    const { esp, robot, url } = await setup({ watchdogMs: 200 });
    robot.connect(url);
    await waitFor(() => robot.getStatus() === "connected");
    robot.drive(150, 150);
    await waitFor(() => esp.wheels().left === 150);
    await waitFor(() => esp.wheels().left === 0, 1000);
  });

  it("passes bumps through", async () => {
    const { esp, robot, url } = await setup();
    let bumped = false;
    robot.onTelemetry((t) => (bumped ||= t.bumpLeft && !t.bumpRight));
    robot.connect(url);
    await waitFor(() => robot.getStatus() === "connected");
    esp.bump("left");
    await waitFor(() => bumped);
  });

  it("reports silent when telemetry stops, and recovers", async () => {
    const { esp, robot, url } = await setup();
    robot.connect(url);
    await waitFor(() => robot.getStatus() === "connected");
    esp.setSilent(true);
    await waitFor(() => robot.getStatus() === "silent");
    esp.setSilent(false);
    await waitFor(() => robot.getStatus() === "connected");
  });

  it("reconnects after the ESP32 restarts", async () => {
    const { esp, robot, url, port } = await setup();
    const seen = trackStatus(robot);
    robot.connect(url);
    await waitFor(() => robot.getStatus() === "connected");

    await esp.close();
    await waitFor(() => robot.getStatus() === "reconnecting");

    const esp2 = startFakeEsp32({ port });
    cleanups.push(() => esp2.close());
    await esp2.ready;
    await waitFor(() => robot.getStatus() === "connected");
    expect(seen).toContain("reconnecting");
  });

  it("keeps trying when nothing is there yet", async () => {
    const robot = createWsRobot({ reconnectMs: 50, maxReconnectMs: 50 });
    cleanups.push(() => robot.dispose());
    robot.connect("ws://127.0.0.1:1"); // nothing listens on port 1
    await new Promise((r) => setTimeout(r, 300));
    expect(robot.getStatus()).toBe("connecting");
    robot.disconnect();
    expect(robot.getStatus()).toBe("off");
  });

  it("runs a block program end to end: move 1 step, then stop", async () => {
    const { esp, robot, url } = await setup();
    robot.connect(url);
    await waitFor(() => robot.getStatus() === "connected");

    const statuses: RunStatus[] = [];
    const runner = new ProgramRunner(robot, { onStatus: (s) => statuses.push(s) });
    runner.run("moveSteps(1);");
    await waitFor(() => statuses.includes("finished"), 5000);

    // The runtime sends a safety stop before starting, then drives, then stops.
    expect(esp.received).toContainEqual({ cmd: "drive", left: 150, right: 150 });
    expect(esp.received.at(-1)).toEqual({ cmd: "stop" });
    expect(esp.wheels()).toEqual({ left: 0, right: 0 });
  });
});
