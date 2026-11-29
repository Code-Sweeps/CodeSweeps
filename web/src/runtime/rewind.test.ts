import { afterEach, describe, expect, it } from "vitest";
import { createFakeRobot, type FakeRobot } from "../robot/fakeRobot";
import { ProgramRunner, type RunStatus, type RuntimeConfig } from "./runtime";

// Rewind: the robot drives back to the start by replaying its moves in reverse.

let robot: FakeRobot;
afterEach(() => robot?.dispose());

function setup(config: Partial<RuntimeConfig> = {}) {
  const drives: [number, number][] = [];
  robot = createFakeRobot({
    tickMs: 10,
    speedFactor: 5,
    onCommand: (m) => {
      const hit = /drive left=(-?\d+) right=(-?\d+)/.exec(m);
      if (hit) drives.push([Number(hit[1]), Number(hit[2])]);
    },
  });
  const statuses: RunStatus[] = [];
  const messages: (string | undefined)[] = [];
  let waiter: { want: RunStatus[]; resolve: (s: RunStatus) => void } | null = null;
  const runner = new ProgramRunner(
    robot,
    {
      onStatus: (s, m) => {
        statuses.push(s);
        messages.push(m);
        if (waiter && waiter.want.includes(s)) {
          const w = waiter;
          waiter = null;
          w.resolve(s);
        }
      },
    },
    config,
  );
  const until = (...want: RunStatus[]) =>
    new Promise<RunStatus>((resolve) => {
      waiter = { want, resolve };
    });
  return { runner, drives, statuses, messages, until };
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

function expectHome() {
  const p = robot.getPose();
  expect(Math.hypot(p.x, p.y)).toBeLessThan(15); // mm
  expect(Math.abs(p.heading)).toBeLessThan(3); // degrees
}

// These drive the pretend robot (5x real speed) and take up to ~5 s each on
// their own; with every test file running at once on a busy laptop they take
// longer, so the limit leaves room (#66).
describe("rewind", { timeout: 30_000 }, () => {
  it("retraces a path with turns back to the start, facing the same way", async () => {
    const { runner, until } = setup();
    const done = until("finished");
    runner.run("moveSteps(3); turn(1); moveSteps(2); turn(-1); moveSteps(-1);");
    await done;
    expect(runner.canRewind).toBe(true);
    expect(runner.moves).toHaveLength(5);
    expect(Math.hypot(robot.getPose().x, robot.getPose().y)).toBeGreaterThan(250);

    const home = until("idle");
    let called = false;
    runner.rewind(() => (called = true));
    expect(runner.status).toBe("rewinding");
    await home;
    expect(called).toBe(true);
    expect(runner.canRewind).toBe(false);
    expectHome();
  });

  it("drives backwards on the way back, faster but under the cap", async () => {
    const { runner, until, drives } = setup({ rewindMaxSpeed: 250 });
    const done = until("finished");
    runner.run("moveSteps(2);");
    await done;
    drives.length = 0;
    const home = until("idle");
    runner.rewind();
    await home;
    expect(drives[0]).toEqual([-250, -250]); // 2x 150 would be 300, capped at 250
    expect(drives.every(([l, r]) => l < 0 && r < 0 && Math.abs(l) <= 250 && Math.abs(r) <= 250)).toBe(true);
  });

  it("goes back from wherever STOP left it, even mid-move", async () => {
    const { runner, until } = setup();
    runner.run("moveSteps(6);");
    await sleep(150);
    runner.stop();
    expect(runner.canRewind).toBe(true);
    const home = until("idle");
    runner.rewind();
    await home;
    expectHome();
  });

  it("STOP during the rewind keeps the rest, and rewinding again finishes the job", async () => {
    const { runner, until } = setup();
    const done = until("finished");
    runner.run("moveSteps(4); turn(1); moveSteps(4);");
    await done;
    runner.rewind();
    await sleep(120);
    runner.stop();
    expect(runner.status).toBe("stopped");
    expect(runner.canRewind).toBe(true);
    const home = until("idle");
    runner.rewind();
    await home;
    expectHome();
  });

  it("stops with a message if it bumps into something while backing up", async () => {
    const { runner, until, messages } = setup();
    const done = until("finished");
    runner.run("moveSteps(5);");
    await done;
    const failed = until("error", "idle");
    runner.rewind();
    await sleep(60);
    robot.bump("both");
    expect(await failed).toBe("error");
    expect(messages[messages.length - 1]).toMatch(/bumped/);
    expect(runner.canRewind).toBe(true); // still away from the start
  });

  it("with nothing to undo, it is home straight away", async () => {
    const { runner } = setup();
    let called = false;
    runner.rewind(() => (called = true));
    expect(called).toBe(true);
    expect(runner.status).toBe("idle");
  });

  it("clearHistory forgets the moves (robot carried back by hand)", async () => {
    const { runner, until } = setup();
    const done = until("finished");
    runner.run("moveSteps(1);");
    await done;
    runner.clearHistory();
    expect(runner.canRewind).toBe(false);
  });
});
