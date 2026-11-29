import { useEffect, useRef, useState } from "react";
import { href } from "./routes";
import { gulp, itemPose, robotX, sweepDuration, type SweepItem, type SweepLayout } from "./sweep";
import { startSweepSound, type SweepSound } from "./sweepSound";
import "./LandingPage.css";

// The first screen: a robot parked next to the name, and one Go block. Press
// Go and the robot drives over the letters and vacuums them up, then the
// levels page opens.
//
// The drive is drawn straight onto the elements every animation frame, not
// through React state, so it stays smooth on a smartboard.

const TITLE = "CodeSweep";
/** One sticker colour per letter. */
const LETTER_COLOURS = ["sky", "butter", "rose", "mint", "lilac", "peach", "sky", "butter", "mint"];

/** Paper scraps on the floor around the title. x and y are a share of the title's box, size is in em. */
const SCRAPS = [
  { x: 4, y: 98, size: 0.085, turn: 18, colour: "peach", round: false },
  { x: 19, y: 1, size: 0.07, turn: -24, colour: "mint", round: true },
  { x: 33, y: 95, size: 0.075, turn: 40, colour: "lilac", round: false },
  { x: 43, y: -4, size: 0.085, turn: 8, colour: "rose", round: false },
  { x: 60, y: 96, size: 0.07, turn: -30, colour: "butter", round: true },
  { x: 73, y: 0, size: 0.08, turn: 52, colour: "sky", round: false },
  { x: 97, y: 4, size: 0.07, turn: -12, colour: "peach", round: true },
];

/** The robot's body inside its drawing: centre and radius, in the SVG's own units. */
const BODY = { cx: 62, cy: 62, r: 54, viewW: 128, viewH: 134 };
/** A beat for the robot to wake up before it sets off, in ms. */
const WAKE_MS = 180;
/** The page fades out over the last part of the drive, in ms. */
const FADE_MS = 260;

interface Props {
  /** Called once the robot has driven off: open the levels page. */
  onDone: () => void;
}

export default function LandingPage({ onDone }: Props) {
  const [running, setRunning] = useState(false);
  const pageRef = useRef<HTMLElement>(null);
  const robotRef = useRef<HTMLSpanElement>(null);
  const titleRef = useRef<HTMLHeadingElement>(null);
  const frameRef = useRef(0);
  const soundRef = useRef<SweepSound | null>(null);

  // Stop drawing, and go quiet, if the page goes away mid-drive.
  useEffect(
    () => () => {
      cancelAnimationFrame(frameRef.current);
      soundRef.current?.stop();
    },
    [],
  );

  const start = () => {
    if (running) return;
    const page = pageRef.current;
    const robot = robotRef.current;
    const title = titleRef.current;
    const still = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
    if (!page || !robot || !title || still) {
      onDone(); // no drive for people who asked for less motion
      return;
    }
    setRunning(true);

    // Measure once, at rest, then drive from those numbers.
    const robotBox = robot.getBoundingClientRect();
    const titleBox = title.getBoundingClientRect();
    const radius = (robotBox.width * BODY.r) / BODY.viewW;
    const layout: SweepLayout = {
      startX: robotBox.left + (robotBox.width * BODY.cx) / BODY.viewW,
      exitX: page.getBoundingClientRect().right + robotBox.width,
      cy: robotBox.top + (robotBox.height * BODY.cy) / BODY.viewH,
      radius,
      titleLeft: titleBox.left,
      titleRight: titleBox.right,
    };
    const things = Array.from(title.querySelectorAll<HTMLElement>("[data-sweep]"));
    const items: SweepItem[] = things.map((el) => {
      const box = el.getBoundingClientRect();
      return { left: box.left, width: box.width, cy: box.top + box.height / 2 };
    });
    const total = WAKE_MS + sweepDuration(layout);
    const began = performance.now();
    // The motor spins up now; each letter strikes a note as it goes in, one higher than
    // the last. The final letter's note comes after a short rest and ends the tune.
    const sound = startSweepSound(total);
    soundRef.current = sound;
    const swallowed = things.map(() => false);
    let lettersIn = 0;

    const draw = (now: number) => {
      const elapsed = now - began;
      const x = robotX(elapsed - WAKE_MS, layout);
      const swell = 1 + 0.05 * gulp(x, layout, items);
      robot.style.transform = `translate3d(${x - layout.startX}px, 0, 0) scale(${swell})`;
      things.forEach((el, i) => {
        const pose = itemPose(x, layout, items[i], i % 2 ? 1 : -1);
        el.style.transform = `translate3d(${pose.dx}px, ${pose.dy}px, 0) rotate(${pose.rotate}deg) scale(${pose.scaleX}, ${pose.scaleY})`;
        el.style.visibility = pose.swallowed ? "hidden" : "";
        if (pose.swallowed && !swallowed[i]) {
          swallowed[i] = true;
          if (el.classList.contains("landing-letter")) {
            sound?.chime(lettersIn, lettersIn === TITLE.length - 1);
            lettersIn++;
          }
        }
      });
      page.style.opacity = String(Math.min(1, Math.max(0, (total - elapsed) / FADE_MS)));
      if (elapsed < total) {
        frameRef.current = requestAnimationFrame(draw);
      } else {
        onDone();
      }
    };
    frameRef.current = requestAnimationFrame(draw);
  };

  return (
    <main className={`landing ${running ? "is-running" : ""}`} ref={pageRef}>
      <div className="landing-lockup">
        <div className="landing-row">
          <span className="landing-robot" ref={robotRef} aria-hidden="true">
            <Robot />
          </span>
          <h1 className="landing-title" ref={titleRef} aria-label={TITLE}>
            {Array.from(TITLE, (ch, i) => (
              <span key={i} className={`landing-letter is-${LETTER_COLOURS[i]}`} data-ch={ch} data-sweep aria-hidden="true">
                {ch}
              </span>
            ))}
            {SCRAPS.map((scrap, i) => (
              <span
                key={`scrap-${i}`}
                className="landing-scrap-spot"
                data-sweep
                aria-hidden="true"
                style={{ left: `${scrap.x}%`, top: `${scrap.y}%`, width: `${scrap.size}em`, height: `${scrap.size * (scrap.round ? 1 : 0.7)}em` }}
              >
                <span
                  className={`landing-scrap is-${scrap.colour} ${scrap.round ? "is-round" : ""}`}
                  style={{ rotate: `${scrap.turn}deg` }}
                />
              </span>
            ))}
          </h1>
        </div>
        <button className="go-block" type="button" onClick={start} disabled={running} aria-label="Go">
          <GoBlock />
        </button>
      </div>
      <a className="landing-skip" href={href({ page: "home" })}>
        Skip to levels
      </a>
    </main>
  );
}

