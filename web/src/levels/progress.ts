// Which levels this browser has finished (✓) or finished with the bonus (⭐).
// Kept in localStorage so the homepage remembers progress between visits.
// No names or student data: just level ids.

export type LevelProgress = Record<number, "done" | "bonus">;

const KEY = "roomba-coder.progress.v1";

export function loadProgress(): LevelProgress {
  try {
    const raw = localStorage.getItem(KEY);
    const data: unknown = raw ? JSON.parse(raw) : {};
    return data && typeof data === "object" ? (data as LevelProgress) : {};
  } catch {
    return {};
  }
}

export function recordProgress(id: number, bonus: boolean): LevelProgress {
  const p = loadProgress();
  p[id] = bonus || p[id] === "bonus" ? "bonus" : "done";
  try {
    localStorage.setItem(KEY, JSON.stringify(p));
  } catch {
    // storage blocked: progress just isn't remembered
  }
  return p;
}

export function clearProgress(): void {
  try {
    localStorage.removeItem(KEY);
  } catch {
    // ignore
  }
}
