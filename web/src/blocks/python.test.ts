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

  it("shows each ready-made turn as its own command", () => {
    const chain = (types: string[]): object | undefined =>
      types.length ? { type: types[0], next: types.length > 1 ? { block: chain(types.slice(1)) } : undefined } : undefined;
    const ws = load(program({ type: START_BLOCK, next: { block: chain(["turn_left_45", "turn_right", "turn_right_45", "turn_left", "turn_around"]) } }));
    expect(generatePython(ws)).toBe(
      "# when Run is pressed\nturn_left(45)\nturn_right()\nturn_right(45)\nturn_left()\nturn_around()\n",
    );
  });

  it("leaves out blocks that are not under the start block", () => {
    const ws = load(program({ type: START_BLOCK }, { type: "turn_left", x: 300, y: 0 }));
    expect(generatePython(ws)).toBe("# when Run is pressed\n");
  });

  it("shows 'if I see' as an if and else on i_see", () => {
    const ws = load(
      program({
        type: START_BLOCK,
        next: {
          block: {
            type: "if_i_see",
            fields: { OBJECT: "water_bottle" },
            inputs: { DO: { block: { type: "play_song", fields: { SONG: "0" } } } },
          },
        },
      }),
    );
    expect(generatePython(ws)).toBe(
      ["# when Run is pressed", "if i_see('water_bottle'):", "    play_song('happy')", "else:", "    pass", ""].join("\n"),
    );
  });

  it("shows each 'when I see' stack as a function named after its object, after the main program", () => {
    const ws = load(
      program(
        { type: "when_i_see", fields: { OBJECT: "apple" }, next: { block: { type: "turn_right" } } },
        { type: START_BLOCK, next: { block: { type: "turn_left" } } },
      ),
    );
    expect(generatePython(ws)).toBe(
      ["# when Run is pressed", "turn_left()", "", "def when_i_see_apple():", "    turn_right()", ""].join("\n"),
    );
  });

  it("leaves out a 'when I see' with no object chosen or nothing under it", () => {
    const ws = load(
      program(
        { type: START_BLOCK },
        { type: "when_i_see", next: { block: { type: "turn_right" } } },
        { type: "when_i_see", fields: { OBJECT: "apple" } },
      ),
    );
    expect(generatePython(ws)).toBe("# when Run is pressed\n");
  });

  it("has Python for every block in the toolbox", () => {
    const types = toolbox.contents.flatMap((c) => c.contents.map((b) => b.type));
    expect(types.filter((t) => !hasPython(t))).toEqual([]);
  });
});
