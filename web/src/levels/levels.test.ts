import { describe, expect, it } from "vitest";
import { LEVELS, RANGES } from "./levels";
import { attempt as attemptLevel, attemptPython, blockCount } from "./testUtils";
import { overBlockLimit } from "./judge";
import { ANSWER_AFTER_FAILS, answerFor, hintsFor, unlockedHints } from "./help";

const attempt = (levelIndex: number, code: string) => attemptLevel(LEVELS[levelIndex], code);

// Each level's answer (the one kids see after 3 tries) is its solution, in
// Python mode, so the tests see real block counts.
const py = (...lines: string[]) => lines.join("\n") + "\n";
const SOLUTIONS = LEVELS.map((l) => l.answer ?? "");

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
    }, 20000);
  });

  it("turning the wrong way leaves the path", async () => {
    expect(await attempt(1, "moveSteps(5); turn(-1); moveSteps(4);")).toBe("off");
  }, 20000);

  it("driving too far leaves the path", async () => {
    expect(await attempt(0, "moveSteps(9);")).toBe("off");
  }, 20000);

  it("stopping short misses the star", async () => {
    expect(await attempt(0, "moveSteps(3);")).toBe("short");
  }, 20000);

  it("only the exact number of steps lands on the star", async () => {
    expect(await attempt(0, "moveSteps(5);")).toBe("short");
    expect(await attempt(0, "moveSteps(6);")).toBe("goal");
    expect(await attempt(0, "moveSteps(7);")).toBe("past");
  }, 30000);

  it("one step too many or too few on the last leg misses, after a turn too", async () => {
    expect(await attempt(1, "moveSteps(5); turn(1); moveSteps(3);")).toBe("short");
    expect(await attempt(1, "moveSteps(5); turn(1); moveSteps(5);")).toBe("past");
  }, 30000);

  it("a try right after another one is judged the same as a first try", async () => {
    // Run pressed with the robot away from the start: it drives back, then sets
    // off at once. Six diagonals, so a small heading error at the start adds up.
    const mountains = LEVELS[8];
    const zigzag = py(
      "turn_left(45)",
      "for count in range(3):",
      "    move_forward(2)",
      "    turn_right()",
      "    move_forward(2)",
      "    turn_left()",
      'play_song("victory")',
    );
    expect(await attemptPython(mountains, zigzag, py("move_forward(1)", "turn_right()"))).toBe("goal");
    expect(await attemptPython(mountains, zigzag, zigzag)).toBe("goal");
  }, 40000);

  it("can't win the square by not moving (start = end)", async () => {
    expect(await attempt(4, "playSong(0);")).toBe("short");
  }, 20000);

  it("can't win the square by going only partway", async () => {
    expect(await attempt(4, "moveSteps(5); turn(1); moveSteps(5);")).toBe("short");
  }, 20000);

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
  }, 20000);

  describe("bell spots", () => {
    const bell = LEVELS[2]; // play "beep beep" on the star
    const mail = LEVELS[6]; // two bells along the way

    it("reaching the star without the song isn't enough", async () => {
      expect(await attemptPython(bell, py("move_forward(4)", "turn_left()", "move_forward(3)"))).toBe("silent");
    }, 20000);

    it("the wrong song doesn't count", async () => {
      expect(
        await attemptPython(bell, py("move_forward(4)", "turn_left()", "move_forward(3)", 'play_song("happy")')),
      ).toBe("wrong-song");
    }, 20000);

    it("the song has to play on the bell, not somewhere else", async () => {
      expect(
        await attemptPython(bell, py("move_forward(2)", 'play_song("beep beep")', "move_forward(2)", "turn_left()", "move_forward(3)")),
      ).toBe("silent");
    }, 20000);

    it("extra songs elsewhere are fine", async () => {
      expect(
        await attemptPython(
          bell,
          py('play_song("victory")', "move_forward(4)", "turn_left()", "move_forward(3)", 'play_song("beep beep")'),
        ),
      ).toBe("goal");
    }, 20000);

    it("every bell needs its own song", async () => {
      const onlyFirst = py(
        "move_forward(4)",
        'play_song("beep beep")',
        "turn_right()",
        "move_forward(4)",
        "turn_left()",
        "move_forward(4)",
      );
      expect(await attemptPython(mail, onlyFirst)).toBe("silent");
    }, 20000);
  });

  describe("help", () => {
    it("every built-in level has at least two hints and an answer", () => {
      for (const l of LEVELS) {
        expect(hintsFor(l).length, `level ${l.id}`).toBeGreaterThanOrEqual(2);
        expect(answerFor(l), `level ${l.id}`).not.toBe("");
      }
    });

    it("opens one more hint per failed try", () => {
      const l = LEVELS[0];
      expect(unlockedHints(l, 0)).toEqual([]);
      expect(unlockedHints(l, 1)).toEqual([hintsFor(l)[0]]);
      expect(unlockedHints(l, 2)).toEqual(hintsFor(l).slice(0, 2));
      expect(unlockedHints(l, 9)).toEqual(hintsFor(l));
      expect(ANSWER_AFTER_FAILS).toBe(3);
    });

    it("a teacher level with one hint uses it", () => {
      expect(hintsFor({ ...LEVELS[0], hints: undefined, hint: "Go up" })).toEqual(["Go up"]);
    });
  });
});
