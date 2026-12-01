import { describe, expect, it } from "vitest";
import {
  codingLocked,
  commandLabel,
  debugPrompt,
  formatPose,
  reasonReady,
  snapshotCommand,
  viewPose,
  viewTrail,
  wrongStepEntry,
  type AuditEntry,
} from "./auditView";

const live = { x: 100, y: 20, heading: 90 };
const trail = [
  { x: 0, y: 0 },
  { x: 100, y: 20 },
];

describe("audit view", () => {
  it("copies the pose and the trail from the moment of the command", () => {
    const pose = { x: 40, y: -10, heading: 400 };
    const path = [{ x: 0, y: 0 }];
    const entry = snapshotCommand(3, "drive left=150 right=150", pose, path);
    pose.x = 999;
    path.push({ x: 5, y: 5 });
    expect(entry.pose).toEqual({ x: 40, y: -10, heading: 400 });
    expect(entry.trail).toEqual([{ x: 0, y: 0 }]);
    expect(entry.blockId).toBeNull();
  });

  it("keeps the block that sent the command", () => {
    const entry = snapshotCommand(4, "drive left=150 right=150", live, [], "block-forward");
    expect(entry.blockId).toBe("block-forward");
  });

  it("shows the live robot until a command is picked, then that command's spot", () => {
    expect(viewPose(live, null)).toBe(live);
    const entry = snapshotCommand(1, "stop", { x: 50, y: 0, heading: 0 }, []);
    expect(viewPose(live, entry)).toEqual({ x: 50, y: 0, heading: 0 });
    expect(viewTrail(trail, null)).toBe(trail);
    expect(viewTrail(trail, entry)).toEqual([]);
  });

  it("locks coding while the map is on an old command", () => {
    expect(codingLocked(null)).toBe(false);
    expect(codingLocked(snapshotCommand(1, "stop", live, []))).toBe(true);
  });

  it("writes the position in centimetres", () => {
    expect(formatPose({ x: 125, y: -40, heading: -90 })).toBe("x 13 cm · y -4 cm · facing 270°");
  });
});

const pose = { x: 0, y: 0, heading: 0 };
const entry = (id: number, text: string, blockId: string | null): AuditEntry =>
  snapshotCommand(id, text, pose, [], blockId);

describe("wrong step", () => {
  const log = [
    entry(1, "drive left=150 right=150", "forward"),
    entry(2, "stop", "forward"),
    entry(3, "drive left=-80 right=80", "turn"),
    entry(4, "stop", "turn"),
    entry(5, "drive left=150 right=150", "forward-again"),
    entry(6, "stop", "forward-again"),
  ];

  it("pins the last go command from the block that was running, not its stop", () => {
    expect(wrongStepEntry(log, "forward-again", "off")?.id).toBe(5);
    expect(wrongStepEntry(log, "turn", "past")?.id).toBe(3);
  });

  it("falls back to the latest go command when that block sent none", () => {
    expect(wrongStepEntry(log, "wait", "short")?.id).toBe(5);
    expect(wrongStepEntry([], "forward", "off")).toBeNull();
  });

  it("pins the tune when the bell was wrong, even after a later drive", () => {
    const withSong = [...log.slice(0, 2), entry(7, "sound 2", "song"), entry(5, "drive left=150 right=150", "forward-again")];
    expect(wrongStepEntry(withSong, "forward-again", "wrong-song")?.id).toBe(7);
    expect(wrongStepEntry(withSong, "song", "silent")?.id).toBe(7);
  });

  it("names a go command the way the blocks do", () => {
    expect(commandLabel("drive left=150 right=150")).toBe("go forward");
    expect(commandLabel("drive left=-150 right=-150")).toBe("go backward");
    expect(commandLabel("drive left=80 right=-80")).toBe("turn right");
    expect(commandLabel("drive left=-80 right=80")).toBe("turn left");
    expect(commandLabel("stop")).toBe("stop");
    expect(commandLabel("sound 1")).toBe("play a tune");
  });

  it("asks why that step was wrong without giving the fix", () => {
    const prompt = debugPrompt("past", "go forward");
    expect(prompt).toContain("go forward");
    expect(prompt).toContain("Why");
    expect(prompt).not.toMatch(/fewer steps/i);
    expect(reasonReady("  ")).toBe(false);
    expect(reasonReady("the turn before it was the wrong way")).toBe(true);
  });
});
