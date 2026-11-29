import type * as Blockly from "blockly";

/** A block's type and its inputs' values, e.g. move_forward {STEPS: 3}, for run records (#59). */
export interface BlockInfo {
  kind: string;
  args: Record<string, string | number>;
}

export const UNKNOWN_BLOCK: BlockInfo = { kind: "unknown", args: {} };

/** Describe one block: its type, its own fields, and the values in its number inputs. */
export function describeBlock(block: Blockly.Block | null | undefined): BlockInfo {
  if (!block) return UNKNOWN_BLOCK;
  const args: Record<string, string | number> = {};
  for (const input of block.inputList) {
    for (const field of input.fieldRow) {
      if (field.name) args[field.name] = toArg(field.getValue());
    }
    // Number inputs hold a shadow block (e.g. math_number) with the value.
    const child = input.connection?.targetBlock();
    if (child?.isShadow()) {
      const f = child.inputList.flatMap((i) => i.fieldRow).find((x) => x.name);
      if (f) args[input.name] = toArg(f.getValue());
    }
  }
  return { kind: block.type, args };
}

/** Describe every block in a workspace, by block id. */
export function describeAll(ws: Blockly.Workspace): Record<string, BlockInfo> {
  const out: Record<string, BlockInfo> = {};
  for (const b of ws.getAllBlocks(false)) out[b.id] = describeBlock(b);
  return out;
}

function toArg(v: unknown): string | number {
  return typeof v === "number" ? v : String(v);
}
