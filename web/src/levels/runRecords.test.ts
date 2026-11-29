import { describe, expect, it } from "vitest";
import { CheckpointTracker, moveResult } from "./checkpoints";
import { endRunOnStatus, RunRecorder, type RecorderSocket, type RunRecord } from "./runRecorder";
import { createFakeRobot } from "../robot/fakeRobot";
import { ProgramRunner, type MoveReport, type RunStatus } from "../runtime/runtime";

describe("CheckpointTracker", () => {
  // Start, 3 steps forward, then 2 steps left.
  const path = [
    { x: 0, y: 0 },
    { x: 300, y: 0 },
    { x: 300, y: 200 },
  ];

  it("reports each corner once, in order, at the robot's closest approach", () => {
    const c = new CheckpointTracker(path, 50);
    expect(c.total).toBe(2);
    expect(c.update({ x: 100, y: 0 })).toBeNull();
    expect(c.update({ x: 260, y: 0 })).toBeNull(); // armed: 40 mm away
    expect(c.update({ x: 298, y: 0 })).toBeNull(); // closer
    expect(c.update({ x: 300, y: 5 })).toBeNull(); // turning on the spot
    const hit = c.update({ x: 300, y: 40 }); // driving away
    expect(hit).toEqual({ index: 1, distanceMm: 2, pose: { x: 298, y: 0 } });
    expect(c.update({ x: 300, y: 195 })).toBeNull();
    expect(c.flush()).toEqual({ index: 2, distanceMm: 5, pose: { x: 300, y: 195 } }); // stopped at the goal
    expect(c.reached).toEqual([1, 2]);
    expect(c.flush()).toBeNull();
  });

  it("counts a corner the robot passed a little off, within the tolerance", () => {
    const c = new CheckpointTracker(path, 50);
    c.update({ x: 280, y: 30 });
    c.update({ x: 300, y: 30 });
    expect(c.update({ x: 300, y: 80 })).toMatchObject({ index: 1, distanceMm: 30 });
  });

  it("doesn't count a later corner before an earlier one", () => {
    const c = new CheckpointTracker(path, 50);
    c.update({ x: 300, y: 200 });
    expect(c.flush()).toBeNull();
    expect(c.reached).toEqual([]);
  });

  it("starts over after reset", () => {
    const c = new CheckpointTracker(path, 50);
    c.update({ x: 300, y: 0 });
    c.flush();
    c.reset();
    expect(c.reached).toEqual([]);
    c.update({ x: 300, y: 0 });
    expect(c.flush()?.index).toBe(1);
  });

  it("has no checkpoints in free play", () => {
    const c = new CheckpointTracker([], 0);
    expect(c.total).toBe(0);
    expect(c.update({ x: 0, y: 0 })).toBeNull();
    expect(c.flush()).toBeNull();
  });
});

describe("moveResult", () => {
  it("is on target within the tolerance, else short or past", () => {
    expect(moveResult(300, 310, 20)).toBe("on_target");
    expect(moveResult(300, 270, 20)).toBe("short");
    expect(moveResult(300, 340, 20)).toBe("past");
  });
});

/** A socket that connects at once and keeps what was sent. */
function fakeSocketClass(sent: string[], open = true) {
  return class implements RecorderSocket {
    readyState = open ? 1 : 3;
    onopen = null;
    onclose = null;
    onerror = null;
    send(d: string) {
      sent.push(d);
    }
    close() {}
  };
}

