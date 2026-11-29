import * as Blockly from "blockly";
import { javascriptGenerator } from "blockly/javascript";

// Kid-facing blocks. Each one generates a call to a function the runtime
// provides inside the interpreter (see runtime/runtime.ts):
//   moveSteps(n)   n > 0 forward, n < 0 backward, 1 step = 10 cm
//   turn(dir)      1 = right, -1 = left, 90 degrees
//   playSong(id)   song ids agreed with the hardware team
//   wait(seconds)

export const COLOURS = {
  events: "#FFBF00",
  move: "#4C97FF",
  sound: "#CF63CF",
  control: "#FFAB19",
} as const;

/** Song ids must match what the ESP32 firmware loads onto the Roomba. */
export const SONGS: [string, string][] = [
  ["happy", "0"],
  ["beep beep", "1"],
  ["victory", "2"],
  ["oh no", "3"],
];

export const START_BLOCK = "when_run";

/** Turn sizes kids can pick, in degrees: 45° steps up to a full spin. */
export const TURN_DEGREES = [45, 90, 135, 180, 225, 270, 315, 360];

/**
 * Old levels and programs name "turn_left" / "turn_right" (90° only). The
 * toolbox now has one "turn" block, so either old name allows it.
 */
export function blockAllowed(allowed: string[] | null, type: string): boolean {
  if (!allowed) return true;
  if (allowed.includes(type)) return true;
  return type === "turn" && (allowed.includes("turn_left") || allowed.includes("turn_right"));
}

let defined = false;

export function defineBlocks(): void {
  if (defined) return;
  defined = true;

  // New turn blocks start at a quarter turn; saved programs load their own value.
  if (!Blockly.Extensions.isRegistered("turn_default_90")) {
    Blockly.Extensions.register("turn_default_90", function (this: Blockly.Block) {
      this.setFieldValue("90", "DEG");
    });
  }
  Blockly.common.defineBlocksWithJsonArray([
    {
      type: START_BLOCK,
      message0: "▶ when Run is pressed",
      nextStatement: null,
      colour: COLOURS.events,
      tooltip: "Your program starts here.",
    },
    {
      type: "move_forward",
      message0: "⬆ move forward %1 steps",
      args0: [{ type: "field_number", name: "STEPS", value: 3, min: 1, max: 10, precision: 1 }],
      previousStatement: null,
      nextStatement: null,
      colour: COLOURS.move,
      tooltip: "Drive forward. 1 step is about 10 cm.",
    },
    {
      type: "move_backward",
      message0: "⬇ move back %1 steps",
      args0: [{ type: "field_number", name: "STEPS", value: 3, min: 1, max: 10, precision: 1 }],
      previousStatement: null,
      nextStatement: null,
      colour: COLOURS.move,
      tooltip: "Drive backward. 1 step is about 10 cm.",
    },
    {
      type: "turn",
      message0: "turn %1 %2",
      args0: [
        {
          type: "field_dropdown",
          name: "DIR",
          options: [
            ["right ↷", "R"],
            ["left ↶", "L"],
          ],
        },
        {
          type: "field_dropdown",
          name: "DEG",
          options: TURN_DEGREES.map((d) => [`${d}°`, String(d)]),
        },
      ],
      previousStatement: null,
      nextStatement: null,
      colour: COLOURS.move,
      tooltip: "Spin on the spot. 90° is a quarter turn, 45° points the robot along a diagonal.",
      extensions: ["turn_default_90"],
    },
    // The 90° turns from before the "turn" block, kept so saved programs still load.
    {
      type: "turn_left",
      message0: "↶ turn left",
      previousStatement: null,
      nextStatement: null,
      colour: COLOURS.move,
      tooltip: "Spin a quarter turn to the left.",
    },
    {
      type: "turn_right",
      message0: "↷ turn right",
      previousStatement: null,
      nextStatement: null,
      colour: COLOURS.move,
      tooltip: "Spin a quarter turn to the right.",
    },
    {
      type: "play_song",
      message0: "♪ play %1",
      args0: [{ type: "field_dropdown", name: "SONG", options: SONGS }],
      previousStatement: null,
      nextStatement: null,
      colour: COLOURS.sound,
      tooltip: "Play a song on the robot.",
    },
    {
      type: "repeat_times",
      message0: "↻ repeat %1 times",
      args0: [{ type: "field_number", name: "TIMES", value: 4, min: 1, max: 10, precision: 1 }],
      message1: "%1",
      args1: [{ type: "input_statement", name: "DO" }],
      previousStatement: null,
      nextStatement: null,
      colour: COLOURS.control,
      tooltip: "Do the blocks inside again and again.",
    },
    {
      type: "wait_seconds",
      message0: "⏱ wait %1 seconds",
      args0: [{ type: "field_number", name: "SECONDS", value: 1, min: 0.5, max: 10, precision: 0.5 }],
      previousStatement: null,
      nextStatement: null,
      colour: COLOURS.control,
      tooltip: "Pause before the next block.",
    },
  ]);

  const g = javascriptGenerator;

  g.forBlock[START_BLOCK] = () => "";
  g.forBlock["move_forward"] = (b) => `moveSteps(${Number(b.getFieldValue("STEPS"))});\n`;
  g.forBlock["move_backward"] = (b) => `moveSteps(${-Number(b.getFieldValue("STEPS"))});\n`;
  g.forBlock["turn_left"] = () => "turn(-1, 90);\n";
  g.forBlock["turn_right"] = () => "turn(1, 90);\n";
  g.forBlock["turn"] = (b) => `turn(${b.getFieldValue("DIR") === "L" ? -1 : 1}, ${Number(b.getFieldValue("DEG"))});\n`;
  g.forBlock["play_song"] = (b) => `playSong(${Number(b.getFieldValue("SONG"))});\n`;
  g.forBlock["wait_seconds"] = (b) => `wait(${Number(b.getFieldValue("SECONDS"))});\n`;
  g.forBlock["repeat_times"] = (b, gen) => {
    const times = Number(b.getFieldValue("TIMES"));
    const i = gen.nameDB_!.getDistinctName("count", Blockly.Names.NameType.VARIABLE);
    const body = gen.statementToCode(b, "DO");
    return `for (var ${i} = 0; ${i} < ${times}; ${i}++) {\n${body}}\n`;
  };

  // Every block announces itself before it runs, so the UI can light it up.
  g.STATEMENT_PREFIX = "highlightBlock(%1);\n";
  g.addReservedWords("highlightBlock,moveSteps,turn,playSong,wait");
}

/**
 * Turn the workspace into code. Only blocks attached under a
 * "when Run is pressed" block run; loose blocks are ignored.
 */
export function generateProgram(workspace: Blockly.Workspace): string {
  defineBlocks();
  const starts = workspace.getTopBlocks(true).filter((b) => b.type === START_BLOCK);
  if (starts.length === 0) return "";
  const g = javascriptGenerator;
  g.init(workspace);
  const code = starts.map((b) => g.blockToCode(b)).join("\n");
  return g.finish(typeof code === "string" ? code : "");
}
