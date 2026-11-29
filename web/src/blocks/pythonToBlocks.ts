import * as Blockly from "blockly";
import { parser } from "@lezer/python";
import type { SyntaxNode } from "@lezer/common";
import { SONGS, START_BLOCK, TURN_DEGREES, blockAllowed, defineBlocks, generateProgram } from "./blocks";

// Advanced mode, the other way: Python that kids type becomes blocks.
// @lezer/python (the parser CodeMirror uses) reads the code; this file only
// maps the parts we support onto the same blocks the block editor has. The
// blocks then run through generateProgram() and the normal runtime, so STOP,
// the heartbeat and level scoring work the same in both modes.
//
// Each block's id is "line:N", so when the runtime lights up a block the code
// editor can light up line N instead.
//
// Supported, one per block: move_forward(n), move_backward(n), turn_left(),
// turn_right() (a quarter turn) or turn_left(45) / turn_right(135) etc.,
// play_song('name'), wait(seconds), `for x in range(n):`, pass
// and comments. Keep this in step with python.ts (blocks -> Python).

export interface CodeError {
  from: number;
  to: number;
  line: number;
  message: string;
}

type BlockJson = {
  type: string;
  id: string;
  fields?: Record<string, string | number>;
  inputs?: Record<string, { block: BlockJson }>;
  next?: { block: BlockJson };
};

type ArgKind = "count" | "seconds" | "song" | "degrees";

interface Command {
  type: string;
  /** Fields the command always sets, e.g. the turn direction. */
  fixed?: Record<string, string>;
  /** `optional` = may be left out, and then `fallback` is used. */
  arg?: { field: string; kind: ArgKind; optional?: boolean; fallback?: string };
  example: string;
}

/** The commands kids can type, and the block each one becomes. */
export const COMMANDS: Record<string, Command> = {
  move_forward: { type: "move_forward", arg: { field: "STEPS", kind: "count" }, example: "move_forward(3)" },
  move_backward: { type: "move_backward", arg: { field: "STEPS", kind: "count" }, example: "move_backward(3)" },
  turn_left: {
    type: "turn",
    fixed: { DIR: "L" },
    arg: { field: "DEG", kind: "degrees", optional: true, fallback: "90" },
    example: "turn_left(45)",
  },
  turn_right: {
    type: "turn",
    fixed: { DIR: "R" },
    arg: { field: "DEG", kind: "degrees", optional: true, fallback: "90" },
    example: "turn_right()",
  },
  play_song: { type: "play_song", arg: { field: "SONG", kind: "song" }, example: "play_song('happy')" },
  wait: { type: "wait_seconds", arg: { field: "SECONDS", kind: "seconds" }, example: "wait(1)" },
};
const LOOP_EXAMPLE = "for count in range(4):";

/** Examples of what can be typed, limited to the blocks a level allows. */
export function examplesFor(allowed: string[] | null): string[] {
  const ok = (type: string) => blockAllowed(allowed, type);
  const list = Object.values(COMMANDS)
    .filter((c) => ok(c.type))
    .map((c) => c.example);
  if (ok("repeat_times")) list.push(LOOP_EXAMPLE);
  return list;
}

/** "line:3" -> 3, anything else -> null. */
export function lineOfBlockId(id: string | null): number | null {
  const m = id?.match(/^line:(\d+)/);
  return m ? Number(m[1]) : null;
}

export interface ParsedCode {
  /** Blockly serialization JSON, ready for serialization.workspaces.load(). */
  json: object;
  errors: CodeError[];
}

/**
 * Read kids' Python and turn it into blocks. `allowed` limits the blocks to
 * those a level uses (null = all). On errors, `json` holds what could be read.
 */
