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
