import type * as Blockly from "blockly";
import { IF_I_SEE, WHEN_I_SEE } from "../blocks/blocks";
import type { Toolbox } from "../blocks/toolbox";
import { listLabels, onLabelsChanged } from "../vision";

// Step T5: an object a student teaches shows up in the block editor straight
// away, under its own name: as a ready-made "when I see" in the Seeing menu,
// and as a choice in every Seeing dropdown (those read the list when opened).

const SEEING = new Set([WHEN_I_SEE, IF_I_SEE]);
const TEACH_AGAIN = "Teach this object again";

const seeingBlocks = (workspace: Blockly.Workspace) =>
  workspace.getAllBlocks(false).filter((b) => SEEING.has(b.type));

/** Seeing blocks that name an object the robot no longer knows. */
export function staleSeeingBlocks(workspace: Blockly.Workspace, taught: string[]): Blockly.Block[] {
  return seeingBlocks(workspace).filter((b) => {
    const name = b.getFieldValue("OBJECT");
    return Boolean(name) && !taught.includes(name);
  });
}

/** Seeing blocks placed before anything was taught get the first taught object. */
export function fillEmptySeeingBlocks(workspace: Blockly.Workspace, taught: string[]): void {
  const first = taught[0];
  if (first === undefined) return;
  for (const block of seeingBlocks(workspace)) {
    if (block.getFieldValue("OBJECT")) continue;
    // Re-read the choices first: Blockly checks a new value against its cached list.
    (block.getField("OBJECT") as Blockly.FieldDropdown | null)?.getOptions(false);
    block.setFieldValue(first, "OBJECT");
  }
}

type Labels = {
  listLabels: () => Array<{ name: string }>;
  onLabelsChanged: (cb: () => void) => () => void;
};

type Options = {
  /** Builds the block menu for a list of taught objects. */
  toolbox: (taught: string[]) => Toolbox;
  /** Where the taught objects come from. The vision module, unless a test says otherwise. */
  labels?: Labels;
};

/**
 * Keep a workspace in step with what the robot has been taught, now and each
 * time that changes. A deleted object leaves its blocks in place with a
 * warning, because deleting is often a step before teaching it again.
 * Returns a function that stops following.
 */
export function linkBlocks(workspace: Blockly.WorkspaceSvg, options: Options): () => void {
  const labels = options.labels ?? { listLabels, onLabelsChanged };
  const sync = () => {
    const taught = labels.listLabels().map((l) => l.name);
    workspace.updateToolbox(options.toolbox(taught));
    fillEmptySeeingBlocks(workspace, taught);
    const stale = new Set(staleSeeingBlocks(workspace, taught));
    for (const block of seeingBlocks(workspace)) block.setWarningText(stale.has(block) ? TEACH_AGAIN : null);
  };
  sync();
  return labels.onLabelsChanged(sync);
}
