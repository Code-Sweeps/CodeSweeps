import * as Blockly from "blockly";
import { ICON_SIZE, icon, iconImage } from "./blockIcons";
import { javascriptGenerator } from "blockly/javascript";
import { listLabels } from "../vision";

// Kid-facing blocks. Each one generates a call to a function the runtime
// provides inside the interpreter (see runtime/runtime.ts):
//   moveSteps(n)   n > 0 forward, n < 0 backward, 1 step = 10 cm
//   turn(dir)      1 = right, -1 = left, 90 degrees
//   playSong(id)   song ids agreed with the hardware team
//   wait(seconds)
//   onSee(name, fn)   run fn when the robot sees a taught object
//   seesNow(name)     true while the robot sees it
//   __events()        runs waiting onSee functions; called before every block

export const COLOURS = {
  events: "#FFBF00",
  move: "#4C97FF",
  sound: "#CF63CF",
  control: "#FFAB19",
  see: "#0FBD8C",
} as const;

/** Ids 0–3 match the songs stored on the Roomba. Ids 4–8 are short beeps on the smartboard and the Roomba; the same id is sent in the sound packet. */
export const SONGS: [string, string][] = [
  ["happy", "0"],
  ["beep beep", "1"],
  ["victory", "2"],
  ["oh no", "3"],
  ["baby shark", "4"],
  ["clown horn", "5"],
  ["barbie", "6"],
  ["celebrate", "7"],
  ["tung tung tung sahur", "8"],
];

export const START_BLOCK = "when_run";
export const WHEN_I_SEE = "when_i_see";
export const IF_I_SEE = "if_i_see";

/** Shown in a Seeing dropdown before anything is taught. Its value is "". */
const NOTHING_TAUGHT = "(train something first)";

// Where the Seeing dropdowns get their names: the objects taught on the Teach
// page. Tests replace it.
let taughtObjects: () => string[] = () => listLabels().map((l) => l.name);
export function setTaughtObjects(source: () => string[]): void {
  taughtObjects = source;
}

/**
 * The choices in a Seeing dropdown: every taught object, read each time the
 * dropdown opens. A name the block still uses stays in the list after that
 * object is deleted, so deleting never rewrites a kid's program.
 */
function objectOptions(this: Blockly.FieldDropdown): Blockly.MenuOption[] {
  const names = [...taughtObjects()];
  const current = this.getValue();
  if (current && !names.includes(current)) names.push(current);
  // Blockly needs at least one option, hence the placeholder.
  return names.length > 0 ? names.map((n): Blockly.MenuOption => [n, n]) : [[NOTHING_TAUGHT, ""]];
}

/**
 * A dropdown of taught objects. A stock dropdown refuses any value that is not
 * in its list when it is set, which would rename the object in a saved program
 * if that object has since been forgotten. This one keeps whatever name it is
 * given; linkBlocks puts a warning on blocks whose object is not taught.
 */
class ObjectDropdown extends Blockly.FieldDropdown {
  constructor() {
    super(objectOptions);
  }

  protected override doClassValidation_(newValue?: string): string | null {
    return typeof newValue === "string" ? newValue : null;
  }

  protected override doValueUpdate_(newValue: string): void {
    // Rebuild the list with the new name in it, so the block shows that name.
    this.value_ = newValue;
    this.getOptions(false);
    super.doValueUpdate_(newValue);
  }
}

// The move and turn blocks keep their solid arrow characters (the other
// blocks have icons). U+FE0E asks for the plain text arrow, not a coloured
// emoji.
const T = "\uFE0E";

/**
 * The ready-made turn blocks. Each arrow points where the robot ends up
 * facing. Bigger turns are made by stacking them. "turn_left" / "turn_right"
 * keep their old names, so programs and levels from before still work.
 */
