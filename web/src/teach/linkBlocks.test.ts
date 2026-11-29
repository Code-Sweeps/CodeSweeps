import { afterEach, describe, expect, it } from "vitest";
import * as Blockly from "blockly";
import { IF_I_SEE, WHEN_I_SEE, defineBlocks, setTaughtObjects } from "../blocks/blocks";
import { toolboxWith, type Toolbox } from "../blocks/toolbox";
import { fillEmptySeeingBlocks, linkBlocks, staleSeeingBlocks } from "./linkBlocks";

function workspaceWith(...blocks: object[]): Blockly.Workspace {
  defineBlocks();
  const ws = new Blockly.Workspace();
  Blockly.serialization.workspaces.load({ blocks: { languageVersion: 0, blocks } }, ws);
  return ws;
}

/** A stand-in for the vision module's list of taught objects. */
function fakeLabels(initial: string[]) {
  let names = initial;
  const listeners = new Set<() => void>();
  setTaughtObjects(() => names);
  return {
    listLabels: () => names.map((name) => ({ name, count: 15 })),
    onLabelsChanged(cb: () => void) {
      listeners.add(cb);
      return () => void listeners.delete(cb);
    },
    set(next: string[]) {
      names = next;
      for (const cb of listeners) cb();
    },
    get listeners() {
      return listeners.size;
    },
  };
}

afterEach(() => setTaughtObjects(() => []));

describe("staleSeeingBlocks", () => {
  it("finds blocks that name an object the robot no longer knows", () => {
    const labels = fakeLabels(["water_bottle", "apple"]);
    const ws = workspaceWith(
      { type: WHEN_I_SEE, fields: { OBJECT: "water_bottle" } },
      { type: IF_I_SEE, fields: { OBJECT: "apple" } },
      { type: "turn_left" },
    );
    expect(staleSeeingBlocks(ws, ["water_bottle", "apple"])).toEqual([]);

    labels.set(["apple"]); // water_bottle deleted
    const stale = staleSeeingBlocks(ws, ["apple"]);
    expect(stale.map((b) => b.getFieldValue("OBJECT"))).toEqual(["water_bottle"]);

    labels.set(["apple", "water_bottle"]); // taught again
    expect(staleSeeingBlocks(ws, ["apple", "water_bottle"])).toEqual([]);
  });

  it("does not count a block with no object chosen yet", () => {
    fakeLabels([]);
    const ws = workspaceWith({ type: WHEN_I_SEE });
    expect(staleSeeingBlocks(ws, [])).toEqual([]);
  });
});

describe("fillEmptySeeingBlocks", () => {
  it("gives a block placed before anything was taught the first taught object", () => {
    const labels = fakeLabels([]);
    const ws = workspaceWith({ type: WHEN_I_SEE }, { type: IF_I_SEE });
    labels.set(["apple", "ball"]);
    fillEmptySeeingBlocks(ws, ["apple", "ball"]);
    expect(ws.getAllBlocks(false).map((b) => b.getFieldValue("OBJECT"))).toEqual(["apple", "apple"]);
  });

  it("leaves a block that already names an object alone", () => {
    fakeLabels(["apple", "ball"]);
    const ws = workspaceWith({ type: WHEN_I_SEE, fields: { OBJECT: "ball" } });
    fillEmptySeeingBlocks(ws, ["apple", "ball"]);
    expect(ws.getAllBlocks(false)[0]!.getFieldValue("OBJECT")).toBe("ball");
  });
});

describe("linkBlocks", () => {
  function linked(initial: string[]) {
    const labels = fakeLabels(initial);
    const ws = workspaceWith({ type: WHEN_I_SEE });
    const toolboxes: Toolbox[] = [];
    // A headless workspace has no toolbox to redraw; record what it would be given.
    const svg = Object.assign(ws, { updateToolbox: (t: Toolbox) => void toolboxes.push(t) });
    const unlink = linkBlocks(svg as unknown as Blockly.WorkspaceSvg, { labels, toolbox: toolboxWith });
    const chips = () =>
      toolboxes
        .at(-1)!
        .contents.find((c) => c.name === "Seeing")!
        .contents.filter((i) => i.kind === "block")
        .slice(2);
    return { labels, ws, toolboxes, unlink, chips };
  }

  it("shows the taught objects in the block menu as soon as it is linked", () => {
    const t = linked(["apple"]);
    expect(t.chips()).toEqual([{ kind: "block", type: WHEN_I_SEE, fields: { OBJECT: "apple" } }]);
  });

  it("adds a newly taught object to the block menu without a reload, and fills empty blocks", () => {
    const t = linked([]);
    expect(t.chips()).toEqual([]);
    t.labels.set(["water_bottle"]);
    expect(t.chips()).toEqual([{ kind: "block", type: WHEN_I_SEE, fields: { OBJECT: "water_bottle" } }]);
    expect(t.ws.getAllBlocks(false)[0]!.getFieldValue("OBJECT")).toBe("water_bottle");
  });

  it("stops following the taught objects once unlinked", () => {
    const t = linked([]);
    t.unlink();
    expect(t.labels.listeners).toBe(0);
    t.labels.set(["apple"]);
    expect(t.toolboxes).toHaveLength(1);
  });
});
