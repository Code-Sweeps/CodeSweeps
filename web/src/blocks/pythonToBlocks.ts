import * as Blockly from "blockly";
import { parser } from "@lezer/python";
import type { SyntaxNode } from "@lezer/common";
import { IF_I_SEE, SONGS, START_BLOCK, TURN_BLOCKS, WHEN_I_SEE, blockAllowed, defineBlocks, generateProgram } from "./blocks";
import { describeAll, type BlockInfo } from "./describeBlock";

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
// turn_right() (a quarter turn), turn_left(45), turn_right(45),
// turn_around(), play_song('name'), wait(seconds), `for x in range(n):`, pass
// and comments. The Seeing blocks: `if i_see('apple'):` with an optional
// `else:`, and `def when_i_see_apple():` at the left edge for a "when I see"
// stack. Keep this in step with python.ts (blocks -> Python).

export interface CodeError {
  from: number;
  to: number;
  line: number;
  message: string;
}

type BlockJson = {
  type: string;
  id: string;
  x?: number;
  y?: number;
  fields?: Record<string, string | number>;
  inputs?: Record<string, { block: BlockJson }>;
  next?: { block: BlockJson };
};

type ArgKind = "count" | "seconds" | "song";

interface Command {
  type: string;
  arg?: { field: string; kind: ArgKind };
  /**
   * Turns: the block depends on the degrees in the brackets (none = 90).
   * Maps degrees to block type.
   */
  turns?: Record<number, string>;
  example: string;
}

const turnType = (dir: -1 | 1, degrees: number) =>
  TURN_BLOCKS.find((t) => t.dir === dir && t.degrees === degrees)?.type ?? "turn_around";

/** The commands kids can type, and the block each one becomes. */
export const COMMANDS: Record<string, Command> = {
  move_forward: { type: "move_forward", arg: { field: "STEPS", kind: "count" }, example: "move_forward(3)" },
  move_backward: { type: "move_backward", arg: { field: "STEPS", kind: "count" }, example: "move_backward(3)" },
  turn_left: { type: "turn_left", turns: { 45: turnType(-1, 45), 90: "turn_left", 180: "turn_around" }, example: "turn_left(45)" },
  turn_right: { type: "turn_right", turns: { 45: turnType(1, 45), 90: "turn_right", 180: "turn_around" }, example: "turn_right()" },
  turn_around: { type: "turn_around", example: "turn_around()" },
  play_song: { type: "play_song", arg: { field: "SONG", kind: "song" }, example: "play_song('happy')" },
  wait: { type: "wait_seconds", arg: { field: "SECONDS", kind: "seconds" }, example: "wait(1)" },
};
const LOOP_EXAMPLE = "for count in range(4):";
const IF_EXAMPLE = "if i_see('apple'):";
const WHEN_EXAMPLE = "def when_i_see_apple():";
/** Object names are what the Teach panel makes: lower-case letters, digits and underscores. */
const OBJECT_NAME = /^[a-z0-9_]+$/;