export function pythonToBlocks(src: string, allowed: string[] | null = null): ParsedCode {
  const tree = parser.parse(src);
  const errors: CodeError[] = [];
  const usedIds = new Set<string>();

  const lineAt = (pos: number) => src.slice(0, pos).split("\n").length;
  const text = (n: SyntaxNode) => src.slice(n.from, n.to);
  const fail = (n: SyntaxNode, message: string) => {
    const line = lineAt(n.from);
    errors.push({ from: n.from, to: Math.max(n.to, n.from + 1), line, message: `Line ${line}: ${message}` });
  };
  const idFor = (n: SyntaxNode) => {
    const base = `line:${lineAt(n.from)}`;
    let id = base;
    for (let i = 2; usedIds.has(id); i++) id = `${base}:${i}`;
    usedIds.add(id);
    return id;
  };
  const allowedHere = (type: string, n: SyntaxNode, name: string) => {
    if (blockAllowed(allowed, type)) return true;
    fail(n, `this level doesn't use ${name}. Try: ${examplesFor(allowed).join(", ")}`);
    return false;
  };

  // Broken syntax first: one clear message per spot is enough for kids.
  tree.iterate({
    enter: (ref) => {
      if (!ref.type.isError) return;
      const node = ref.node;
      fail(node, "something isn't finished here. Check the brackets ( ) and the colon : at the end of a for line.");
      return false;
    },
  });
  if (errors.length > 0) return { json: emptyJson(), errors };

  /** The values between a call's brackets. */
  const readArgs = (call: SyntaxNode) => {
    const argList = call.getChild("ArgList");
    const args: SyntaxNode[] = [];
    for (let c = argList?.firstChild; c; c = c.nextSibling) {
      if (!["(", ")", ","].includes(c.name)) args.push(c);
    }
    return args;
  };

  const commandBlock = (stmt: SyntaxNode): BlockJson | null => {
    const call = stmt.getChild("CallExpression");
    const callee = call?.firstChild;
    if (!call || !callee || callee.name !== "VariableName" || stmt.firstChild?.name !== "CallExpression" || call.to !== stmt.to) {
      fail(stmt, `advanced mode only knows robot commands and for loops. Try: ${examplesFor(allowed).join(", ")}`);
      return null;
    }
    const name = text(callee);
    const cmd = COMMANDS[name];
    if (!cmd) {
      fail(callee, `I don't know ${name}(). Try: ${examplesFor(allowed).join(", ")}`);
      return null;
    }
    if (!allowedHere(cmd.type, callee, name)) return null;

    const args = readArgs(call);
    const block: BlockJson = { type: cmd.type, id: idFor(stmt) };
    if (cmd.fixed) block.fields = { ...cmd.fixed };
    if (!cmd.arg) {
      if (args.length > 0) fail(call, `${name}() doesn't need anything in the brackets.`);
      return block;
    }
    if (args.length === 0 && cmd.arg.optional) {
      block.fields = { ...block.fields, [cmd.arg.field]: cmd.arg.fallback ?? "" };
      return block;
    }
    if (args.length !== 1) {
      fail(call, `${name} needs one thing in the brackets, like ${cmd.example}`);
      return null;
    }
    const value = readValue(args[0], cmd.arg.kind, name, cmd.example);
    if (value === null) return null;
    block.fields = { ...block.fields, [cmd.arg.field]: value };
    return block;
  };

  const readValue = (arg: SyntaxNode, kind: ArgKind, name: string, example: string) => {
    if (kind === "degrees") {
      const n = arg.name === "Number" ? Number(text(arg)) : NaN;
      if (!TURN_DEGREES.includes(n)) {
        fail(arg, `${name} turns by 45, 90, 135, 180, 225, 270, 315 or 360, like ${name}(45)`);
        return null;
      }
      return String(n);
    }
    if (kind === "song") {
      const song = arg.name === "String" ? text(arg).slice(1, -1) : null;
      const match = SONGS.find(([label]) => label === song);
      if (!match) {
        fail(arg, `pick a song: ${SONGS.map(([label]) => `'${label}'`).join(", ")}`);
        return null;
      }
      return match[1];
    }
    const n = arg.name === "Number" ? Number(text(arg)) : NaN;
    // Same limits as the blocks, so the code can always turn back into blocks.
    const ok =
      kind === "count"
        ? Number.isInteger(n) && n >= 1 && n <= 10
        : n >= 0.5 && n <= 10 && Number.isInteger(n * 2);
    if (!ok) {
      fail(arg, kind === "count" ? `${name} needs a whole number from 1 to 10, like ${example}` : `wait needs seconds from 0.5 to 10, like wait(1) or wait(1.5)`);
      return null;
    }
    return n;
  };

  const loopBlock = (stmt: SyntaxNode): BlockJson | null => {
    if (!allowedHere("repeat_times", stmt, "for loops")) return null;
    const range = stmt.getChild("CallExpression");
    const body = stmt.getChild("Body");
    const callee = range?.firstChild;
    if (!range || !callee || text(callee) !== "range" || !body) {
      fail(stmt, `a loop looks like this: ${LOOP_EXAMPLE}`);
      return null;
    }
    const args = readArgs(range);
    const times = args.length === 1 ? readValue(args[0], "count", "range", "range(4)") : null;
    if (args.length !== 1) fail(range, "range needs one number, like range(4)");
    const block: BlockJson = { type: "repeat_times", id: idFor(stmt), fields: { TIMES: times ?? 1 } };
    const inner = chain(statements(body));
    if (inner) block.inputs = { DO: { block: inner } };
    return times === null ? null : block;
  };

  const statements = (parent: SyntaxNode): BlockJson[] => {
    const out: BlockJson[] = [];
    for (let c = parent.firstChild; c; c = c.nextSibling) {
      if (c.name === "Comment" || c.name === "PassStatement" || c.name === ":") continue;
      const block =
        c.name === "ExpressionStatement" ? commandBlock(c) : c.name === "ForStatement" ? loopBlock(c) : (fail(c, `advanced mode only knows robot commands and for loops. Try: ${examplesFor(allowed).join(", ")}`), null);
      if (block) out.push(block);
    }
    return out;
  };

  const body = chain(statements(tree.topNode));
  const start: BlockJson = { type: START_BLOCK, id: "start", ...(body ? { next: { block: body } } : {}) };
  return { json: { blocks: { languageVersion: 0, blocks: [{ ...start, x: 40, y: 40 }] } }, errors };
}

function chain(blocks: BlockJson[]): BlockJson | null {
  for (let i = blocks.length - 2; i >= 0; i--) blocks[i].next = { block: blocks[i + 1] };
  return blocks[0] ?? null;
}

function emptyJson(): object {
  return { blocks: { languageVersion: 0, blocks: [{ type: START_BLOCK, id: "start", x: 40, y: 40 }] } };
}

export interface CompiledCode extends ParsedCode {
  /** JavaScript for the runtime; empty when there are errors. */
  program: string;
  /** How many blocks the code stands for (for the level's bonus star). */
  blockCount: number;
}

/** Python -> blocks -> the same JavaScript the block editor would run. */
export function compilePython(src: string, allowed: string[] | null = null): CompiledCode {
  const parsed = pythonToBlocks(src, allowed);
  if (parsed.errors.length > 0) return { ...parsed, program: "", blockCount: 0 };
  defineBlocks();
  const ws = new Blockly.Workspace();
  try {
    Blockly.serialization.workspaces.load(parsed.json, ws);
    return { ...parsed, program: generateProgram(ws), blockCount: ws.getAllBlocks(false).length };
  } finally {
    ws.dispose();
  }
}
