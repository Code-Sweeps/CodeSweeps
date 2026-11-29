import { afterEach, describe, expect, it } from "vitest";
import * as Blockly from "blockly";
import Interpreter from "js-interpreter";
import { toolboxFor } from "../levels/toolbox";
import { IF_I_SEE, WHEN_I_SEE, defineBlocks, generateProgram, setTaughtObjects } from "./blocks";
import { TEACH_BUTTON, toolboxWith } from "./toolbox";

function loadWorkspace(json: object): Blockly.Workspace {
  defineBlocks();
  const ws = new Blockly.Workspace();
  Blockly.serialization.workspaces.load(json, ws);
  return ws;
}

const program = (...blocks: object[]) => ({ blocks: { languageVersion: 0, blocks } });

function options(block: Blockly.Block): string[] {
  const field = block.getField("OBJECT") as Blockly.FieldDropdown;
  return field.getOptions(false).map((o) => o[1]);
}

/** The planning doc's demo: when I see water_bottle, play the happy song and turn around. */
const DEMO = program({
  type: WHEN_I_SEE,
  fields: { OBJECT: "water_bottle" },
  next: {
    block: {
      type: "play_song",
      fields: { SONG: "0" },
      next: { block: { type: "turn_right", next: { block: { type: "turn_right" } } } },
    },
  },
});

afterEach(() => setTaughtObjects(() => []));

describe("Seeing blocks", () => {
  it("offer a placeholder until something is taught", () => {
    const ws = loadWorkspace(program({ type: WHEN_I_SEE }, { type: IF_I_SEE }));
    for (const block of ws.getAllBlocks(false)) expect(options(block)).toEqual([""]);
  });

  it("list the taught objects, read fresh each time the dropdown opens", () => {
    const ws = loadWorkspace(program({ type: WHEN_I_SEE }));
    const block = ws.getAllBlocks(false)[0]!;
    setTaughtObjects(() => ["water_bottle", "apple"]);
    expect(options(block)).toEqual(["water_bottle", "apple"]);
    setTaughtObjects(() => ["apple"]);
    expect(options(block)).toEqual(["apple"]);
  });

  it("keep showing a name the block still uses after that object is deleted", () => {
    setTaughtObjects(() => ["water_bottle", "apple"]);
    const ws = loadWorkspace(program({ type: IF_I_SEE, fields: { OBJECT: "water_bottle" } }));
    const block = ws.getAllBlocks(false)[0]!;
    setTaughtObjects(() => ["apple"]);
    expect(block.getFieldValue("OBJECT")).toBe("water_bottle");
    expect(options(block)).toEqual(["apple", "water_bottle"]);
  });

  it("keeps the name in a saved program whose object is not taught any more", () => {
    // Nothing is taught when the program comes back, such as after a visit to the Teach page.
    const ws = loadWorkspace(program({ type: WHEN_I_SEE, fields: { OBJECT: "water_bottle" } }));
    const block = ws.getAllBlocks(false)[0]!;
    expect(block.getFieldValue("OBJECT")).toBe("water_bottle");
    expect(block.getField("OBJECT")!.getText()).toBe("water_bottle");
    expect(options(block)).toEqual(["water_bottle"]);
  });

  it("shows a newly chosen object's name on the block", () => {
    const ws = loadWorkspace(program({ type: WHEN_I_SEE }));
    const block = ws.getAllBlocks(false)[0]!;
    setTaughtObjects(() => ["apple"]);
    block.setFieldValue("apple", "OBJECT");
    expect(block.getField("OBJECT")!.getText()).toBe("apple");
  });
});