describe("RunRecorder", () => {
  it("sends every record with run id, order and time since Run", () => {
    const sent: string[] = [];
    let now = 1000;
    const r = new RunRecorder({ WebSocketImpl: fakeSocketClass(sent), now: () => now });
    r.connect();
    const id = r.start(3, "sim", [
      { x: 0, y: 0 },
      { x: 300.4, y: 0 },
    ]);
    now = 1250;
    r.block(null, "b1", "move_forward", { STEPS: 3 });
    const move: MoveReport = { kind: "forward", block: "b1", wantMm: 300.2, gotMm: 249.6, reason: "bump" };
    r.moveEnd(move, "short");
    r.checkpoint(1, { x: 299.7, y: 1.2, heading: 0.4 }, 3.4);
    r.sees("water_bottle", 0.873);
    r.end("finished", [1]);
    r.block("b1", "b2", "turn_right"); // after the end: dropped
    r.dispose();

    const records = sent.map((s) => JSON.parse(s) as RunRecord);
    expect(records.map((x) => x.type)).toEqual(["run_start", "block", "move_end", "checkpoint", "sees", "run_end"]);
    expect(records.every((x) => x.run === id)).toBe(true);
    expect(records.map((x) => x.seq)).toEqual([0, 1, 2, 3, 4, 5]);
    expect(records[0]).toMatchObject({ t: 0, level: 3, target: "sim", checkpoints: [[0, 0], [300, 0]] });
    expect(records[1]).toMatchObject({ t: 250, from: null, to: "b1", kind: "move_forward", args: { STEPS: 3 } });
    expect(records[2]).toMatchObject({ wantMm: 300, gotMm: 250, result: "short", reason: "bump" });
    expect(records[3]).toMatchObject({ index: 1, pose: { x: 300, y: 1, heading: 0 }, distanceMm: 3 });
    expect(records[4]).toMatchObject({ variable: "water_bottle", confidence: 0.87 });
    expect(records[5]).toMatchObject({ status: "finished", reached: [1] });
  });

  it("never sends images or frames: only the documented fields", () => {
    const sent: string[] = [];
    const r = new RunRecorder({ WebSocketImpl: fakeSocketClass(sent) });
    r.connect();
    r.start(null, "real", []);
    r.sees("cup", 0.9);
    r.end("stopped", []);
    r.dispose();
    for (const s of sent) expect(s).not.toMatch(/jpeg|image|frame|data:/i);
  });

  it("drops records quietly when the recorder isn't running", () => {
    const sent: string[] = [];
    const r = new RunRecorder({ WebSocketImpl: fakeSocketClass(sent, false) });
    r.connect();
    expect(r.connected).toBe(false);
    r.start(1, "sim", []);
    r.end("finished", []);
    r.dispose();
    expect(sent).toEqual([]);
  });
});

describe("RunRecorder connection", () => {
  /** Counts sockets opened; each one fails at once, like a recorder that isn't running. */
  function countingSockets() {
    const opened = { n: 0 };
    class Refused implements RecorderSocket {
      readyState = 0;
      onopen = null;
      onclose: ((ev: unknown) => void) | null = null;
      onerror = null;
      constructor() {
        opened.n++;
        setTimeout(() => {
          this.readyState = 3;
          this.onclose?.({});
        }, 1);
      }
      send() {}
      close() {}
    }
    return { opened, Refused };
  }
  const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

  it("doesn't connect until a play page asks it to", async () => {
    const { opened, Refused } = countingSockets();
    const r = new RunRecorder({ WebSocketImpl: Refused, retryMs: 10 });
    await sleep(50);
    expect(opened.n).toBe(0);
    r.dispose();
  });

  it("stops retrying once the play page closes, and starts again on the next one", async () => {
    const { opened, Refused } = countingSockets();
    const r = new RunRecorder({ WebSocketImpl: Refused, retryMs: 10 });
    r.connect();
    r.connect(); // twice is the same as once
    await sleep(60);
    expect(opened.n).toBeGreaterThan(1); // retried while the page was open
    r.close();
    const atClose = opened.n;
    await sleep(60);
    expect(opened.n).toBe(atClose); // nothing in the background
    r.connect();
    await sleep(5);
    expect(opened.n).toBe(atClose + 1);
    r.dispose();
  });
});

