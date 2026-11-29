import { createFakeRobot } from "../robot/fakeRobot";
import { Odometry, withCommandTracking } from "./odometry";
import { ProgramRunner } from "../runtime/runtime";
import { compilePython } from "../blocks/pythonToBlocks";
import { LevelJudge, overBlockLimit, type Verdict } from "./judge";
import type { Level } from "./types";

export type Outcome = Verdict["kind"] | "too-many-blocks";

/**
 * Runs JS code on the fake robot exactly like the play page does, and judges it.
 * With `earlier`, that program runs first and `code` is the next try: as when
 * Run is pressed again, the robot drives back to the start and sets off at once.
 */
export function attempt(level: Level, code: string, earlier?: string): Promise<Outcome> {
  const fake = createFakeRobot({ tickMs: 10, speedFactor: 5 });
  const robot = withCommandTracking(fake);
  const odo = new Odometry();
  const judge = new LevelJudge(level);
  return new Promise((resolve) => {
    let running = true;
    let judging = earlier === undefined;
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
          if (s !== "finished") return;
          if (judging) {
            done(judge.finish(odo.pose).kind);
            return;
          }
          // The next press of Run (PlayPage's goBack): rewind, then start from the start.
          setTimeout(() => {
            runner.rewind(() => {
              fake.reset();
              odo.reset();
              judge.reset();
              judging = true;
              runner.run(code);
            });
          }, 0);
        },
      },
      { songMs: 10, rewindMaxSpeed: 500 },
    );
    const off = robot.onTelemetry((t) => {
      const p = odo.update(t, robot.lastLeft, robot.lastRight);
      if (running && judging && judge.update(p) === "off") {
        runner.stop();
        done("off");
      }
    });
    const offSound = robot.onSound((id) => {
      if (judging) judge.heard(id, odo.pose);
    });
    runner.run(earlier ?? code);
  });
}

/**
 * Like the play page with advanced (Python) mode: checks the block limit, then runs.
 * `earlierSrc` is a try made just before this one (see `attempt`).
 */
export function attemptPython(level: Level, src: string, earlierSrc?: string): Promise<Outcome> {
  const compiled = compilePython(src, level.blocks);
  if (compiled.errors.length > 0) throw new Error(compiled.errors[0].message);
  if (overBlockLimit(level, compiled.blockCount) !== null) return Promise.resolve("too-many-blocks");
  const earlier = earlierSrc === undefined ? undefined : compilePython(earlierSrc, level.blocks);
  if (earlier && earlier.errors.length > 0) throw new Error(earlier.errors[0].message);
  return attempt(level, compiled.program, earlier?.program);
}

/** Blocks a Python program turns into, start block included. */
export function blockCount(level: Level, src: string): number {
  return compilePython(src, level.blocks).blockCount;
}