/** The robot from above, facing right. Drawn to match the little robot on the levels page. */
function Robot() {
  return (
    <svg viewBox={`0 0 ${BODY.viewW} ${BODY.viewH}`} focusable="false">
      <circle cx={BODY.cx} cy={BODY.cy + 7} r={BODY.r + 2} fill="#1f2240" />
      <circle cx={BODY.cx} cy={BODY.cy} r={BODY.r} fill="#8d93ad" stroke="#1f2240" strokeWidth="4" />
      <circle cx={BODY.cx} cy={BODY.cy} r="47.5" fill="none" stroke="#b6bbd0" strokeWidth="9" />
      {/* the bumper marks the front */}
      <path d="M 84.3 20.1 A 47.5 47.5 0 0 1 84.3 103.9" fill="none" stroke="#5b6183" strokeWidth="9" />
      <ellipse className="landing-eye" cx="56" cy="46" rx="6" ry="8.5" fill="#1f2240" />
      <ellipse className="landing-eye" cx="82" cy="46" rx="6" ry="8.5" fill="#1f2240" />
      <circle cx="58.4" cy="42.6" r="2.2" fill="#ffffff" />
      <circle cx="84.4" cy="42.6" r="2.2" fill="#ffffff" />
      <circle className="landing-light" cx="69" cy="76" r="8" stroke="#1f2240" strokeWidth="3" />
    </svg>
  );
}

/** A code block with a rounded hat and a tab underneath, like "when Run is pressed". */
function GoBlock() {
  const shape =
    "M 6 46 C 6 36 12 32 20 30 C 44 10 92 10 116 30 L 180 30 Q 194 30 194 44 L 194 80 Q 194 94 180 94 " +
    "L 78 94 C 73 94 71 96 69 99 C 67 103 63 104 59 104 L 45 104 C 41 104 37 103 35 99 C 33 96 31 94 26 94 " +
    "L 20 94 Q 6 94 6 80 Z";
  return (
    <svg viewBox="0 0 200 116" focusable="false" aria-hidden="true">
      <path className="go-block-drop" d={shape} transform="translate(0 8)" />
      <g className="go-block-face">
        <path className="go-block-shape" d={shape} />
        <path className="go-block-shine" d="M 30 37 C 50 22 86 22 106 37" />
        <path className="go-block-play" d="M 54 47 L 80 62 L 54 77 Z" />
        <text className="go-block-label" x="94" y="78">
          Go
        </text>
      </g>
    </svg>
  );
}
