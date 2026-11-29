import { LEVELS, RANGES } from "../levels/levels";
import type { LevelProgress } from "../levels/progress";
import type { Level } from "../levels/types";
import { href } from "./routes";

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
          <p className="eyebrow">An old Roomba, a new job</p>
          <h1>Teach the robot where to go.</h1>
          <p className="lede">
            Snap blocks together, press Run, and watch the robot drive your path across the classroom floor.
          </p>
          <div className="hero-actions">
            <a className="btn btn-primary btn-big" href={href({ page: "play", levelId: firstUnfinished.id })}>
              {done === 0 ? "▶ Start level 1" : `▶ Keep going: level ${firstUnfinished.id}`}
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
        <HeroPicture />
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
              <span className="chip">{range.grades}</span>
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
      </span>
      <MiniPath level={level} />
      <span className="level-status" aria-label={status === "bonus" ? "Finished with bonus star" : status ? "Finished" : "Not started"}>
        {status === "bonus" ? "⭐" : status ? "✓" : ""}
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

function HeroPicture() {
  return (
    <svg className="hero-pic" viewBox="0 0 320 240" role="img" aria-label="A robot following a dotted path to a star">
      <rect x="0" y="0" width="320" height="240" rx="20" fill="#eef4ff" />
      <path d="M60 190 H150 V80 H250" fill="none" stroke="#93b4f5" strokeWidth="16" strokeLinecap="round" strokeLinejoin="round" />
      <path d="M60 190 H150 V80 H250" fill="none" stroke="#2563eb" strokeWidth="4" strokeDasharray="10 10" strokeLinecap="round" strokeLinejoin="round" />
      <text x="250" y="94" fontSize="40" textAnchor="middle">
        ⭐
      </text>
      <g transform="translate(150 140)">
        <circle r="34" fill="#334155" />
        <circle r="26" fill="#475569" />
        <circle r="7" fill="#22c55e" />
        <path d="M0 -34 V-20" stroke="#e2e8f0" strokeWidth="5" strokeLinecap="round" />
      </g>
    </svg>
  );
}
