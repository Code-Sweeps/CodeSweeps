import * as Blockly from "blockly";
import { pythonGenerator } from "blockly/python";
import { IF_I_SEE, SONGS, START_BLOCK, WHEN_I_SEE, defineBlocks } from "./blocks";

// Advanced mode: show the blocks as simple Python, using Blockly's own Python
// generator. This text is for reading only; the robot still runs the
// JavaScript from generateProgram(). Each block becomes one call named after
// the block, so kids can match a line to the block it came from:
//
//   # when Run is pressed
//   for count in range(4):
//       move_forward(3)
//       turn_right()
//   play_song('victory')
//
// The Seeing blocks: "if I see" is `if i_see('apple'):` with an `else:`, and
// each "when I see" stack is a function named after its object,
// `def when_i_see_apple():`, written after the main program.
//
// A new block needs a line here too; python.test.ts fails until it has one.

let defined = false;

function defineGenerators(): void {
  if (defined) return;
  defined = true;
  defineBlocks();

  const g = pythonGenerator;
  g.INDENT = "    "; // Python's usual 4 spaces (Blockly defaults to 2)

  const songName = (id: string) => SONGS.find(([, v]) => v === id)?.[0] ?? id;

  g.forBlock[START_BLOCK] = () => "# when Run is pressed\n";
  g.forBlock["move_forward"] = (b) => `move_forward(${Number(b.getFieldValue("STEPS"))})\n`;
  g.forBlock["move_backward"] = (b) => `move_backward(${Number(b.getFieldValue("STEPS"))})\n`;
  g.forBlock["turn_left"] = () => "turn_left()\n";
  g.forBlock["turn_right"] = () => "turn_right()\n";
  g.forBlock["play_song"] = (b) => `play_song(${g.quote_(songName(b.getFieldValue("SONG")))})\n`;
  g.forBlock["wait_seconds"] = (b) => `wait(${Number(b.getFieldValue("SECONDS"))})\n`;
  g.forBlock["repeat_times"] = (b, gen) => {
    const times = Number(b.getFieldValue("TIMES"));
    const i = gen.nameDB_!.getDistinctName("count", Blockly.Names.NameType.VARIABLE);
    const body = gen.statementToCode(b, "DO") || gen.PASS;
    return `for ${i} in range(${times}):\n${body}`;
  };
  g.forBlock[IF_I_SEE] = (b, gen) => {
    const name = g.quote_(String(b.getFieldValue("OBJECT") ?? ""));
    const yes = gen.statementToCode(b, "DO") || gen.PASS;
    const no = gen.statementToCode(b, "ELSE") || gen.PASS;
    return `if i_see(${name}):\n${yes}else:\n${no}`;
  };
  // A "when I see" stack becomes a function in generatePython, not inline code.
  g.forBlock[WHEN_I_SEE] = () => "";
}

/** True if advanced mode can show this block type as Python. */
export function hasPython(type: string): boolean {
  defineGenerators();
  return type in pythonGenerator.forBlock;
}

/**
 * The workspace as simple Python. Like generateProgram(), only blocks under a
 * hat count ("when Run is pressed" or "when I see"); loose blocks are left out.
 */
export function generatePython(workspace: Blockly.Workspace): string {
  defineGenerators();
  const tops = workspace.getTopBlocks(true);
  const starts = tops.filter((b) => b.type === START_BLOCK);
  // The same hats generateProgram() runs: an object chosen, and blocks under it.
  const sightings = tops.filter((b) => b.type === WHEN_I_SEE && b.getFieldValue("OBJECT") && b.getNextBlock());
  const g = pythonGenerator;
  g.init(workspace);
  const main = starts.map((b) => g.blockToCode(b)).join("\n");
  const handlers = sightings.map(
    (hat) => `def when_i_see_${hat.getFieldValue("OBJECT")}():\n${g.prefixLines(String(g.blockToCode(hat.getNextBlock())), g.INDENT)}`,
  );
  const code = [typeof main === "string" ? main : "", ...handlers].join("\n");
  // finish() puts blank lines where imports would go; there are none here.
  return g.finish(code).trim() + "\n";
}
