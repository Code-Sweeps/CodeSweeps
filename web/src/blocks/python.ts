import * as Blockly from "blockly";
import { pythonGenerator } from "blockly/python";
import { SONGS, START_BLOCK, defineBlocks } from "./blocks";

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
  // A quarter turn stays turn_right(), like before; other sizes show the degrees.
  g.forBlock["turn"] = (b) => {
    const name = b.getFieldValue("DIR") === "L" ? "turn_left" : "turn_right";
    const deg = Number(b.getFieldValue("DEG"));
    return deg === 90 ? `${name}()\n` : `${name}(${deg})\n`;
  };
  g.forBlock["play_song"] = (b) => `play_song(${g.quote_(songName(b.getFieldValue("SONG")))})\n`;
  g.forBlock["wait_seconds"] = (b) => `wait(${Number(b.getFieldValue("SECONDS"))})\n`;
  g.forBlock["repeat_times"] = (b, gen) => {
    const times = Number(b.getFieldValue("TIMES"));
    const i = gen.nameDB_!.getDistinctName("count", Blockly.Names.NameType.VARIABLE);
    const body = gen.statementToCode(b, "DO") || gen.PASS;
    return `for ${i} in range(${times}):\n${body}`;
  };
}

/** True if advanced mode can show this block type as Python. */
export function hasPython(type: string): boolean {
  defineGenerators();
  return type in pythonGenerator.forBlock;
}

/**
 * The workspace as simple Python. Like generateProgram(), only blocks under a
 * "when Run is pressed" block count; loose blocks are left out.
 */
export function generatePython(workspace: Blockly.Workspace): string {
  defineGenerators();
  const starts = workspace.getTopBlocks(true).filter((b) => b.type === START_BLOCK);
  const g = pythonGenerator;
  g.init(workspace);
  const code = starts.map((b) => g.blockToCode(b)).join("\n");
  // finish() puts blank lines where imports would go; there are none here.
  return g.finish(typeof code === "string" ? code : "").trim() + "\n";
}