export const TURN_BLOCKS: { type: string; dir: -1 | 1; degrees: number; label: string; python: string }[] = [
  { type: "turn_left", dir: -1, degrees: 90, label: `⬅${T} turn left 90°`, python: "turn_left()" },
  { type: "turn_left_45", dir: -1, degrees: 45, label: `⬉${T} turn left 45°`, python: "turn_left(45)" },
  { type: "turn_right_45", dir: 1, degrees: 45, label: `⬈${T} turn right 45°`, python: "turn_right(45)" },
  { type: "turn_right", dir: 1, degrees: 90, label: `➡${T} turn right 90°`, python: "turn_right()" },
  { type: "turn_around", dir: 1, degrees: 180, label: `⬇${T} turn around 180°`, python: "turn_around()" },
];

/** In a level's block list, "turn" means all the turn blocks. */
export const TURN_GROUP = "turn";

/** True if a level that allows `allowed` (null = everything) offers `type`. */
export function blockAllowed(allowed: string[] | null, type: string): boolean {
  if (!allowed) return true;
  if (allowed.includes(type)) return true;
  return allowed.includes(TURN_GROUP) && TURN_BLOCKS.some((t) => t.type === type);
}

let defined = false;

export function defineBlocks(): void {
  if (defined) return;
  defined = true;

  Blockly.common.defineBlocksWithJsonArray([
    {
      type: START_BLOCK,
      message0: "%1 when Run is pressed",
      args0: [icon("start")],
      nextStatement: null,
      colour: COLOURS.events,
      tooltip: "Your program starts here.",
    },
    {
      type: "move_forward",
      message0: `⬆${T} move forward %1 steps`,
      args0: [{ type: "field_number", name: "STEPS", value: 3, min: 1, max: 10, precision: 1 }],
      previousStatement: null,
      nextStatement: null,
      colour: COLOURS.move,
      tooltip: "Drive forward. 1 step is about 10 cm.",
    },
    {
      type: "move_backward",
      message0: `⬇${T} move back %1 steps`,
      args0: [{ type: "field_number", name: "STEPS", value: 3, min: 1, max: 10, precision: 1 }],
      previousStatement: null,
      nextStatement: null,
      colour: COLOURS.move,
      tooltip: "Drive backward. 1 step is about 10 cm.",
    },
    ...TURN_BLOCKS.map((t) => ({
      type: t.type,
      message0: t.label,
      previousStatement: null,
      nextStatement: null,
      colour: COLOURS.move,
      tooltip:
        t.degrees === 180
          ? "Spin half a turn, to face the other way."
          : t.degrees === 45
            ? `Spin an eighth of a turn ${t.dir < 0 ? "left" : "right"}, to face along a diagonal.`
            : `Spin a quarter turn to the ${t.dir < 0 ? "left" : "right"}.`,
    })),
    {
      type: "play_song",
      message0: "%1 play %2",
      args0: [icon("song"), { type: "field_dropdown", name: "SONG", options: SONGS }],
      previousStatement: null,
      nextStatement: null,
      colour: COLOURS.sound,
      tooltip: "Play a tune. The last four are short beeps.",
    },
    {
      type: "repeat_times",
      message0: "%1 repeat %2 times",
      args0: [icon("repeat"), { type: "field_number", name: "TIMES", value: 4, min: 1, max: 10, precision: 1 }],
      message1: "%1",
      args1: [{ type: "input_statement", name: "DO" }],
      previousStatement: null,
      nextStatement: null,
      colour: COLOURS.control,
      tooltip: "Do the blocks inside again and again.",
    },
    {
      type: "wait_seconds",
      message0: "%1 wait %2 seconds",
      args0: [icon("wait"), { type: "field_number", name: "SECONDS", value: 1, min: 0.5, max: 10, precision: 0.5 }],
      previousStatement: null,
      nextStatement: null,
      colour: COLOURS.control,
      tooltip: "Pause before the next block.",
    },
  ]);

  const seeIcon = () => {
    const { src, alt } = iconImage("see");
    return new Blockly.FieldImage(src, ICON_SIZE, ICON_SIZE, alt);
  };

  // The Seeing blocks. Their dropdowns are filled when opened, so they are
  // defined in code instead of JSON.
  Blockly.Blocks[WHEN_I_SEE] = {
    init(this: Blockly.Block) {
      this.appendDummyInput()
        .appendField(seeIcon())
        .appendField("when I see")
        .appendField<string>(new ObjectDropdown(), "OBJECT");
      this.setNextStatement(true);
      this.setColour(COLOURS.see);
      this.setTooltip("Runs the blocks below when the robot sees this object.");
    },
  };
  Blockly.Blocks[IF_I_SEE] = {
    init(this: Blockly.Block) {
      this.appendDummyInput()
        .appendField(seeIcon())
        .appendField("if I see")
        .appendField<string>(new ObjectDropdown(), "OBJECT");
      this.appendStatementInput("DO");
      this.appendDummyInput().appendField("else");
      this.appendStatementInput("ELSE");
      this.setPreviousStatement(true);
      this.setNextStatement(true);
      this.setColour(COLOURS.see);
      this.setTooltip("Does the first blocks if the robot sees this object right now, the others if not.");
    },
  };

  const g = javascriptGenerator;

  g.forBlock[START_BLOCK] = () => "";
  // A "when I see" stack becomes a function in generateProgram, not inline code.
  g.forBlock[WHEN_I_SEE] = () => "";
  g.forBlock[IF_I_SEE] = (b, gen) => {
    const name = JSON.stringify(String(b.getFieldValue("OBJECT") ?? ""));
    const yes = gen.statementToCode(b, "DO");
    const no = gen.statementToCode(b, "ELSE");
    return `if (seesNow(${name})) {\n${yes}} else {\n${no}}\n`;
  };
  g.forBlock["move_forward"] = (b) => `moveSteps(${Number(b.getFieldValue("STEPS"))});\n`;
  g.forBlock["move_backward"] = (b) => `moveSteps(${-Number(b.getFieldValue("STEPS"))});\n`;
  for (const t of TURN_BLOCKS) g.forBlock[t.type] = () => `turn(${t.dir}, ${t.degrees});\n`;
  g.forBlock["play_song"] = (b) => `playSong(${Number(b.getFieldValue("SONG"))});\n`;
  g.forBlock["wait_seconds"] = (b) => `wait(${Number(b.getFieldValue("SECONDS"))});\n`;
  g.forBlock["repeat_times"] = (b, gen) => {
    const times = Number(b.getFieldValue("TIMES"));
    const i = gen.nameDB_!.getDistinctName("count", Blockly.Names.NameType.VARIABLE);
    const body = gen.statementToCode(b, "DO");
    return `for (var ${i} = 0; ${i} < ${times}; ${i}++) {\n${body}}\n`;
  };

  // Before every block: run any "when I see" that is waiting, then announce
  // the block so the UI can light it up.
  g.STATEMENT_PREFIX = "__events();\nhighlightBlock(%1);\n";
  g.addReservedWords("highlightBlock,moveSteps,turn,playSong,wait,onSee,seesNow,__events");
}