/** Examples of what can be typed, limited to the blocks a level allows. */
export function examplesFor(allowed: string[] | null): string[] {
  const ok = (type: string) => blockAllowed(allowed, type);
  const list = Object.values(COMMANDS)
    .filter((c) => ok(c.type))
    .map((c) => c.example);
  if (ok("repeat_times")) list.push(LOOP_EXAMPLE);
  if (ok(IF_I_SEE)) list.push(IF_EXAMPLE);
  if (ok(WHEN_I_SEE)) list.push(WHEN_EXAMPLE);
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
    if (cmd.turns) {
      if (args.length === 0) return block; // a quarter turn
      const n = args.length === 1 && args[0].name === "Number" ? Number(text(args[0])) : NaN;
      const type = cmd.turns[n];
      if (!type) {
        fail(args[0] ?? call, `${name} turns by 45 or 90, like ${name}(45). For half a turn, use turn_around()`);
        return null;
      }
      if (!allowedHere(type, callee, name)) return null;
      return { ...block, type };
    }
    if (!cmd.arg) {
      if (args.length > 0) fail(call, `${name}() doesn't need anything in the brackets.`);
      return block;
    }
    if (args.length !== 1) {
      fail(call, `${name} needs one thing in the brackets, like ${cmd.example}`);
      return null;
    }
    const value = readValue(args[0], cmd.arg.kind, name, cmd.example);
    if (value === null) return null;
    block.fields = { [cmd.arg.field]: value };
    return block;
  };

  const readValue = (arg: SyntaxNode, kind: ArgKind, name: string, example: string) => {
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

  /** `if i_see('apple'):` with an optional `else:` -> an "if I see" block. */
  const ifBlock = (stmt: SyntaxNode): BlockJson | null => {
    if (!allowedHere(IF_I_SEE, stmt, "if i_see")) return null;
    if (stmt.getChild("elif")) {
      fail(stmt.getChild("elif")!, "elif isn't something the blocks have. Put another if inside the else instead.");
      return null;
    }
    const cond = stmt.firstChild?.nextSibling;
    const callee = cond?.name === "CallExpression" ? cond.firstChild : null;
    const args = cond && callee && text(callee) === "i_see" ? readArgs(cond) : [];
    const name = args.length === 1 && args[0].name === "String" ? text(args[0]).slice(1, -1) : "";
    if (!OBJECT_NAME.test(name)) {
      fail(cond ?? stmt, `an if asks what the robot sees, like this: ${IF_EXAMPLE}`);
      return null;
    }
    const [yes, no] = stmt.getChildren("Body");
    const block: BlockJson = { type: IF_I_SEE, id: idFor(stmt), fields: { OBJECT: name } };
    const inputs: Record<string, { block: BlockJson }> = {};
    const doBlocks = yes ? chain(statements(yes)) : null;
    const elseBlocks = no ? chain(statements(no)) : null;
    if (doBlocks) inputs.DO = { block: doBlocks };
    if (elseBlocks) inputs.ELSE = { block: elseBlocks };
    if (Object.keys(inputs).length > 0) block.inputs = inputs;
    return block;
  };

  /** `def when_i_see_apple():` -> a "when I see" stack of its own. */
  const whenBlock = (stmt: SyntaxNode): BlockJson | null => {
    if (!allowedHere(WHEN_I_SEE, stmt, "when_i_see")) return null;
    const nameNode = stmt.getChild("VariableName");
    const name = nameNode ? text(nameNode).match(/^when_i_see_(.+)$/)?.[1] : undefined;
    const params = stmt.getChild("ParamList");
    const hasParams = params ? text(params).replace(/[\s()]/g, "") !== "" : false;
    const body = stmt.getChild("Body");
    if (!name || !OBJECT_NAME.test(name) || hasParams || !body) {
      fail(nameNode ?? stmt, `a def is for what the robot does when it sees something. Name it when_i_see_ and the object, like this: ${WHEN_EXAMPLE}`);
      return null;
    }
    const block: BlockJson = { type: WHEN_I_SEE, id: idFor(stmt), fields: { OBJECT: name } };
    const inner = chain(statements(body));
    if (inner) block.next = { block: inner };
    return block;
  };

  /** The blocks for a run of lines. `hats` collects "when I see" stacks, which only the top level may hold. */
  const statements = (parent: SyntaxNode, hats?: BlockJson[]): BlockJson[] => {
    const out: BlockJson[] = [];
    for (let c = parent.firstChild; c; c = c.nextSibling) {
      if (c.name === "Comment" || c.name === "PassStatement" || c.name === ":") continue;
      if (c.name === "FunctionDefinition") {
        if (!hats) {
          fail(c, "a def goes at the left edge, not inside a loop or an if.");
          continue;
        }
        const hat = whenBlock(c);
        if (hat) hats.push(hat);
        continue;
      }
      const block =
        c.name === "ExpressionStatement"
          ? commandBlock(c)
          : c.name === "ForStatement"
            ? loopBlock(c)
            : c.name === "IfStatement"
              ? ifBlock(c)
              : (fail(c, `advanced mode only knows robot commands and for loops. Try: ${examplesFor(allowed).join(", ")}`), null);
      if (block) out.push(block);
    }
    return out;
  };

  const hats: BlockJson[] = [];
  const body = chain(statements(tree.topNode, hats));
  const start: BlockJson = { type: START_BLOCK, id: "start", ...(body ? { next: { block: body } } : {}) };
  // "When I see" stacks sit in a row to the right of the main program.
  const placed = hats.map((hat, i) => ({ ...hat, x: 420 + i * 380, y: 40 }));
  return { json: { blocks: { languageVersion: 0, blocks: [{ ...start, x: 40, y: 40 }, ...placed] } }, errors };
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
  /**
   * Each block's type and inputs, by the block ids in `program`. The blocks
   * themselves are thrown away after compiling, so run records (#59) read this.
   */
  blocks: Record<string, BlockInfo>;
}

/** Python -> blocks -> the same JavaScript the block editor would run. */
export function compilePython(src: string, allowed: string[] | null = null): CompiledCode {
  const parsed = pythonToBlocks(src, allowed);
  if (parsed.errors.length > 0) return { ...parsed, program: "", blockCount: 0, blocks: {} };
  defineBlocks();
  const ws = new Blockly.Workspace();
  try {
    Blockly.serialization.workspaces.load(parsed.json, ws);
    return {
      ...parsed,
      program: generateProgram(ws),
      blockCount: ws.getAllBlocks(false).length,
      blocks: describeAll(ws),
    };
  } finally {
    ws.dispose();
  }
}
