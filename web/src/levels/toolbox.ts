import { START_BLOCK, blockAllowed } from "../blocks/blocks";
import { toolbox } from "../blocks/toolbox";

/**
 * The toolbox limited to `allowed` block types (the start block is always
 * kept). `null` = everything, for free play.
 */
export function toolboxFor(allowed: string[] | null) {
  if (!allowed) return toolbox;
  return {
    ...toolbox,
    contents: toolbox.contents
      .map((cat) => ({ ...cat, contents: cat.contents.filter((b) => b.type === START_BLOCK || blockAllowed(allowed, b.type)) }))
      .filter((cat) => cat.contents.length > 0),
  };
}

/** An empty program: just the start block, for the beginning of a level. */
export const emptyProgram = {
  blocks: { languageVersion: 0, blocks: [{ type: START_BLOCK, x: 40, y: 40 }] },
};
