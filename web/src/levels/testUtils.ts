import { createFakeRobot } from "../robot/fakeRobot";
import { Odometry, withCommandTracking } from "./odometry";
import { ProgramRunner } from "../runtime/runtime";
import { GOAL_RADIUS_MM, pathMm, toleranceMm } from "./levels";
import { PathTracker } from "./pathTracker";
import type { Level } from "./types";

export type Outcome = "goal" | "off" | "short" | "past";

/** Runs code on the fake robot exactly like the play page does, and judges it. */
export function attempt(level: Level, code: string): Promise<Outcome> {
  const fake = createFakeRobot({ tickMs: 10, speedFactor: 5 });
  const robot = withCommandTracking(fake);
  const odo = new Odometry();
  const tracker = new PathTracker(pathMm(level), toleranceMm(level), GOAL_RADIUS_MM);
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
          if (s === "finished") done(tracker.reachedGoal(odo.pose) ? "goal" : tracker.miss(odo.pose));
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
