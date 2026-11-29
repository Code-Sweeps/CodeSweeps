import { describe, expect, it } from "vitest";
import * as Blockly from "blockly";
import { START_BLOCK, defineBlocks } from "./blocks";
import { generatePython, hasPython } from "./python";
import { starterProgram, toolbox } from "./toolbox";

function load(json: object): Blockly.Workspace {
  defineBlocks();
  const ws = new Blockly.Workspace();
  Blockly.serialization.workspaces.load(json, ws);
  return ws;
}

const program = (...blocks: object[]) => ({ blocks: { languageVersion: 0, blocks } });

describe("advanced mode: blocks as Python", () => {
  it("shows the starter program as simple Python", () => {
    expect(generatePython(load(starterProgram))).toBe(
      [
        "# when Run is pressed",
        "for count in range(4):",
        "    move_forward(3)",
        "    turn_right()",
        "play_song('victory')",
        "",
      ].join("\n"),
    );
  });

  it("handles every other block, nesting and an empty repeat", () => {
    const ws = load(
      program({
        type: START_BLOCK,
        next: {
          block: {
            type: "move_backward",
            fields: { STEPS: 2 },
            next: {
              block: {
                type: "repeat_times",
                fields: { TIMES: 2 },
                inputs: {
                  DO: {
                    block: {
                      type: "turn_left",
                      next: {
                        block: {
                          type: "repeat_times",
                          fields: { TIMES: 3 },
                          inputs: { DO: { block: { type: "wait_seconds", fields: { SECONDS: 1.5 } } } },
                        },
                      },
                    },
                  },
                },
                next: { block: { type: "repeat_times", fields: { TIMES: 5 } } },
              },
            },
          },
        },
      }),
    );
    expect(generatePython(ws)).toBe(
      [
        "# when Run is pressed",
        "move_backward(2)",
        "for count in range(2):",
        "    turn_left()",
        "    for count2 in range(3):",
        "        wait(1.5)",
        "for count3 in range(5):",
        "    pass",
        "",
      ].join("\n"),
    );
  });

  it("shows turn sizes, except for a plain quarter turn", () => {
    const turn = (DIR: string, DEG: string, next?: object) => ({ type: "turn", fields: { DIR, DEG }, ...(next ? { next: { block: next } } : {}) });
    const ws = load(program({ type: START_BLOCK, next: { block: turn("L", "45", turn("R", "90", turn("R", "360"))) } }));
    expect(generatePython(ws)).toBe("# when Run is pressed\nturn_left(45)\nturn_right()\nturn_right(360)\n");
  });

  it("a new turn block starts at 90 degrees", () => {
    defineBlocks();
    const ws = new Blockly.Workspace();
    expect(ws.newBlock("turn").getFieldValue("DEG")).toBe("90");
  });

  it("leaves out blocks that are not under the start block", () => {
    const ws = load(program({ type: START_BLOCK }, { type: "turn_left", x: 300, y: 0 }));
    expect(generatePython(ws)).toBe("# when Run is pressed\n");
  });

  it("has Python for every block in the toolbox", () => {
    const types = toolbox.contents.flatMap((c) => c.contents.map((b) => b.type));
    expect(types.filter((t) => !hasPython(t))).toEqual([]);
  });
});
