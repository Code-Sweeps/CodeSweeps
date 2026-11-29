import { describe, expect, it } from "vitest";
import { codingLocked, formatPose, snapshotCommand, viewPose, viewTrail } from "./auditView";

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
