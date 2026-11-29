import { describe, expect, it } from "vitest";
import * as Blockly from "blockly";
import { defineBlocks, generateProgram, setTaughtObjects } from "../blocks/blocks";
import { starterProgram } from "../blocks/toolbox";
import { createFakeRobot } from "../robot/fakeRobot";
import { encoderDelta, turnCounts } from "../robot/encoders";
import { ProgramRunner, STABLE_FRAMES, type RunStatus } from "./runtime";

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

// ---------------------------------------------------------------- seeing

/** A stand-in for the vision module: the test says what the robot sees, frame by frame. */
function fakeVision() {
  const listeners = new Set<(p: { variable: string | null; confidence: number }) => void>();
  return {
    onPrediction(cb: (p: { variable: string | null; confidence: number }) => void) {
      listeners.add(cb);
      return () => void listeners.delete(cb);
    },
    /** One camera frame in which the robot sees `variable` (null = nothing). */
    see(variable: string | null, frames = 1) {
      for (let i = 0; i < frames; i++) for (const cb of listeners) cb({ variable, confidence: variable ? 1 : 0 });
    },
    get listening() {
      return listeners.size > 0;
    },
  };
}

function seeingSetup(code: string, opts: { speedFactor?: number } = {}) {
  const commands: string[] = [];
  const robot = createFakeRobot({ tickMs: 10, speedFactor: opts.speedFactor ?? 5, onCommand: (m) => commands.push(m) });
  const vision = fakeVision();
  const statuses: RunStatus[] = [];
  const runner = new ProgramRunner(robot, { onStatus: (s) => statuses.push(s) }, { songMs: 10 }, vision);
  runner.run(code);
  const songs = () => commands.filter((c) => c.startsWith("sound")).length;
  return { robot, vision, statuses, runner, commands, songs };
}

const pause = (ms: number) => new Promise((r) => setTimeout(r, ms));
const WHEN_BOTTLE = 'function on_see_0() {\n  __events();\n  playSong(0);\n}\nonSee("water_bottle", on_see_0);\n';

