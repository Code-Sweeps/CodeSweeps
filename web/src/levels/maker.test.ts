import { describe, expect, it } from "vitest";
import {
  addMove,
  blocksUsed,
  checkPath,
  movesToPath,
  pathToMoves,
  solutionBlockCount,
  solutionCode,
  left,
  right,
  type Move,
} from "./pathBuilder";
import {
  deleteCustomLevel,
  fromShareCode,
  loadCustomLevels,
  nextCustomId,
  saveCustomLevel,
  toShareCode,
  type KeyValueStore,
} from "./customLevels";
import type { Level } from "./types";
import { attempt, attemptPython } from "./testUtils";
import { answerFor } from "./help";
import { movesToPython } from "./pathBuilder";

const F = (steps: number): Move => ({ kind: "forward", steps });
const L: Move = left();
const R: Move = right();

function memoryStore(): KeyValueStore {
  const m = new Map<string, string>();
  return { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => void m.set(k, v) };
}

function levelFrom(moves: Move[], id = 1000): Level {
  return {
    id,
    title: "Test",
    instructions: "Test level",
    blocks: blocksUsed(moves),
    path: movesToPath(moves),
    bonusBlocks: solutionBlockCount(moves),
    custom: true,
  };
}

describe("path builder", () => {
  it("merges forwards and cancels opposite turns", () => {
    let m: Move[] = [];
    for (const x of [F(1), F(1), F(1), L, R, R]) m = addMove(m, x);
    expect(m).toEqual([F(3), R]);
  });

  it("turns moves into a path and back", () => {
    const moves = [F(4), R, F(3), L, F(2)];
    const path = movesToPath(moves);
    expect(path).toEqual([
      [0, 0],
      [4, 0],
      [4, -3],
      [6, -3],
    ]);
    expect(pathToMoves(path)).toEqual(moves);
  });

  it("allows a path that turns before driving", () => {
    expect(movesToPath([L, F(3)])).toEqual([
      [0, 0],
      [0, 3],
    ]);
  });

  it("rejects an empty path, retracing, and courses that are too big", () => {
    expect(checkPath(movesToPath([])).ok).toBe(false);
    expect(checkPath(movesToPath([F(3), L, L, F(2)])).ok).toBe(false);
    expect(checkPath(movesToPath([F(20)])).ok).toBe(false);
    expect(checkPath(movesToPath([F(5), R, F(5), R, F(5), R, F(5)])).ok).toBe(true);
  });

  it("picks the blocks the path needs", () => {
    expect(blocksUsed([F(2), R, F(1)]).sort()).toEqual(["move_forward", "turn_right"]);
    expect(blocksUsed([F(2), R, F(1), left(45), F(1)]).sort()).toEqual(["move_forward", "turn"]);
    expect(blocksUsed([F(2)])).toEqual(["move_forward"]);
    expect(solutionBlockCount([left(135), F(2), left(180)])).toBe(1 + 2 + 1 + 1);
  });

  it("45° turns add up, and a diagonal step lands on the next grid corner", () => {
    let m: Move[] = [];
    for (const x of [left(45), left(45), F(2)]) m = addMove(m, x);
    expect(m).toEqual([L, F(2)]);
    expect(addMove([left(135)], left(135))).toEqual([right(90)]);
    expect(movesToPath([left(45), F(3), right(90), F(2)])).toEqual([
      [0, 0],
      [3, 3],
      [5, 1],
    ]);
  });

  it("rebuilds the moves of a diagonal path", () => {
    const moves = [F(2), left(45), F(3), right(45), F(2)];
    expect(pathToMoves(movesToPath(moves))).toEqual(moves);
    expect(() => pathToMoves([[0, 0], [3, 1]])).toThrow();
  });

  it("spots a diagonal driven back over itself", () => {
    expect(checkPath(movesToPath([left(45), F(3), left(180), F(1)])).ok).toBe(false);
    expect(checkPath(movesToPath([left(45), F(3), right(90), F(3)])).ok).toBe(true);
  });
});

describe("teacher-made levels", () => {
  it("saves, edits, loads and deletes", () => {
    const store = memoryStore();
    const a = levelFrom([F(3)], 1000);
    expect(saveCustomLevel(a, store)).toBe(true);
    expect(saveCustomLevel({ ...a, title: "Renamed" }, store)).toBe(true);
    expect(loadCustomLevels(store)).toHaveLength(1);
    expect(loadCustomLevels(store)[0].title).toBe("Renamed");
    expect(nextCustomId(loadCustomLevels(store))).toBe(1001);
    deleteCustomLevel(1000, store);
    expect(loadCustomLevels(store)).toEqual([]);
  });

  it("ignores broken or tampered storage", () => {
    const store = memoryStore();
    store.setItem("roomba-coder.custom-levels.v1", "not json");
    expect(loadCustomLevels(store)).toEqual([]);
    store.setItem("roomba-coder.custom-levels.v1", JSON.stringify([{ id: 1, title: 5 }]));
    expect(loadCustomLevels(store)).toEqual([]);
  });

  it("round-trips a share code and rejects junk", () => {
    const lvl = { ...levelFrom([F(2), L, F(2)]), hint: "Go left", range: "starter" as const };
    const back = fromShareCode(toShareCode(lvl), 1005);
    expect(back).toMatchObject({ id: 1005, path: lvl.path, hint: "Go left", range: "starter", custom: true });
    expect(fromShareCode("hello", 1)).toBeNull();
    expect(fromShareCode(JSON.stringify({ roombaLevel: 1, title: "x" }), 1)).toBeNull();
  });

  it("a level built in the maker is solvable with its own moves", async () => {
    const moves = [F(4), R, F(3), R, F(2), L, F(2)];
    const lvl = levelFrom(moves);
    expect(checkPath(lvl.path).ok).toBe(true);
    expect(await attempt(lvl, solutionCode(moves))).toBe("goal");
  }, 20000);

  it("a level that starts with a turn is solvable", async () => {
    const moves = [L, F(4), R, F(3)];
    expect(await attempt(levelFrom(moves), solutionCode(moves))).toBe("goal");
  }, 20000);

  it("a level with diagonals is solvable with its own moves", async () => {
    const moves = [F(2), left(45), F(3), right(90), F(2), left(45), F(2)];
    const lvl = levelFrom(moves);
    expect(checkPath(lvl.path).ok).toBe(true);
    expect(await attempt(lvl, solutionCode(moves))).toBe("goal");
  }, 20000);

  it("writes the answer with the blocks kids have", () => {
    expect(movesToPython([F(12), left(135), F(2), right(180)])).toBe(
      "move_forward(10)\nmove_forward(2)\nturn_left()\nturn_left(45)\nmove_forward(2)\nturn_around()\n",
    );
  });

  it("a teacher level's worked-out answer solves it", async () => {
    const lvl = { ...levelFrom([F(3), left(45), F(2), right(135), F(3)]), blocks: ["move_forward", "turn"] };
    expect(await attemptPython(lvl, answerFor(lvl))).toBe("goal");
  }, 20000);
});