describe("Seeing code generation", () => {
  it("turns a 'when I see' stack into a function registered before the main program", () => {
    setTaughtObjects(() => ["water_bottle"]);
    const ws = loadWorkspace(
      program(
        { type: "when_run", next: { block: { type: "move_forward", fields: { STEPS: 5 } } } },
        ...DEMO.blocks.blocks,
      ),
    );
    const code = generateProgram(ws);
    expect(code).toMatch(/function on_see_0\(\) \{[\s\S]*playSong\(0\);[\s\S]*turn\(1, 90\);[\s\S]*turn\(1, 90\);[\s\S]*\}/);
    expect(code).toContain('onSee("water_bottle", on_see_0);');
    expect(code.indexOf("onSee(")).toBeLessThan(code.indexOf("moveSteps(5);"));
    expect(code.indexOf("function on_see_0")).toBeLessThan(code.indexOf("moveSteps(5);"));
  });

  it("turns 'if I see' into a question about what the robot sees right now", () => {
    setTaughtObjects(() => ["apple"]);
    const ws = loadWorkspace(
      program({
        type: "when_run",
        next: {
          block: {
            type: IF_I_SEE,
            fields: { OBJECT: "apple" },
            inputs: { DO: { block: { type: "play_song", fields: { SONG: "2" } } }, ELSE: { block: { type: "turn_left" } } },
          },
        },
      }),
    );
    const code = generateProgram(ws);
    expect(code).toMatch(/if \(seesNow\("apple"\)\) \{[\s\S]*playSong\(2\);[\s\S]*\} else \{[\s\S]*turn\(-1, 90\);[\s\S]*\}/);
  });

  it("checks for events before every block", () => {
    const ws = loadWorkspace(program({ type: "when_run", next: { block: { type: "turn_left" } } }));
    expect(generateProgram(ws)).toMatch(/__events\(\);\s*highlightBlock\('[^']+'\);\s*turn\(-1, 90\);/);
  });

  it("generates a program that has only event hats", () => {
    setTaughtObjects(() => ["water_bottle"]);
    const code = generateProgram(loadWorkspace(DEMO));
    expect(code).toContain('onSee("water_bottle", on_see_0);');
  });

  it("numbers each 'when I see' stack", () => {
    setTaughtObjects(() => ["water_bottle", "apple"]);
    const second = { type: WHEN_I_SEE, fields: { OBJECT: "apple" }, next: { block: { type: "turn_left" } } };
    const code = generateProgram(loadWorkspace(program(...DEMO.blocks.blocks, second)));
    expect(code).toContain('onSee("water_bottle", on_see_0);');
    expect(code).toContain('onSee("apple", on_see_1);');
  });

  it("skips a 'when I see' with no object chosen", () => {
    const ws = loadWorkspace(program({ type: WHEN_I_SEE, next: { block: { type: "turn_left" } } }));
    expect(generateProgram(ws)).toBe("");
  });

  it("still generates nothing when there is no hat at all", () => {
    const ws = loadWorkspace(program({ type: "move_forward", fields: { STEPS: 2 } }));
    expect(generateProgram(ws)).toBe("");
  });

  it("generates the demo program as ES5 the interpreter accepts", () => {
    setTaughtObjects(() => ["water_bottle"]);
    const code = generateProgram(loadWorkspace(DEMO));
    const calls: string[] = [];
    const interpreter = new Interpreter(code, (interp, global) => {
      for (const name of ["highlightBlock", "__events", "playSong", "turn"]) {
        interp.setProperty(global, name, interp.createNativeFunction(() => void calls.push(name)));
      }
      // Stand in for the runtime: call the handler straight away.
      interp.setProperty(global, "onSee", interp.createNativeFunction((name: string) => void calls.push(`onSee:${name}`)));
    });
    interpreter.run();
    expect(calls).toEqual(["onSee:water_bottle"]);
  });
});

describe("Seeing toolbox", () => {
  const seeing = (tb: ReturnType<typeof toolboxWith>) => tb.contents.find((c) => c.name === "Seeing");
  const blocks = (tb: ReturnType<typeof toolboxWith>) => seeing(tb)!.contents.filter((i) => i.kind === "block");
  const labels = (tb: ReturnType<typeof toolboxWith>) =>
    seeing(tb)!.contents.flatMap((i) => (i.kind === "label" ? [i.text] : []));
  const buttons = (tb: ReturnType<typeof toolboxWith>) =>
    seeing(tb)!.contents.flatMap((i) => (i.kind === "button" ? [i.callbackKey] : []));

  it("has a Seeing group with both blocks, even before anything is taught", () => {
    expect(blocks(toolboxWith([])).map((b) => b.type)).toEqual([WHEN_I_SEE, IF_I_SEE]);
  });

  it("tells the kid to train the robot on an object while nothing is trained", () => {
    expect(labels(toolboxWith([]))).toEqual(["Train the robot to see an object first"]);
    expect(labels(toolboxWith(["apple"]))).toEqual([]);
  });

  it("always offers a way to the Train page", () => {
    expect(buttons(toolboxWith([]))).toEqual([TEACH_BUTTON]);
    expect(buttons(toolboxWith(["apple"]))).toEqual([TEACH_BUTTON]);
  });

  it("adds one ready-made 'when I see' per taught object", () => {
    expect(blocks(toolboxWith(["water_bottle", "apple"])).slice(2)).toEqual([
      { kind: "block", type: WHEN_I_SEE, fields: { OBJECT: "water_bottle" } },
      { kind: "block", type: WHEN_I_SEE, fields: { OBJECT: "apple" } },
    ]);
  });

  it("is in free play, and left out of levels that don't list the Seeing blocks", () => {
    expect(blocks(toolboxFor(null, ["apple"]))).toHaveLength(3);
    expect(seeing(toolboxFor(["move_forward"], ["apple"]))).toBeUndefined();
  });

  it("keeps only blocks in a level that does list a Seeing block", () => {
    const tb = toolboxFor([IF_I_SEE], []);
    expect(seeing(tb)!.contents).toEqual([{ kind: "block", type: IF_I_SEE }]);
  });
});