describe("runtime: when I see", () => {
  it("does not fire on two frames of an object, and does on the third", async () => {
    const t = seeingSetup(WHEN_BOTTLE);
    await pause(50);
    t.vision.see("water_bottle", STABLE_FRAMES - 1);
    await pause(100);
    expect(t.songs()).toBe(0);
    t.vision.see("water_bottle");
    await pause(100);
    expect(t.songs()).toBe(1);
    t.runner.stop();
    t.robot.dispose();
  });

  it("fires once while the object stays in view, and again after it was lost and seen again", async () => {
    const t = seeingSetup(WHEN_BOTTLE);
    await pause(50);
    t.vision.see("water_bottle", 10);
    await pause(100);
    expect(t.songs()).toBe(1);
    t.vision.see(null);
    t.vision.see("water_bottle", STABLE_FRAMES);
    await pause(100);
    expect(t.songs()).toBe(2);
    t.runner.stop();
    t.robot.dispose();
  });

  it("ignores a single wrong frame of another object", async () => {
    const t = seeingSetup(WHEN_BOTTLE);
    await pause(50);
    t.vision.see("apple", STABLE_FRAMES);
    t.vision.see("water_bottle", 1);
    await pause(100);
    expect(t.songs()).toBe(0);
    t.runner.stop();
    t.robot.dispose();
  });

  it("keeps running after the main program ends, waiting for the object, until STOP", async () => {
    const t = seeingSetup(WHEN_BOTTLE + "__events();\nturn(1);\n");
    await pause(600);
    expect(t.statuses).toEqual(["running"]);
    expect(t.vision.listening).toBe(true);
    t.vision.see("water_bottle", STABLE_FRAMES);
    await pause(100);
    expect(t.songs()).toBe(1);
    t.runner.stop();
    expect(t.statuses).toEqual(["running", "stopped"]);
    expect(t.vision.listening).toBe(false);
    t.robot.dispose();
  });

  it("STOP drops the handlers: a sighting afterwards does nothing", async () => {
    const t = seeingSetup(WHEN_BOTTLE);
    await pause(50);
    t.runner.stop();
    t.vision.see("water_bottle", STABLE_FRAMES);
    await pause(100);
    expect(t.songs()).toBe(0);
    t.robot.dispose();
  });

  it("ends the move in progress so the robot reacts straight away", async () => {
    const t = seeingSetup(WHEN_BOTTLE + "__events();\nmoveSteps(10);\n__events();\nturn(1);\n", { speedFactor: 1 });
    await pause(200);
    t.vision.see("water_bottle", STABLE_FRAMES);
    await pause(150);
    expect(t.songs()).toBe(1);
    // A full 10 steps is 1000 mm; it was cut short well before that.
    expect(t.robot.getPose().x).toBeLessThan(200);
    t.runner.stop();
    t.robot.dispose();
  });

  it("STOP halts at once while a 'when I see' stack is waiting", async () => {
    const code = 'function on_see_0() {\n  wait(5);\n  playSong(1);\n}\nonSee("water_bottle", on_see_0);\n';
    const t = seeingSetup(code);
    await pause(50);
    t.vision.see("water_bottle", STABLE_FRAMES);
    await pause(100);
    t.runner.stop();
    await pause(100);
    expect(t.statuses).toEqual(["running", "stopped"]);
    expect(t.songs()).toBe(0);
    t.robot.dispose();
  });

  it("lets a 'when I see' stack finish before starting the next one", async () => {
    const code =
      'function on_see_0() {\n  __events();\n  moveSteps(2);\n  __events();\n  playSong(0);\n}\nonSee("water_bottle", on_see_0);\n' +
      'function on_see_1() {\n  __events();\n  playSong(1);\n}\nonSee("apple", on_see_1);\n';
    const t = seeingSetup(code);
    await pause(50);
    t.vision.see("water_bottle", STABLE_FRAMES);
    await pause(60); // the bottle stack is now driving
    t.vision.see("apple", STABLE_FRAMES);
    await pause(1200);
    expect(t.commands.filter((c) => c.startsWith("sound"))).toEqual(["sound 0", "sound 1"]);
    expect(t.robot.getPose().x).toBeGreaterThan(150); // the two steps were not cut short
    t.runner.stop();
    t.robot.dispose();
  }, 10000);

  it("runs the demo: when I see water_bottle, play the happy song and turn around", async () => {
    setTaughtObjects(() => ["water_bottle"]);
    const code = generateProgram(
      loadWorkspace({
        blocks: {
          languageVersion: 0,
          blocks: [
            {
              type: "when_i_see",
              fields: { OBJECT: "water_bottle" },
              next: {
                block: {
                  type: "play_song",
                  fields: { SONG: "0" },
                  next: { block: { type: "turn_right", next: { block: { type: "turn_right" } } } },
                },
              },
            },
          ],
        },
      }),
    );
    setTaughtObjects(() => []);
    const t = seeingSetup(code);
    await pause(50);
    t.vision.see("water_bottle", STABLE_FRAMES);
    await pause(2500);
    expect(t.commands).toContain("sound 0");
    expect(Math.abs(t.robot.getPose().heading + 180)).toBeLessThan(15);
    expect(t.statuses).toEqual(["running"]);
    t.runner.stop();
    t.robot.dispose();
  }, 10000);
});

describe("runtime: if I see", () => {
  const IF_BOTTLE = 'if (seesNow("water_bottle")) {\n  playSong(0);\n} else {\n  playSong(1);\n}\n';

  it("takes the first branch when the robot sees the object right now", async () => {
    const t = seeingSetup(IF_BOTTLE);
    t.vision.see("water_bottle");
    await pause(150);
    expect(t.commands).toContain("sound 0");
    expect(t.statuses.at(-1)).toBe("finished");
    t.robot.dispose();
  });

  it("takes the else branch when it sees nothing or something else", async () => {
    const t = seeingSetup(IF_BOTTLE);
    t.vision.see("apple");
    await pause(150);
    expect(t.commands).toContain("sound 1");
    t.robot.dispose();
  });

  it("waits for the first camera frame instead of guessing", async () => {
    const t = seeingSetup(IF_BOTTLE);
    await pause(150);
    expect(t.songs()).toBe(0);
    t.vision.see("water_bottle");
    await pause(150);
    expect(t.commands).toContain("sound 0");
    t.robot.dispose();
  });

  it("answers no when the camera never sends a frame", async () => {
    const robot = createFakeRobot({ tickMs: 10 });
    const commands: string[] = [];
    const quiet = createFakeRobot({ tickMs: 10, onCommand: (m) => commands.push(m) });
    robot.dispose();
    const runner = new ProgramRunner(quiet, {}, { songMs: 10, firstFrameMs: 100 }, fakeVision());
    runner.run(IF_BOTTLE);
    await pause(300);
    expect(commands).toContain("sound 1");
    quiet.dispose();
  });
});

describe("runtime without Seeing blocks", () => {
  it("never turns the camera's models on", async () => {
    const t = seeingSetup("__events();\nturn(1);\n");
    expect(t.vision.listening).toBe(false);
    await pause(700);
    expect(t.statuses).toEqual(["running", "finished"]);
    t.robot.dispose();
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
