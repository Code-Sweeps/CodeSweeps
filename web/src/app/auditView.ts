import type { Pose } from "../robot/fakeRobot";
import type { Pt } from "../levels/pathTracker";

// One websocket command, with where the robot was when it was sent.
// Picking one shows that spot on the map (the audit). The map is then not
// the live robot, so coding stays locked until the two views match again.

export interface AuditEntry {
  id: number;
  text: string;
  pose: Pose;
  trail: Pt[];
}

export function snapshotCommand(id: number, text: string, pose: Pose, trail: Pt[]): AuditEntry {
  return {
    id,
    text,
    pose: { x: pose.x, y: pose.y, heading: pose.heading },
    trail: trail.map((p) => ({ x: p.x, y: p.y })),
  };
}

/** The map shows the picked command's pose, or the live robot when nothing is picked. */
export function viewPose(live: Pose, audit: AuditEntry | null): Pose {
  return audit ? audit.pose : live;
}

export function viewTrail(live: Pt[], audit: AuditEntry | null): Pt[] {
  return audit ? audit.trail : live;
}

/** A picked command means the map and the live robot disagree. */
export function codingLocked(audit: AuditEntry | null): boolean {
  return audit !== null;
}

/** x, y in cm and heading in degrees, for the grown-ups readout. */
export function formatPose(pose: Pose): string {
  const heading = ((pose.heading % 360) + 360) % 360;
  return `x ${(pose.x / 10).toFixed(0)} cm · y ${(pose.y / 10).toFixed(0)} cm · facing ${heading.toFixed(0)}°`;
}
