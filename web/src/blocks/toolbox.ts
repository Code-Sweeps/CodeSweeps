import { COLOURS, START_BLOCK } from "./blocks";

// The block menu on the left. Add the Sensing and Seeing groups here later.
export const toolbox = {
  kind: "categoryToolbox",
  contents: [
    {
      kind: "category",
      name: "Start",
      colour: COLOURS.events,
      contents: [{ kind: "block", type: START_BLOCK }],
    },
    {
      kind: "category",
      name: "Move",
      colour: COLOURS.move,
      contents: [
        { kind: "block", type: "move_forward" },
        { kind: "block", type: "move_backward" },
        { kind: "block", type: "turn_left" },
        { kind: "block", type: "turn_right" },
      ],
    },
    {
      kind: "category",
      name: "Sound",
      colour: COLOURS.sound,
      contents: [{ kind: "block", type: "play_song" }],
    },
    {
      kind: "category",
      name: "Control",
      colour: COLOURS.control,
      contents: [
        { kind: "block", type: "repeat_times" },
        { kind: "block", type: "wait_seconds" },
      ],
    },
  ],
};

/**
 * The toolbox limited to `allowed` block types (the start block is always
 * kept). `null` = everything, for free play.
 */
export function toolboxFor(allowed: string[] | null) {
  if (!allowed) return toolbox;
  const keep = new Set([START_BLOCK, ...allowed]);
  return {
    ...toolbox,
    contents: toolbox.contents
      .map((cat) => ({ ...cat, contents: cat.contents.filter((b) => keep.has(b.type)) }))
      .filter((cat) => cat.contents.length > 0),
  };
}

/** An empty program: just the start block, for the beginning of a level. */
export const emptyProgram = {
  blocks: { languageVersion: 0, blocks: [{ type: START_BLOCK, x: 40, y: 40 }] },
};

/** The program kids see in free play: drive in a square. */
export const starterProgram = {
  blocks: {
    languageVersion: 0,
    blocks: [
      {
        type: START_BLOCK,
        x: 40,
        y: 40,
        next: {
          block: {
            type: "repeat_times",
            fields: { TIMES: 4 },
            inputs: {
              DO: {
                block: {
                  type: "move_forward",
                  fields: { STEPS: 3 },
                  next: { block: { type: "turn_right" } },
                },
              },
            },
            next: { block: { type: "play_song", fields: { SONG: "2" } } },
          },
        },
      },
    ],
  },
};
