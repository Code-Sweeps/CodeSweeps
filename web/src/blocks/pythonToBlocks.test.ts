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
    expect(messages("turn_left(3)")[0]).toMatch(/turns by 45 or 90/);
    expect(messages("turn_right(135)")[0]).toMatch(/turn_around\(\)/);
    expect(messages("turn_around(2)")[0]).toMatch(/doesn't need anything/);
    expect(messages("play_song('happy', 2)")[0]).toMatch(/needs one thing/);
    expect(messages("wait(0.3)")[0]).toMatch(/seconds from 0.5 to 10/);
    expect(messages("play_song('jazz')")[0]).toMatch(/pick a song: 'happy'/);
    expect(messages("x = 5")[0]).toMatch(/only knows robot commands and for loops/);
    expect(messages("for i in [1, 2]:\n    turn_left()")[0]).toMatch(/a loop looks like this/);
  });

  it("turns by 90 degrees unless told otherwise", () => {
    const code = compilePython("turn_left()\nturn_right(45)\nturn_left(90)\nturn_around()\nturn_left(180)\n").program;
    expect(code.match(/turn\([^)]*\)/g)).toEqual(["turn(-1, 90)", "turn(1, 45)", "turn(-1, 90)", "turn(1, 180)", "turn(1, 180)"]);
  });

  it("levels choose which turns they offer", () => {
    const ninety = ["move_forward", "turn_left", "turn_right"];
    expect(messages("turn_right()\nturn_left()", ninety)).toEqual([]);
    expect(messages("turn_right(45)", ninety)[0]).toMatch(/doesn't use turn_right/);
    expect(messages("turn_right(45)\nturn_around()", ["turn"])).toEqual([]);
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

  it("turns if i_see(...) with an else into an 'if I see' block", () => {
    const { json, errors } = pythonToBlocks("if i_see('apple'):\n    turn_left()\nelse:\n    turn_right()\n");
    expect(errors).toEqual([]);
    expect(json).toMatchObject({
      blocks: {
        blocks: [
          {
            type: "when_run",
            next: {
              block: {
                type: "if_i_see",
                id: "line:1",
                fields: { OBJECT: "apple" },
                inputs: { DO: { block: { type: "turn_left" } }, ELSE: { block: { type: "turn_right" } } },
              },
            },
          },
        ],
      },
    });
  });

  it("allows an if with no else", () => {
    const { json, errors } = pythonToBlocks("if i_see('apple'):\n    turn_left()\n");
    expect(errors).toEqual([]);
    expect(JSON.stringify(json)).not.toContain("ELSE");
  });

  it("turns def when_i_see_<object>(): into its own 'when I see' stack", () => {
    const { json, errors } = pythonToBlocks("turn_left()\n\ndef when_i_see_water_bottle():\n    play_song('happy')\n");
    expect(errors).toEqual([]);
    expect(json).toMatchObject({
      blocks: {
        blocks: [
          { type: "when_run", next: { block: { type: "turn_left" } } },
          { type: "when_i_see", id: "line:3", fields: { OBJECT: "water_bottle" }, next: { block: { type: "play_song" } } },
        ],
      },
    });
  });

  it("explains what it can't read: elif, another condition, a def inside something", () => {
    expect(pythonToBlocks("if i_see('a'):\n    pass\nelif i_see('b'):\n    pass\n").errors[0].message).toMatch(/elif/);
    expect(pythonToBlocks("if 1 < 2:\n    turn_left()\n").errors[0].message).toMatch(/i_see/);
    expect(pythonToBlocks("for count in range(2):\n    def when_i_see_a():\n        pass\n").errors[0].message).toMatch(/left edge/);
    expect(pythonToBlocks("def dance():\n    turn_left()\n").errors[0].message).toMatch(/when_i_see_/);
  });

  it("doesn't allow Seeing in a level that has no Seeing blocks", () => {
    expect(pythonToBlocks("if i_see('apple'):\n    pass\n", ["move_forward"]).errors).toHaveLength(1);
    expect(pythonToBlocks("def when_i_see_apple():\n    pass\n", ["move_forward"]).errors).toHaveLength(1);
  });

  it("runs a typed 'when I see' the same way as the block", () => {
    const compiled = compilePython("def when_i_see_apple():\n    play_song('happy')\n");
    expect(compiled.errors).toEqual([]);
    expect(compiled.program).toContain('onSee("apple", on_see_0);');
    expect(compiled.program).toContain("highlightBlock('line:1');");
  });

  it("round-trips Seeing blocks: blocks to Python and back", () => {
    const src = "# when Run is pressed\nif i_see('apple'):\n    turn_left()\nelse:\n    pass\n\ndef when_i_see_ball():\n    turn_right()\n";
    const { json, errors } = pythonToBlocks(src);
    expect(errors).toEqual([]);
    const ws = new Blockly.Workspace();
    Blockly.serialization.workspaces.load(json, ws);
    expect(generatePython(ws)).toBe(src);
    ws.dispose();
  });

  it("can type every block in the toolbox", () => {
    const typed = new Set([
      "when_run",
      "repeat_times",
      "when_i_see",
      "if_i_see",
      ...Object.values(COMMANDS).flatMap((c) => [c.type, ...Object.values(c.turns ?? {})]),
    ]);
    const types = toolbox.contents.flatMap((c) => c.contents.map((b) => b.type));
    expect(types.filter((t) => !typed.has(t))).toEqual([]);
  });
});
