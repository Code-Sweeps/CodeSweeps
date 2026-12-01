import type { Pose } from "../robot/fakeRobot";
import type { Pt } from "../levels/pathTracker";

// One websocket command, with where the robot was when it was sent, and the
// block that sent it. Picking one shows that spot on the map and lights up
// that block (the audit). The map is then not the live robot, so coding stays
// locked until the two views match again.
//
// A failed try pins the go command that was running. The student says why that
// step was wrong before the blocks unlock. The reason stays on this page only:
// it is not saved and not sent anywhere.

export interface AuditEntry {
  id: number;
  text: string;
  pose: Pose;
  trail: Pt[];
  /** The block highlighted when this command was sent, or null if none was. */
  blockId: string | null;
}

/** How a try missed, matching the result the play page already shows. */
export type StepFault = "off" | "short" | "past" | "silent" | "wrong-song";

export function snapshotCommand(
  id: number,
  text: string,
  pose: Pose,
  trail: Pt[],
  blockId: string | null = null,
): AuditEntry {
  return {
    id,
    text,
    pose: { x: pose.x, y: pose.y, heading: pose.heading },
    trail: trail.map((p) => ({ x: p.x, y: p.y })),
    blockId,
  };
}

/** A drive, stop, or tune, in the words the blocks use. */
export function commandLabel(line: string): string {
  const drive = /^drive left=(-?\d+) right=(-?\d+)$/.exec(line.trim());
  if (drive) {
    const left = Number(drive[1]);
    const right = Number(drive[2]);
    if (left !== 0 && right !== 0 && Math.sign(left) !== Math.sign(right)) {
      return left > 0 ? "turn right" : "turn left";
    }
    if (left === 0 && right === 0) return "stop";
    return left + right < 0 ? "go backward" : "go forward";
  }
  if (line.trim() === "stop") return "stop";
  if (line.startsWith("sound")) return "play a tune";
  if (line.startsWith("bump")) return "bump";
  return line.trim();
}

const DRIVE = /^drive /;
const SOUND = /^sound /;

/**
 * The command to pin on a failed try: the last go (or tune) from the block
 * that was running. A later stop from that same block does not count. If that
 * block sent nothing of the right kind, the latest matching command is used.
 */
export function wrongStepEntry(log: AuditEntry[], blockId: string | null, fault: StepFault): AuditEntry | null {
  const want = fault === "silent" || fault === "wrong-song" ? SOUND : DRIVE;
  const isWanted = (entry: AuditEntry) => want.test(entry.text.trim());
  for (let i = log.length - 1; i >= 0; i--) {
    if (isWanted(log[i]) && (blockId === null || log[i].blockId === blockId)) return log[i];
  }
  if (blockId !== null) {
    for (let i = log.length - 1; i >= 0; i--) if (isWanted(log[i])) return log[i];
    for (let i = log.length - 1; i >= 0; i--) if (log[i].blockId === blockId) return log[i];
  }
  return log[log.length - 1] ?? null;
}

/** The question for a pinned step. It names the command, not the fix. */
export function debugPrompt(fault: StepFault, step: string): string {
  const look = `Look at the lit-up block. It sent “${step}”.`;
  switch (fault) {
    case "off":
      return `The robot left the path on this step. ${look} Why did this step take it off the path?`;
    case "short":
      return `The robot stopped before the star. ${look} Why didn't this step get it all the way there?`;
    case "past":
      return `The robot drove past the star. ${look} Why did this step go too far?`;
    case "silent":
      return `The bell didn't ring. ${look} Why didn't this step ring the bell?`;
    case "wrong-song":
      return `This step played the wrong tune. ${look} Why is this the wrong tune?`;
  }
}

/** A reason counts once it has some words. It is not checked for being right. */
export function reasonReady(text: string): boolean {
  return text.trim().length > 0;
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
