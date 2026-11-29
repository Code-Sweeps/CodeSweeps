import { describe, expect, it } from "vitest";
import { LEVELS, RANGES } from "./levels";
import { attempt as attemptLevel } from "./testUtils";

const attempt = (levelIndex: number, code: string) => attemptLevel(LEVELS[levelIndex], code);

const SOLUTIONS = [
  // Starter
  "moveSteps(6);",
  "moveSteps(5); turn(1); moveSteps(4);",
  "moveSteps(3); turn(-1); moveSteps(4); turn(1); moveSteps(3);",
  // Explorer
  "for (var i = 0; i < 2; i++) { moveSteps(3); turn(1); moveSteps(3); turn(-1); } moveSteps(3);",
  "for (var i = 0; i < 4; i++) { moveSteps(5); turn(1); }",
  "for (var i = 0; i < 3; i++) { moveSteps(2); turn(-1); moveSteps(2); turn(1); }",
  // Master
  "moveSteps(6); turn(-1); moveSteps(5); turn(-1); moveSteps(4); turn(-1); moveSteps(3); playSong(2);",
  "for (var i = 0; i < 2; i++) { moveSteps(8); turn(1); moveSteps(4); turn(1); }",
  "for (var i = 0; i < 3; i++) { moveSteps(2); turn(-1); moveSteps(2); turn(1); moveSteps(2); turn(1); moveSteps(2); turn(-1); }",
];


// Each level is driven on the pretend robot (5x real speed); the slowest takes
// ~14 s on its own. With every test file running at once on a busy laptop they
// take longer, so the limit leaves room (#66).
const LEVEL_TIMEOUT_MS = 60_000;

describe("levels", () => {
  it("every built-in level has a solution and a range", () => {
    expect(SOLUTIONS).toHaveLength(LEVELS.length);
    for (const l of LEVELS) expect(RANGES.map((r) => r.id)).toContain(l.range);
  });

  it("has three levels in every range, numbered in order", () => {
    for (const r of RANGES) expect(LEVELS.filter((l) => l.range === r.id)).toHaveLength(3);
    expect(LEVELS.map((l) => l.id)).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9]);
  });

  LEVELS.forEach((level, i) => {
    it(`level ${level.id} (${level.title}) is solvable`, async () => {
      expect(await attempt(i, SOLUTIONS[i])).toBe("goal");
    }, LEVEL_TIMEOUT_MS);
  });

  it("turning the wrong way leaves the path", async () => {
    expect(await attempt(1, "moveSteps(5); turn(-1); moveSteps(4);")).toBe("off");
  }, LEVEL_TIMEOUT_MS);

  it("driving too far leaves the path", async () => {
    expect(await attempt(0, "moveSteps(9);")).toBe("off");
  }, LEVEL_TIMEOUT_MS);

  it("stopping short misses the star", async () => {
    expect(await attempt(0, "moveSteps(3);")).toBe("short");
  }, LEVEL_TIMEOUT_MS);

  it("only the exact number of steps lands on the star", async () => {
    expect(await attempt(0, "moveSteps(5);")).toBe("short");
    expect(await attempt(0, "moveSteps(6);")).toBe("goal");
    expect(await attempt(0, "moveSteps(7);")).toBe("past");
  }, 30000);

  it("one step too many or too few on the last leg misses, after a turn too", async () => {
    expect(await attempt(1, "moveSteps(5); turn(1); moveSteps(3);")).toBe("short");
    expect(await attempt(1, "moveSteps(5); turn(1); moveSteps(5);")).toBe("past");
  }, 30000);

  it("can't win the square by not moving (start = end)", async () => {
    expect(await attempt(4, "playSong(0);")).toBe("short");
  }, LEVEL_TIMEOUT_MS);

  it("can't win the square by going only partway", async () => {
    expect(await attempt(4, "moveSteps(5); turn(1); moveSteps(5);")).toBe("short");
  }, LEVEL_TIMEOUT_MS);
});
