import { COLOURS, IF_I_SEE, START_BLOCK, WHEN_I_SEE } from "./blocks";

type ToolboxBlock = { kind: "block"; type: string; fields?: Record<string, string> };
type ToolboxCategory = { kind: "category"; name: string; colour: string; contents: ToolboxBlock[] };
export type Toolbox = { kind: "categoryToolbox"; contents: ToolboxCategory[] };

const SEEING = "Seeing";

// The block menu on the left. Add the Sensing group here later.
export const toolbox: Toolbox = {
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
    {
      kind: "category",
      name: SEEING,
      colour: COLOURS.see,
      contents: [
        { kind: "block", type: WHEN_I_SEE },
        { kind: "block", type: IF_I_SEE },
      ],
    },
  ],
};

/**
 * The block menu with one ready-made "when I see" for each taught object, so a
 * kid can drag out their own object without opening a dropdown.
 */
export function toolboxWith(taught: string[]): Toolbox {
  const chips: ToolboxBlock[] = taught.map((name) => ({ kind: "block", type: WHEN_I_SEE, fields: { OBJECT: name } }));
  return {
    ...toolbox,
    contents: toolbox.contents.map((cat) =>
      cat.name === SEEING ? { ...cat, contents: [...cat.contents, ...chips] } : cat,
    ),
  };
}

/** The program kids see when the page opens: drive in a square. */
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
