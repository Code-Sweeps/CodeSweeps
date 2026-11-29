import { describe, expect, it } from "vitest";
import * as Blockly from "blockly";
import { compilePython } from "./pythonToBlocks";
import { defineBlocks } from "./blocks";
import { describeAll, describeBlock, UNKNOWN_BLOCK } from "./describeBlock";

// Run records (#59, #70) name each block by type and inputs. In Python mode
// the blocks only exist while compiling, so compilePython keeps a description.

const highlighted = (program: string) => [...program.matchAll(/highlightBlock\('([^']*)'\)/g)].map((m) => m[1]);

describe("compilePython blocks (#70)", () => {
  it("describes every block the program highlights, with its inputs", () => {
    const compiled = compilePython("move_forward(3)\nturn_right()\nmove_backward(2)\n");
    expect(compiled.errors).toEqual([]);
    const ids = highlighted(compiled.program);
    expect(ids.length).toBeGreaterThan(0);
    const kinds = ids.map((id) => compiled.blocks[id]);
    expect(kinds).not.toContainEqual(UNKNOWN_BLOCK);
    expect(kinds.filter((k) => k)).toEqual(
      expect.arrayContaining([
        { kind: "move_forward", args: { STEPS: 3 } },
        { kind: "turn_right", args: {} },
        { kind: "move_backward", args: { STEPS: 2 } },
      ]),
    );
    for (const id of ids) expect(compiled.blocks[id]).toBeDefined();
  });

  it("has no blocks when the code has errors", () => {
    expect(compilePython("jump()").blocks).toEqual({});
  });
});

describe("describeBlock", () => {
  it("reads a block's type and fields, and unknown for a missing block", () => {
    defineBlocks();
    const ws = new Blockly.Workspace();
    try {
      const b = ws.newBlock("move_forward");
      b.setFieldValue(4, "STEPS");
      expect(describeBlock(b)).toEqual({ kind: "move_forward", args: { STEPS: 4 } });
      expect(describeAll(ws)[b.id]).toEqual({ kind: "move_forward", args: { STEPS: 4 } });
      expect(describeBlock(null)).toEqual(UNKNOWN_BLOCK);
    } finally {
      ws.dispose();
    }
  });
});
