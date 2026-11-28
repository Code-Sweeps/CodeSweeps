import { describe, expect, it } from "vitest";
import { createFakeRobot } from "../../robot/fakeRobot";
import { Odometry, withCommandTracking } from "../../robot/odometry";
import { ProgramRunner } from "../../runtime/runtime";
import { LEVELS, pathMm, toleranceMm } from "./levels";
import { PathTracker } from "./pathTracker";

type Outcome = "goal" | "off" | "missed";

/** Runs code on the fake robot exactly like the app does, and judges it. */
function attempt(levelIndex: number, code: string): Promise<Outcome> {
  const level = LEVELS[levelIndex];
  const fake = createFakeRobot({ tickMs: 10, speedFactor: 5 });
  const robot = withCommandTracking(fake);
  const odo = new Odometry();
  const tracker = new PathTracker(pathMm(level), toleranceMm(level));
  return new Promise((resolve) => {
    let running = true;
    const done = (o: Outcome) => {
      running = false;
      off();
      fake.dispose();
      resolve(o);
    };
    const runner = new ProgramRunner(
      robot,
      {
        onStatus: (s) => {
          if (s === "finished") done(tracker.reachedGoal(odo.pose) ? "goal" : "missed");
        },
      },
      { songMs: 10 },
    );
    const off = robot.onTelemetry((t) => {
      const p = odo.update(t, robot.lastLeft, robot.lastRight);
      if (running && tracker.update(p).state === "off") {
        runner.stop();
        done("off");
      }
    });
    runner.run(code);
  });
}

const SOLUTIONS = [
  "moveSteps(6);",
  "moveSteps(5); turn(1); moveSteps(4);",
  "for (var i = 0; i < 2; i++) { moveSteps(3); turn(1); moveSteps(3); turn(-1); } moveSteps(3);",
  "for (var i = 0; i < 4; i++) { moveSteps(5); turn(1); }",
  "moveSteps(6); turn(-1); moveSteps(5); turn(-1); moveSteps(4); turn(-1); moveSteps(3); playSong(2);",
];

describe("levels", () => {
  LEVELS.forEach((level, i) => {
    it(`level ${level.id} (${level.title}) is solvable`, async () => {
      expect(await attempt(i, SOLUTIONS[i])).toBe("goal");
    }, 20000);
  });

  it("turning the wrong way leaves the path", async () => {
    expect(await attempt(1, "moveSteps(5); turn(-1); moveSteps(4);")).toBe("off");
  }, 20000);

  it("driving too far leaves the path", async () => {
    expect(await attempt(0, "moveSteps(9);")).toBe("off");
  }, 20000);

  it("stopping short misses the star", async () => {
    expect(await attempt(0, "moveSteps(3);")).toBe("missed");
  }, 20000);

  it("can't win the square by not moving (start = end)", async () => {
    expect(await attempt(3, "playSong(0);")).toBe("missed");
  }, 20000);

  it("can't win the square by going only partway", async () => {
    expect(await attempt(3, "moveSteps(5); turn(1); moveSteps(5);")).toBe("missed");
  }, 20000);
});
