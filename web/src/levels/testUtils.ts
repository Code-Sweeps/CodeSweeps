import { createFakeRobot } from "../robot/fakeRobot";
import { Odometry, withCommandTracking } from "./odometry";
import { ProgramRunner } from "../runtime/runtime";
import { compilePython } from "../blocks/pythonToBlocks";
import { LevelJudge, overBlockLimit, type Verdict } from "./judge";
import type { Level } from "./types";

export type Outcome = Verdict["kind"] | "too-many-blocks";

/** Runs JS code on the fake robot exactly like the play page does, and judges it. */
export function attempt(level: Level, code: string): Promise<Outcome> {
  const fake = createFakeRobot({ tickMs: 10, speedFactor: 5 });
  const robot = withCommandTracking(fake);
  const odo = new Odometry();
  const judge = new LevelJudge(level);
  return new Promise((resolve) => {
    let running = true;
    const done = (o: Outcome) => {
      running = false;
      off();
      offSound();
      fake.dispose();
      resolve(o);
    };
    const runner = new ProgramRunner(
      robot,
      {
        onStatus: (s) => {
          if (s === "finished") done(judge.finish(odo.pose).kind);
        },
      },
      { songMs: 10 },
    );
    const off = robot.onTelemetry((t) => {
      const p = odo.update(t, robot.lastLeft, robot.lastRight);
      if (running && judge.update(p) === "off") {
        runner.stop();
        done("off");
      }
    });
    const offSound = robot.onSound((id) => judge.heard(id, odo.pose));
    runner.run(code);
  });
}

/** Like the play page with advanced (Python) mode: checks the block limit, then runs. */
export function attemptPython(level: Level, src: string): Promise<Outcome> {
  const compiled = compilePython(src, level.blocks);
  if (compiled.errors.length > 0) throw new Error(compiled.errors[0].message);
  if (overBlockLimit(level, compiled.blockCount) !== null) return Promise.resolve("too-many-blocks");
  return attempt(level, compiled.program);
}

/** Blocks a Python program turns into, start block included. */
export function blockCount(level: Level, src: string): number {
  return compilePython(src, level.blocks).blockCount;
}