describe("endRunOnStatus", () => {
  const path = [
    { x: 0, y: 0, heading: 0 },
    { x: 300, y: 0, heading: 0 },
  ];
  function started() {
    const sent: string[] = [];
    const r = new RunRecorder({ WebSocketImpl: fakeSocketClass(sent) });
    r.connect();
    r.start(1, "sim", path);
    const c = new CheckpointTracker<{ x: number; y: number; heading: number }>(path, 50);
    const records = () => sent.map((x) => JSON.parse(x) as RunRecord);
    return { r, c, records };
  }

  it("records the checkpoint the robot stopped at, then the end", () => {
    const { r, c, records } = started();
    c.update({ x: 295, y: 0, heading: 0 }); // armed, robot stopped here
    expect(endRunOnStatus(r, c, "finished", false)).toBe(true);
    expect(records().slice(-2)).toMatchObject([
      { type: "checkpoint", index: 1, distanceMm: 5 },
      { type: "run_end", status: "finished", reached: [1] },
    ]);
    r.dispose();
  });

  it("ends a stop caused by leaving the path as off_track", () => {
    const { r, c, records } = started();
    endRunOnStatus(r, c, "stopped", true);
    expect(records().at(-1)).toMatchObject({ type: "run_end", status: "off_track", reached: [] });
    r.dispose();
  });

  it("keeps stopped and error as they are", () => {
    for (const status of ["stopped", "error"] as const) {
      const { r, c, records } = started();
      endRunOnStatus(r, c, status, false);
      expect(records().at(-1)).toMatchObject({ type: "run_end", status });
      r.dispose();
    }
  });

  it("doesn't end the run while it is still going or driving back", () => {
    for (const status of ["idle", "running", "rewinding"] as const) {
      const { r, c, records } = started();
      expect(endRunOnStatus(r, c, status, false)).toBe(false);
      expect(records().map((x) => x.type)).toEqual(["run_start"]);
      r.dispose();
    }
  });

  it("ends each run once", () => {
    const { r, c, records } = started();
    endRunOnStatus(r, c, "finished", false);
    expect(endRunOnStatus(r, c, "stopped", false)).toBe(false);
    expect(records().filter((x) => x.type === "run_end")).toHaveLength(1);
    r.dispose();
  });
});

describe("runtime move reports", () => {
  function runAndCollect(code: string, during?: (robot: ReturnType<typeof createFakeRobot>, runner: ProgramRunner) => void) {
    const robot = createFakeRobot();
    const moves: MoveReport[] = [];
    const statuses: RunStatus[] = [];
    const runner = new ProgramRunner(robot, {
      onMove: (m) => moves.push(m),
      onStatus: (s) => statuses.push(s),
    });
    runner.run(code);
    during?.(robot, runner);
    return { robot, runner, moves, statuses };
  }
  const waitFor = (check: () => boolean, ms = 8000) =>
    new Promise<void>((resolve, reject) => {
      const start = Date.now();
      const id = setInterval(() => {
        if (check()) {
          clearInterval(id);
          resolve();
        } else if (Date.now() - start > ms) {
          clearInterval(id);
          reject(new Error("timed out"));
        }
      }, 10);
    });

  it("reports a finished move with the block that started it", async () => {
    const { moves, statuses, robot } = runAndCollect("highlightBlock('b1'); moveSteps(1); highlightBlock('b2'); turn(-1);");
    await waitFor(() => statuses.includes("finished"));
    robot.dispose();
    expect(moves.map((m) => [m.kind, m.block, m.reason])).toEqual([
      ["forward", "b1", "done"],
      ["turn_left", "b2", "done"],
    ]);
    expect(moves[0].wantMm).toBeCloseTo(100, -1);
    expect(moves[0].gotMm).toBeGreaterThanOrEqual(moves[0].wantMm - 1);
  });

  it("reports a move ended by a bump as short", async () => {
    const { moves, statuses, robot } = runAndCollect("moveSteps(5);");
    await waitFor(() => robot.getPose().x > 60);
    robot.bump("both");
    await waitFor(() => statuses.includes("finished"));
    robot.dispose();
    expect(moves).toHaveLength(1);
    expect(moves[0].reason).toBe("bump");
    expect(moveResult(moves[0].wantMm, moves[0].gotMm, 20)).toBe("short");
  });

  it("reports a move ended by STOP exactly once", async () => {
    const { moves, runner, robot } = runAndCollect("moveSteps(5);");
    await waitFor(() => robot.getPose().x > 30);
    runner.stop();
    runner.stop();
    robot.dispose();
    expect(moves.map((m) => m.reason)).toEqual(["stop"]);
  });

  it("doesn't report the moves of a rewind as program moves", async () => {
    const { moves, statuses, runner, robot } = runAndCollect("moveSteps(1); turn(1);");
    await waitFor(() => statuses.includes("finished"));
    expect(moves).toHaveLength(2);
    runner.rewind();
    await waitFor(() => statuses.at(-1) === "idle" || statuses.at(-1) === "finished", 15000);
    robot.dispose();
    expect(moves).toHaveLength(2);
  }, 20000);
});
