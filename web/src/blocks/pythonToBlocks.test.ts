import { describe, expect, it } from "vitest";
import * as Blockly from "blockly";
import { defineBlocks, generateProgram } from "./blocks";
import { generatePython } from "./python";
import { COMMANDS, compilePython, lineOfBlockId, pythonToBlocks } from "./pythonToBlocks";
import { starterProgram, toolbox } from "./toolbox";

function load(json: object): Blockly.Workspace {
  defineBlocks();
  const ws = new Blockly.Workspace();
  Blockly.serialization.workspaces.load(json, ws);
  return ws;
}

/** Block ids differ between the two paths; the code should not. */
const withoutIds = (js: string) => js.replace(/highlightBlock\('[^']*'\);\n/g, "");

const messages = (src: string, allowed: string[] | null = null) =>
  pythonToBlocks(src, allowed).errors.map((e) => e.message);

describe("advanced mode: Python back to blocks", () => {
  it("turns the starter program's Python back into the same blocks", () => {
    const python = generatePython(load(starterProgram));
    const { json, errors } = pythonToBlocks(python);
    expect(errors).toEqual([]);
    expect(generatePython(load(json))).toBe(python);
  });

  it("runs the same JavaScript as the blocks", () => {
    const fromBlocks = generateProgram(load(starterProgram));
    const compiled = compilePython(generatePython(load(starterProgram)));
    expect(withoutIds(compiled.program)).toBe(withoutIds(fromBlocks));
    expect(compiled.blockCount).toBe(5);
  });

  it("reads every command, nested loops, pass and comments", () => {
    const src = [
      "# zig zag",
      "move_backward(2)",
      "for i in range(2):",
      "    turn_left()  # spin",
      "    for j in range(3):",
      "        wait(1.5)",
      "for k in range(5):",
      "    pass",
      "play_song('oh no')",
      "",
    ].join("\n");
    const { json, errors } = pythonToBlocks(src);
    expect(errors).toEqual([]);
    expect(generatePython(load(json))).toBe(
      [
        "# when Run is pressed",
        "move_backward(2)",
        "for count in range(2):",
        "    turn_left()",
        "    for count2 in range(3):",
        "        wait(1.5)",
        "for count3 in range(5):",
        "    pass",
        "play_song('oh no')",
        "",
      ].join("\n"),
    );
  });

  it("names each block after its line, so the editor can light it up", () => {
    const code = compilePython("turn_left()\n\nturn_right()\n").program;
    const ids = [...code.matchAll(/highlightBlock\('([^']*)'\)/g)].map((m) => m[1]);
    expect(ids.map(lineOfBlockId)).toEqual([null, 1, 3]); // the start block has no line
  });

  it("explains mistakes with the line number", () => {
    expect(messages("jump()")).toEqual([expect.stringMatching(/^Line 1: I don't know jump\(\)/)]);
    expect(messages("turn_left()\nmove_forward(")[0]).toMatch(/^Line 2: something isn't finished/);
    expect(messages("move_forward(20)")[0]).toMatch(/whole number from 1 to 10/);
    expect(messages("move_forward()")[0]).toMatch(/needs one thing/);
    expect(messages("turn_left(3)")[0]).toMatch(/turns by 45, 90, 135/);
    expect(messages("turn_right(30)")[0]).toMatch(/turns by 45, 90, 135/);
    expect(messages("play_song('happy', 2)")[0]).toMatch(/needs one thing/);
    expect(messages("wait(0.3)")[0]).toMatch(/seconds from 0.5 to 10/);
    expect(messages("play_song('jazz')")[0]).toMatch(/pick a song: 'happy'/);
    expect(messages("x = 5")[0]).toMatch(/only knows robot commands and for loops/);
    expect(messages("for i in [1, 2]:\n    turn_left()")[0]).toMatch(/a loop looks like this/);
  });

  it("turns by 90 degrees unless told otherwise", () => {
    const code = compilePython("turn_left()\nturn_right(45)\nturn_left(360)\n").program;
    expect(code).toContain("turn(-1, 90);");
    expect(code).toContain("turn(1, 45);");
    expect(code).toContain("turn(-1, 360);");
  });

  it("old levels that list turn_left / turn_right still allow turns", () => {
    expect(messages("turn_right(45)\nturn_left()", ["move_forward", "turn_left", "turn_right"])).toEqual([]);
  });

  it("keeps to the blocks a level allows", () => {
    expect(messages("move_forward(2)\nturn_left()", ["move_forward"])).toEqual([
      "Line 2: this level doesn't use turn_left. Try: move_forward(3)",
    ]);
    expect(messages("for i in range(2):\n    move_forward(1)", ["move_forward"])[0]).toMatch(
      /doesn't use for loops/,
    );
  });

  it("gives no program when there are mistakes", () => {
    const compiled = compilePython("jump()");
    expect(compiled.program).toBe("");
    expect(compiled.errors).toHaveLength(1);
  });

  it("can type every block in the toolbox", () => {
    const typed = new Set(["when_run", "repeat_times", ...Object.values(COMMANDS).map((c) => c.type)]);
    const types = toolbox.contents.flatMap((c) => c.contents.map((b) => b.type));
    expect(types.filter((t) => !typed.has(t))).toEqual([]);
  });
});
