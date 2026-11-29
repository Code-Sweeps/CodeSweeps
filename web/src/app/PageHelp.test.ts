import { describe, expect, it } from "vitest";
import { PAGE_HELP_STEPS } from "./pageHelpSteps";
import { applyProgramForTest } from "./TutorialPreview";

describe("PAGE_HELP_STEPS", () => {
  it("stays on Free play and covers blocks, arena, run, teach", () => {
    expect(PAGE_HELP_STEPS.every((s) => s.route.page === "free")).toBe(true);
    expect(PAGE_HELP_STEPS.map((s) => s.target)).toEqual([
      "play-goal",
      "play-blocks",
      "play-arena",
      "",
      "play-run",
      "play-teach",
    ]);
    expect(PAGE_HELP_STEPS.some((s) => s.demo === "blocks")).toBe(true);
  });
});

describe("tutorial robot preview", () => {
  it("moves forward when a forward block is added", () => {
    const { robot, trail } = applyProgramForTest(["forward"]);
    expect(robot.row).toBe(2); // started at row 3, facing up
    expect(robot.col).toBe(2);
    expect(trail).toHaveLength(2);
  });

  it("turns then moves so a block change changes the path", () => {
    const a = applyProgramForTest(["forward"]);
    const b = applyProgramForTest(["right", "forward"]);
    expect(a.robot.col).not.toBe(b.robot.col);
  });
});

/** Keep ViewSwitch import type-only path honest for the steps file. */
describe("help views", () => {
  it("keeps Code view so the arena stays on screen", () => {
    expect(PAGE_HELP_STEPS.every((s) => s.view === "code")).toBe(true);
  });
});
