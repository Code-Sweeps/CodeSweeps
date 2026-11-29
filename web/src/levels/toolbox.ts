import { START_BLOCK } from "../blocks/blocks";
import { toolboxWith, type Toolbox } from "../blocks/toolbox";

/**
 * The toolbox limited to `allowed` block types (the start block is always
 * kept). `null` = everything, for free play. `taught` adds a ready-made
 * "when I see" for each object taught on the Teach page.
 */
export function toolboxFor(allowed: string[] | null, taught: string[] = []): Toolbox {
  const toolbox = toolboxWith(taught);
  if (!allowed) return toolbox;
  const keep = new Set([START_BLOCK, ...allowed]);
  return {
    ...toolbox,
    contents: toolbox.contents
      .map((cat) => ({ ...cat, contents: cat.contents.filter((b) => b.kind === "block" && keep.has(b.type)) }))
      .filter((cat) => cat.contents.length > 0),
  };
}

/** An empty program: just the start block, for the beginning of a level. */
export const emptyProgram = {
  blocks: { languageVersion: 0, blocks: [{ type: START_BLOCK, x: 40, y: 40 }] },
};
