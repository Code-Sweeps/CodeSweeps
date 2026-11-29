import { describe, expect, it } from "vitest";
import * as Blockly from "blockly";
import { defineBlocks, generateProgram } from "../blocks/blocks";
import { starterProgram } from "../blocks/toolbox";
import { createFakeRobot } from "../robot/fakeRobot";
import { encoderDelta, turnCounts } from "../robot/encoders";
import { ProgramRunner, type RunStatus } from "./runtime";

function loadWorkspace(json: object): Blockly.Workspace {
  defineBlocks();
  const ws = new Blockly.Workspace();
  Blockly.serialization.workspaces.load(json, ws);
  return ws;
}

function runToEnd(code: string, speedFactor = 5) {
  const robot = createFakeRobot({ tickMs: 10, speedFactor });
  const highlights: string[] = [];
  const statuses: RunStatus[] = [];
  return new Promise<{ robot: typeof robot; highlights: string[]; statuses: RunStatus[]; message?: string }>(
    (resolve) => {
      const runner = new ProgramRunner(robot, {
        onHighlight: (id) => id && highlights.push(id),
        onStatus: (s, message) => {
          statuses.push(s);
          if (s !== "running") resolve({ robot, highlights, statuses, message });
        },
      }, { songMs: 10 });
      runner.run(code);
    },
  );
}

describe("encoders", () => {
  it("handles wraparound", () => {
    expect(encoderDelta(65530, 4)).toBe(10);
    expect(encoderDelta(4, 65530)).toBe(-10);
    expect(encoderDelta(100, 300)).toBe(200);
  });
  it("90 degree turn is about 415 counts", () => {
    expect(turnCounts(90)).toBeGreaterThan(400);
    expect(turnCounts(90)).toBeLessThan(430);
  });
});

describe("code generation", () => {
  it("generates the starter program with highlight calls", () => {
    const code = generateProgram(loadWorkspace(starterProgram));
    expect(code).toContain("moveSteps(3);");
    expect(code).toContain("turn(1, 90);");
    expect(code).toContain("playSong(2);");
    expect(code).toMatch(/for \(var count = 0; count < 4; count\+\+\)/);
    expect(code).toContain("highlightBlock(");
  });

  it("ignores blocks not under the start block", () => {
    const ws = loadWorkspace({
      blocks: { languageVersion: 0, blocks: [{ type: "move_forward", fields: { STEPS: 2 } }] },
    });
    expect(generateProgram(ws)).toBe("");
  });
});

describe("runtime on the fake robot", () => {
  it("drives the starter square and ends near where it started", async () => {
    const code = generateProgram(loadWorkspace(starterProgram));
    const { robot, highlights, statuses } = await runToEnd(code);
    const p = robot.getPose();
    robot.dispose();
    expect(statuses.at(-1)).toBe("finished");
    expect(highlights.length).toBeGreaterThan(8);
    // 4 x (30 cm + right turn) is a square: back near the start, facing ~-360 deg.
    expect(Math.hypot(p.x, p.y)).toBeLessThan(60); // within 6 cm
    expect(Math.abs(p.heading + 360)).toBeLessThan(15);
  }, 20000);

  it("forward 2 steps travels about 20 cm", async () => {
    const { robot } = await runToEnd("moveSteps(2);");
    const p = robot.getPose();
    robot.dispose();
    expect(p.x).toBeGreaterThan(190);
    expect(p.x).toBeLessThan(215);
  }, 10000);

  it("STOP halts a running program", async () => {
    const robot = createFakeRobot({ tickMs: 10, speedFactor: 1 });
    const statuses: RunStatus[] = [];
    const runner = new ProgramRunner(robot, { onStatus: (s) => statuses.push(s) });
    runner.run("moveSteps(10);");
    await new Promise((r) => setTimeout(r, 300));
    runner.stop();
    const x1 = robot.getPose().x;
    await new Promise((r) => setTimeout(r, 300));
    const x2 = robot.getPose().x;
    robot.dispose();
    expect(statuses).toEqual(["running", "stopped"]);
    expect(x2 - x1).toBeLessThan(1); // not moving after STOP
  });

  it("reports an error when the robot stops sending telemetry", async () => {
    const robot = createFakeRobot({ tickMs: 10 });
    robot.dispose(); // no more telemetry
    const result = await new Promise<{ s: RunStatus; m?: string }>((resolve) => {
      const runner = new ProgramRunner(
        robot,
        { onStatus: (s, m) => s !== "running" && resolve({ s, m }) },
        { telemetryTimeoutMs: 300 },
      );
      runner.run("moveSteps(1);");
    });
    expect(result.s).toBe("error");
    expect(result.m).toMatch(/isn't answering/);
  });
});

describe("turns and diagonals", () => {
  it("turns by the degrees asked, and turn(dir) alone is still a quarter turn", async () => {
    const { robot } = await runToEnd("turn(-1, 45);");
    expect(robot.getPose().heading).toBeCloseTo(45, -0.5);
    robot.dispose();
    const old = await runToEnd("turn(1);");
    expect(old.robot.getPose().heading).toBeCloseTo(-90, -0.5);
    old.robot.dispose();
  });

  it("a step on a diagonal goes corner to corner (about 14 cm)", async () => {
    const { robot } = await runToEnd("turn(-1, 45); moveSteps(2);");
    const p = robot.getPose();
    expect(p.x).toBeGreaterThan(185); // 2 steps forward...
    expect(p.x).toBeLessThan(215);
    expect(p.y).toBeGreaterThan(185); // ...and 2 to the left
    expect(p.y).toBeLessThan(215);
    robot.dispose();
  });

  it("two 45° turns make a square corner, with normal steps again", async () => {
    const { robot } = await runToEnd("turn(1, 45); turn(1, 45); moveSteps(3);");
    const p = robot.getPose();
    expect(Math.abs(p.x)).toBeLessThan(15);
    expect(p.y).toBeLessThan(-285);
    expect(p.y).toBeGreaterThan(-315);
    robot.dispose();
  });
});
