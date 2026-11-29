import type { Level, RangeId, StepPoint } from "./types";

// Teacher-made levels, kept in this browser's localStorage. Only level data is
// stored (titles, paths, settings) — never camera frames or anything about
// students. Teachers move levels between computers with a share code.

const KEY = "roomba-coder.custom-levels.v1";
const FIRST_CUSTOM_ID = 1000;

/** Small storage interface so tests can pass a fake. */
export interface KeyValueStore {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

function browserStore(): KeyValueStore | null {
  try {
    return typeof localStorage === "undefined" ? null : localStorage;
  } catch {
    return null; // storage can be blocked (private mode, school policies)
  }
}

export function loadCustomLevels(store: KeyValueStore | null = browserStore()): Level[] {
  if (!store) return [];
  try {
    const raw = store.getItem(KEY);
    if (!raw) return [];
    const list: unknown = JSON.parse(raw);
    return Array.isArray(list) ? list.map(parseLevel).filter((l): l is Level => l !== null) : [];
  } catch {
    return [];
  }
}

function writeAll(levels: Level[], store: KeyValueStore | null): boolean {
  if (!store) return false;
  try {
    store.setItem(KEY, JSON.stringify(levels));
    return true;
  } catch {
    return false;
  }
}

/** Adds or replaces a level (matched by id). Returns false if it couldn't be saved. */
export function saveCustomLevel(level: Level, store: KeyValueStore | null = browserStore()): boolean {
  const all = loadCustomLevels(store);
  const i = all.findIndex((l) => l.id === level.id);
  const toSave = { ...level, custom: true };
  if (i >= 0) all[i] = toSave;
  else all.push(toSave);
  return writeAll(all, store);
}

export function deleteCustomLevel(id: number, store: KeyValueStore | null = browserStore()): boolean {
  return writeAll(
    loadCustomLevels(store).filter((l) => l.id !== id),
    store,
  );
}

export function nextCustomId(existing: Level[]): number {
  return Math.max(FIRST_CUSTOM_ID - 1, ...existing.map((l) => l.id)) + 1;
}

/** A share code teachers can copy into another browser: plain JSON. */
export function toShareCode(level: Level): string {
  const { id: _id, custom: _custom, ...rest } = level;
  return JSON.stringify({ roombaLevel: 1, ...rest });
}

/** Reads a share code. Returns null if it isn't a valid level. */
export function fromShareCode(code: string, id: number): Level | null {
  try {
    const data = JSON.parse(code.trim());
    if (!data || data.roombaLevel !== 1) return null;
    return parseLevel({ ...data, id, custom: true });
  } catch {
    return null;
  }
}

const RANGE_IDS: RangeId[] = ["starter", "explorer", "master"];

/** Checks the shape of untrusted level data (from storage or a share code). */
function parseLevel(x: unknown): Level | null {
  if (!x || typeof x !== "object") return null;
  const o = x as Record<string, unknown>;
  const isStr = (v: unknown, max = 300) => typeof v === "string" && v.length <= max;
  const path = o.path;
  const pathOk =
    Array.isArray(path) &&
    path.length >= 2 &&
    path.length <= 200 &&
    path.every((p) => Array.isArray(p) && p.length === 2 && p.every((n) => Number.isInteger(n) && Math.abs(n) <= 100));
  if (
    typeof o.id !== "number" ||
    !isStr(o.title, 80) ||
    !isStr(o.instructions) ||
    !Array.isArray(o.blocks) ||
    !o.blocks.every((b) => isStr(b, 40)) ||
    !pathOk
  ) {
    return null;
  }
  return {
    id: o.id,
    title: o.title as string,
    instructions: o.instructions as string,
    blocks: o.blocks as string[],
    path: path as StepPoint[],
    toleranceCm: typeof o.toleranceCm === "number" ? Math.min(40, Math.max(5, o.toleranceCm)) : undefined,
    bonusBlocks: typeof o.bonusBlocks === "number" ? Math.max(1, Math.round(o.bonusBlocks)) : undefined,
    hint: isStr(o.hint) ? (o.hint as string) : undefined,
    range: RANGE_IDS.includes(o.range as RangeId) ? (o.range as RangeId) : undefined,
    concept: isStr(o.concept, 60) ? (o.concept as string) : undefined,
    custom: true,
  };
}
