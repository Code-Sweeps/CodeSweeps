import { COLOURS, IF_I_SEE, START_BLOCK, TURN_BLOCKS, WHEN_I_SEE } from "./blocks";

type ToolboxBlock = { kind: "block"; type: string; fields?: Record<string, string> };
/** A line of text in a block menu. */
type ToolboxLabel = { kind: "label"; text: string };
/** A button in a block menu. The page registers what `callbackKey` does. */
type ToolboxButton = { kind: "button"; text: string; callbackKey: string };
export type ToolboxItem = ToolboxBlock | ToolboxLabel | ToolboxButton;
type ToolboxCategory = { kind: "category"; name: string; colour: string; contents: ToolboxItem[] };
export type Toolbox = { kind: "categoryToolbox"; contents: ToolboxCategory[] };

const SEEING = "Seeing";
/** The key of the Seeing menu's button that opens the Teach page. */
export const TEACH_BUTTON = "teach";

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
        ...TURN_BLOCKS.map((t): ToolboxBlock => ({ kind: "block", type: t.type })),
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
 * The block menu for what the robot has been taught. The Seeing blocks are
 * always there. While nothing is taught, the menu says to teach the robot an
 * object first. After that it has one ready-made "when I see" for each object,
 * so a kid can drag out their own object without opening a dropdown. A button
 * leads to the Teach page either way.
 */
export function toolboxWith(taught: string[]): Toolbox {
  const chips: ToolboxBlock[] = taught.map((name) => ({ kind: "block", type: WHEN_I_SEE, fields: { OBJECT: name } }));
  const hint: ToolboxItem[] = taught.length === 0 ? [{ kind: "label", text: "Train the robot to see an object first" }] : [];
  const teach: ToolboxButton = {
    kind: "button",
    text: taught.length === 0 ? "Train the robot" : "Train another object",
    callbackKey: TEACH_BUTTON,
  };
  return {
    ...toolbox,
    contents: toolbox.contents.map((cat) =>
      cat.name === SEEING ? { ...cat, contents: [...hint, ...cat.contents, ...chips, teach] } : cat,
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
