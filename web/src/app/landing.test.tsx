import { describe, expect, it } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import LandingPage from "./LandingPage";
import { href, parseRoute } from "./routes";
import { END_REST, chimePitch, endPitch, startSweepSound } from "./sweepSound";
import { gulp, itemPose, pull, robotX, sweepDuration, type SweepItem, type SweepLayout } from "./sweep";

// No DOM library in this project, so the page is checked as server-rendered
// markup and the drive is checked through its maths. How it looks in the
// browser is checked by hand; see the PR.

describe("routes", () => {
  it("opens on the landing page", () => {
    expect(parseRoute("")).toEqual({ page: "landing" });
    expect(parseRoute("#/")).toEqual({ page: "landing" });
    expect(href({ page: "landing" })).toBe("#/");
  });

  it("keeps the levels page at its own address", () => {
    expect(href({ page: "home" })).toBe("#/levels");
    expect(parseRoute("#/levels")).toEqual({ page: "home" });
  });

  it("still finds the other pages", () => {
    expect(parseRoute("#/play/3")).toEqual({ page: "play", levelId: 3 });
    expect(parseRoute("#/free")).toEqual({ page: "free" });
    expect(parseRoute("#/teacher/edit/1001")).toEqual({ page: "maker", editId: 1001 });
  });
});

describe("LandingPage", () => {
  const html = renderToStaticMarkup(<LandingPage onDone={() => {}} />);

  it("is titled CodeSweep, one letter at a time", () => {
    expect(html).toMatch(/<h1[^>]*aria-label="CodeSweep"/);
    expect(html.match(/class="landing-letter/g)).toHaveLength(9);
  });

  it("has a Go block to press", () => {
    expect(html).toMatch(/<button[^>]*class="go-block"[^>]*aria-label="Go"/);
    expect(html).not.toMatch(/<button[^>]*disabled/);
  });

  it("offers a way straight to the levels", () => {
    expect(html).toMatch(/href="#\/levels"[^>]*>Skip to levels</);
  });
});

describe("sweep", () => {
  // A robot of radius 50 parked at x=100, a title from 200 to 800, a screen 1000 wide.
  const layout: SweepLayout = { startX: 100, exitX: 1100, cy: 300, radius: 50, titleLeft: 200, titleRight: 800 };
  const letter: SweepItem = { left: 400, width: 60, cy: 310 };
  const total = sweepDuration(layout);

  it("starts from rest and ends off the screen", () => {
    expect(robotX(0, layout)).toBe(100);
    expect(robotX(-50, layout)).toBe(100);
    expect(robotX(total, layout)).toBeCloseTo(1100);
    expect(robotX(total + 500, layout)).toBe(1100);
  });

  it("only ever drives forward", () => {
    let last = robotX(0, layout);
    for (let t = 16; t <= total; t += 16) {
      const x = robotX(t, layout);
      expect(x).toBeGreaterThanOrEqual(last);
      last = x;
    }
  });

  it("leaves a letter alone until the robot is near, then swallows it", () => {
    expect(pull(100, letter, 50)).toBe(0);
    expect(itemPose(100, layout, letter, 1)).toEqual({ dx: 0, dy: 0, scaleX: 1, scaleY: 1, rotate: 0, swallowed: false });
    expect(pull(600, letter, 50)).toBe(1);
    expect(itemPose(600, layout, letter, 1).swallowed).toBe(true);
  });

  it("pulls a letter towards the robot and squashes it on the way in", () => {
    const x = 340; // the bumper is 10px short of the letter
    const p = pull(x, letter, 50);
    expect(p).toBeGreaterThan(0);
    expect(p).toBeLessThan(1);
    const pose = itemPose(x, layout, letter, 1);
    expect(pose.dx).toBeLessThan(0); // towards the robot, which is on its left
    expect(pose.dy).toBeLessThan(0); // and up to the robot's centre line
    expect(pose.scaleY).toBeLessThan(1);
    expect(pose.swallowed).toBe(false);
    expect(gulp(x, layout, [letter])).toBeGreaterThan(0);
  });

  it("has swallowed everything on the title by the time it leaves", () => {
    const items: SweepItem[] = [0, 1, 2, 3, 4, 5, 6, 7, 8].map((i) => ({ left: 200 + i * 66, width: 60, cy: 300 }));
    const end = robotX(total, layout);
    for (const item of items) expect(pull(end, item, layout.radius)).toBe(1);
    expect(gulp(end, layout, items)).toBe(0);
  });
});

describe("sweep sound", () => {
  it("plays each letter a note higher than the last", () => {
    const notes = Array.from({ length: 8 }, (_, i) => chimePitch(i));
    for (let i = 1; i < notes.length; i++) expect(notes[i]).toBeGreaterThan(notes[i - 1]);
    expect(notes[0]).toBeCloseTo(523.25, 1); // C
    expect(notes[1]).toBeCloseTo(698.46, 1); // F, the home note
  });

  it("stops the run one small step below the note it ends on", () => {
    const lastOfRun = chimePitch(7);
    expect(endPitch()).toBeGreaterThan(lastOfRun);
    expect(endPitch() / lastOfRun).toBeCloseTo(Math.pow(2, 1 / 12)); // a semitone: ti to do
    expect(endPitch()).toBeCloseTo(chimePitch(1) * 2); // the home note, an octave up
  });

  it("rests before the last note", () => {
    expect(END_REST).toBeGreaterThan(0.2);
  });

  it("does without sound where there is no audio", () => {
    expect(startSweepSound(2000)).toBeNull();
  });
});
