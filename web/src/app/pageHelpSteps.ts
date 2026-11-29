import type { Route } from "./routes";
import type { View } from "./ViewSwitch";

export type PageHelpStep = {
  /** Always Free play for this tutorial. */
  route: Route;
  /** Stay on Code (blocks + arena), not Teach. */
  view: View;
  /** Spotlight selector; empty = full-screen dim (used for the blocks demo). */
  target: string;
  title: string;
  body: string;
  /** Interactive blocks → robot preview while the arena stays highlighted. */
  demo?: "blocks";
};

const FREE: Route = { page: "free" };

/** Slideshow that runs on the Free play page the kid is looking at. */
export const PAGE_HELP_STEPS: PageHelpStep[] = [
  {
    route: FREE,
    view: "code",
    target: "play-goal",
    title: "What to do",
    body: "Build a program with blocks, then press Run. The robot on the map drives your path.",
  },
  {
    route: FREE,
    view: "code",
    target: "play-blocks",
    title: "Move the code blocks",
    body: "Drag blocks from the toolbox into the workspace. Stack them under 'when Run is pressed'. Order matters — top runs first.",
  },
  {
    route: FREE,
    view: "code",
    target: "play-arena",
    title: "Watch the robot",
    body: "This map is the preview. When your program runs, the robot moves here — bumps into the box, turns, and drives back.",
  },
  {
    route: FREE,
    view: "code",
    // No spotlight: full card so the preview isn't clipped behind the map hole.
    target: "",
    title: "Change a block, see the move",
    body: "Tap forward, left, or right below. The little robot shows how the path would change — same idea as the big map when you press Run.",
    demo: "blocks",
  },
  {
    route: FREE,
    view: "code",
    target: "play-run",
    title: "Press Run",
    body: "When your blocks look right, press Run. STOP halts the robot. Back to start rewinds along the path.",
  },
  {
    route: FREE,
    view: "code",
    target: "play-teach",
    title: "Train an object",
    body: "Want Seeing blocks? Tap Train it, show the camera an object, then come back to Code to use it.",
  },
];

/** Asks the tutorial (PageHelp, in the app shell) to open, or close if it is open. */
export const TUTORIAL_EVENT = "roomba-tutorial";
export function toggleTutorial() {
  window.dispatchEvent(new Event(TUTORIAL_EVENT));
}