/**
 * Turn the workspace into code. Only blocks under a hat run: "when Run is
 * pressed" or "when I see". Loose blocks are ignored.
 *
 * Each "when I see" stack becomes a function registered with `onSee`, ahead of
 * the main program, so it is already listening during the first move.
 */
export function generateProgram(workspace: Blockly.Workspace): string {
  defineBlocks();
  const tops = workspace.getTopBlocks(true);
  const starts = tops.filter((b) => b.type === START_BLOCK);
  // A hat with no object chosen, or with nothing under it, has nothing to do.
  const sightings = tops.filter((b) => b.type === WHEN_I_SEE && b.getFieldValue("OBJECT") && b.getNextBlock());
  if (starts.length === 0 && sightings.length === 0) return "";

  const g = javascriptGenerator;
  g.init(workspace);
  const handlers = sightings.map((hat, i) => {
    const body = String(g.blockToCode(hat.getNextBlock()));
    const lit = `highlightBlock(${g.quote_(hat.id)});\n`;
    return (
      `function on_see_${i}() {\n${g.prefixLines(lit + body, g.INDENT)}}\n` +
      `onSee(${JSON.stringify(String(hat.getFieldValue("OBJECT")))}, on_see_${i});\n`
    );
  });
  const main = starts.map((b) => g.blockToCode(b)).join("\n");
  return g.finish([...handlers, typeof main === "string" ? main : ""].join("\n"));
}
