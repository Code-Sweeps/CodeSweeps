import { LEVELS, RANGES } from "../levels/levels";
import { Bell, Blocks, Check, Play, Star } from "lucide-react";
import type { LevelProgress } from "../levels/progress";
import type { Level } from "../levels/types";
import { href } from "./routes";
import HeroPlayground from "./HeroPlayground";

interface Props {
  customLevels: Level[];
  progress: LevelProgress;
}

export default function HomePage({ customLevels, progress }: Props) {
  const firstUnfinished = LEVELS.find((l) => !progress[l.id]) ?? LEVELS[0];
  const done = LEVELS.filter((l) => progress[l.id]).length;

  return (
    <main className="page">
      <section className="hero">
        <div className="hero-text">
          <h1>Train the robot where to go.</h1>
          <p className="lede">
            Snap blocks together, press Run, and a real robot drives your path across the classroom floor. Try it here
            first: drive to the star.
          </p>
          <div className="hero-actions">
            <a className="btn btn-primary btn-big" href={href({ page: "play", levelId: firstUnfinished.id })}>
              <Play aria-hidden fill="currentColor" />
              {done === 0 ? "Start level 1" : `Keep going: level ${firstUnfinished.id}`}
            </a>
            <a className="btn btn-quiet btn-big" href={href({ page: "free" })}>
              Free play
            </a>
          </div>
          {done > 0 && (
            <p className="progress-note">
              {done} of {LEVELS.length} levels finished
            </p>
          )}
        </div>
        <HeroPlayground />
      </section>

      <section className="howto" aria-label="How it works">
        <div className="howto-step">
          <span className="howto-num">1</span>
          <div>
            <strong>Look at the path</strong>
            <p>Each level shows the path the robot has to drive. Count the dots: one dot is one step.</p>
          </div>
        </div>
        <div className="howto-step">
          <span className="howto-num">2</span>
          <div>
            <strong>Build your code</strong>
            <p>Drag blocks under “when Run is pressed” to tell the robot each move.</p>
          </div>
        </div>
        <div className="howto-step">
          <span className="howto-num">3</span>
          <div>
            <strong>Press Run</strong>
            <p>If the robot stays on the path and reaches the star, you did it!</p>
          </div>
        </div>
      </section>

      {RANGES.map((range) => {
        const levels = LEVELS.filter((l) => l.range === range.id);
        return (
          <section key={range.id} className={`range range-${range.id}`}>
            <header className="range-head">
              <div>
                <h2>{range.name}</h2>
                <p>{range.focus}</p>
              </div>
            </header>
            <div className="level-grid">
              {levels.map((l) => (
                <LevelCard key={l.id} level={l} status={progress[l.id]} />
              ))}
            </div>
          </section>
        );
      })}

      <section className="range range-class">
        <header className="range-head">
          <div>
            <h2>Class levels</h2>
            <p>Levels your teacher made for your class.</p>
          </div>
          <a className="btn btn-quiet" href={href({ page: "teacher" })}>
            Teacher corner
          </a>
        </header>
        {customLevels.length > 0 ? (
          <div className="level-grid">
            {customLevels.map((l, i) => (
              <LevelCard key={l.id} level={l} status={progress[l.id]} label={`C${i + 1}`} />
            ))}
          </div>
        ) : (
          <p className="empty">
            No class levels yet. Teachers can make one in the <a href={href({ page: "maker", editId: null })}>level maker</a>.
          </p>
        )}
      </section>
    </main>
  );
}

function LevelCard({ level, status, label }: { level: Level; status?: "done" | "bonus"; label?: string }) {
  return (
    <a className={`level-card ${status ? "is-done" : ""}`} href={href({ page: "play", levelId: level.id })}>
      <span className="level-num">{label ?? level.id}</span>
      <span className="level-card-body">
        <strong>{level.title}</strong>
        {level.concept && <span className="level-concept">{level.concept}</span>}
        {(level.soundStops?.length || level.maxBlocks !== undefined) && (
          <span className="level-badges">
            {level.soundStops?.length ? (
              <span title="Play a song on the bell">
                <Bell className="icon" aria-label="Bell" />
              </span>
            ) : null}
            {level.maxBlocks !== undefined && (
              <span title="Block limit">
                <Blocks className="icon" aria-label="Block limit" /> {level.maxBlocks}
              </span>
            )}
          </span>
        )}
      </span>
      <MiniPath level={level} />
      <span className="level-status" aria-label={status === "bonus" ? "Finished with bonus star" : status ? "Finished" : "Not started"}>
        {status === "bonus" ? (
          <Star className="icon star-icon" aria-label="Bonus star" />
        ) : status ? (
          <Check className="icon" aria-label="Done" />
        ) : null}
      </span>
    </a>
  );
}

/** A small drawing of the level's path for its card. */
function MiniPath({ level }: { level: Level }) {
  // Robot frame (forward, left) -> screen (x right, y down), forward = up.
  const pts = level.path.map(([f, l]) => [-l, -f] as const);
  const xs = pts.map((p) => p[0]);
  const ys = pts.map((p) => p[1]);
  const minX = Math.min(...xs) - 1;
  const minY = Math.min(...ys) - 1;
  const size = Math.max(Math.max(...xs) - minX + 1, Math.max(...ys) - minY + 1, 4);
  const end = pts[pts.length - 1];
  return (
    <svg className="mini-path" viewBox={`${minX} ${minY} ${size} ${size}`} aria-hidden="true">
      <polyline
        points={pts.map((p) => p.join(",")).join(" ")}
        fill="none"
        stroke="currentColor"
        strokeWidth={size / 14}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <circle cx={0} cy={0} r={size / 14} fill="#16a34a" />
      <circle cx={end[0]} cy={end[1]} r={size / 12} fill="#f59e0b" />
    </svg>
  );
}
