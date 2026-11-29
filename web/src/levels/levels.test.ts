import { describe, expect, it } from "vitest";
import { LEVELS, RANGES } from "./levels";
import { attempt as attemptLevel, attemptPython, blockCount } from "./testUtils";
import { overBlockLimit } from "./judge";

const attempt = (levelIndex: number, code: string) => attemptLevel(LEVELS[levelIndex], code);

// Python mode, so the tests see real block counts. Indent with 4 spaces.
const py = (...lines: string[]) => lines.join("\n") + "\n";
const SOLUTIONS = [
  // Starter
  py("move_forward(6)"),
  py("move_forward(5)", "turn_right()", "move_forward(4)"),
  py("move_forward(4)", "turn_left()", "move_forward(3)", 'play_song("beep beep")'),
  // Explorer
  py(
    "for count in range(2):",
    "    move_forward(3)",
    "    turn_right()",
    "    move_forward(3)",
    "    turn_left()",
    "move_forward(3)",
  ),
  py("for count in range(4):", "    move_forward(5)", "    turn_right()"),
  py("move_forward(2)", "turn_left(45)", "move_forward(4)", "turn_right(45)", "move_forward(2)", 'play_song("happy")'),
  // Master
  py(
    "move_forward(4)",
    'play_song("beep beep")',
    "turn_right()",
    "move_forward(4)",
    'play_song("happy")',
    "turn_left()",
    "move_forward(4)",
  ),
  py("turn_left(45)", "for count in range(4):", "    move_forward(3)", "    turn_right()"),
  py(
    "for count in range(3):",
    "    turn_left(45)",
    "    move_forward(2)",
    "    turn_right()",
    "    move_forward(2)",
    "    turn_left(45)",
    'play_song("victory")',
  ),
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
      expect(await attemptPython(level, SOLUTIONS[i])).toBe("goal");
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

  it("every level offers at least one block its solution doesn't use", () => {
    LEVELS.forEach((level, i) => {
      const used = new Set(
        [...SOLUTIONS[i].matchAll(/(move_forward|move_backward|turn|play_song|for |wait)/g)].map((m) => m[1]),
      );
      expect(level.blocks.length, `level ${level.id}`).toBeGreaterThan(used.size);
    });
  });

  it("solutions fit their block limits and win the bonus", () => {
    LEVELS.forEach((level, i) => {
      const n = blockCount(level, SOLUTIONS[i]);
      if (level.maxBlocks !== undefined) expect(n, `level ${level.id}`).toBeLessThanOrEqual(level.maxBlocks);
      if (level.bonusBlocks !== undefined) expect(n, `level ${level.id}`).toBeLessThanOrEqual(level.bonusBlocks);
    });
  });

  it("block limits need a repeat: writing every move out is too many", async () => {
    const square = LEVELS[4];
    const longhand = py(...Array.from({ length: 4 }, () => ["move_forward(5)", "turn_right()"]).flat());
    expect(overBlockLimit(square, blockCount(square, longhand))).toBe(5);
    expect(await attemptPython(square, longhand)).toBe("too-many-blocks");
  }, LEVEL_TIMEOUT_MS);

  describe("🔔 spots", () => {
    const bell = LEVELS[2]; // play "beep beep" on the star
    const mail = LEVELS[6]; // two bells along the way

    it("reaching the star without the song isn't enough", async () => {
      expect(await attemptPython(bell, py("move_forward(4)", "turn_left()", "move_forward(3)"))).toBe("silent");
    }, LEVEL_TIMEOUT_MS);

    it("the wrong song doesn't count", async () => {
      expect(
        await attemptPython(bell, py("move_forward(4)", "turn_left()", "move_forward(3)", 'play_song("happy")')),
      ).toBe("wrong-song");
    }, LEVEL_TIMEOUT_MS);

    it("the song has to play on the 🔔, not somewhere else", async () => {
      expect(
        await attemptPython(bell, py("move_forward(2)", 'play_song("beep beep")', "move_forward(2)", "turn_left()", "move_forward(3)")),
      ).toBe("silent");
    }, LEVEL_TIMEOUT_MS);

    it("extra songs elsewhere are fine", async () => {
      expect(
        await attemptPython(
          bell,
          py('play_song("victory")', "move_forward(4)", "turn_left()", "move_forward(3)", 'play_song("beep beep")'),
        ),
      ).toBe("goal");
    }, LEVEL_TIMEOUT_MS);

    it("every 🔔 needs its own song", async () => {
      const onlyFirst = py(
        "move_forward(4)",
        'play_song("beep beep")',
        "turn_right()",
        "move_forward(4)",
        "turn_left()",
        "move_forward(4)",
      );
      expect(await attemptPython(mail, onlyFirst)).toBe("silent");
    }, LEVEL_TIMEOUT_MS);
  });
});
