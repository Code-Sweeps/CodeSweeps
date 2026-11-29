import { useMemo, useState } from "react";
import {
  ArrowDown,
  ArrowLeft,
  ArrowRight,
  ArrowUp,
  ArrowUpLeft,
  ArrowUpRight,
  Music,
  Repeat,
  Timer,
  Undo2,
  type LucideIcon,
} from "lucide-react";
import TrackView from "./TrackView";
import { DEFAULT_TOLERANCE_CM, RANGES, pathMm } from "./levels";
import { nextCustomId, saveCustomLevel } from "./customLevels";
import {
  addMove,
  blocksUsed,
  checkPath,
  describeMove,
  movesToPath,
  pathToMoves,
  left,
  right,
  solutionBlockCount,
  type Move,
} from "./pathBuilder";
import { DEFAULT_CONFIG } from "../runtime/runtime";
import type { Level, RangeId } from "./types";
import "./levels.css";

// The level maker: teachers build a path from the same moves kids use, pick
// which blocks are allowed, and save it as a class level.

const BLOCK_CHOICES: { type: string; label: string; icon: LucideIcon }[] = [
  { type: "move_forward", label: "Move forward", icon: ArrowUp },
  { type: "move_backward", label: "Move back", icon: ArrowDown },
  { type: "turn_left", label: "Turn left 90°", icon: ArrowLeft },
  { type: "turn_right", label: "Turn right 90°", icon: ArrowRight },
  { type: "turn", label: "All turns (45°, 90°, turn around)", icon: ArrowUpRight },
  { type: "repeat_times", label: "Repeat", icon: Repeat },
  { type: "wait_seconds", label: "Wait", icon: Timer },
  { type: "play_song", label: "Play song", icon: Music },
];

interface Props {
  /** The level being edited, or null for a new one. */
  editing: Level | null;
  existing: Level[];
  onSaved: (level: Level) => void;
  onCancel: () => void;
}

export default function LevelMaker({
  editing,
  existing,
  onSaved,
  onCancel,
}: Props) {
  const [title, setTitle] = useState(editing?.title ?? "");
  const [instructions, setInstructions] = useState(editing?.instructions ?? "");
  const [hint, setHint] = useState(editing?.hint ?? "");
  const [range, setRange] = useState<RangeId | "">(editing?.range ?? "");
  const [concept, setConcept] = useState(editing?.concept ?? "");
  const [tolerance, setTolerance] = useState(
    editing?.toleranceCm ?? DEFAULT_TOLERANCE_CM,
  );
  const [moves, setMoves] = useState<Move[]>(() =>
    editing ? pathToMoves(editing.path) : [],
  );
  const [extraBlocks, setExtraBlocks] = useState<Set<string>>(
    () => new Set(editing?.blocks ?? []),
  );
  const [bonus, setBonus] = useState<string>(
    editing?.bonusBlocks !== undefined ? String(editing.bonusBlocks) : "",
  );
  const [stepsToAdd, setStepsToAdd] = useState(3);
  const [saveError, setSaveError] = useState("");

  const path = useMemo(() => movesToPath(moves), [moves]);
  const check = checkPath(path);
  const required = new Set(blocksUsed(moves));
  const allowed = BLOCK_CHOICES.map((b) => b.type).filter(
    (t) => required.has(t) || extraBlocks.has(t),
  );
  const suggestedBonus = solutionBlockCount(moves);
  const canSave = check.ok && title.trim().length > 0;

  const push = (m: Move) => setMoves((ms) => addMove(ms, m));

  const toggleBlock = (type: string) =>
    setExtraBlocks((s) => {
      const n = new Set(s);
      if (n.has(type)) n.delete(type);
      else n.add(type);
      return n;
    });

  const save = () => {
    if (!canSave) return;
    const bonusNum = Number(bonus);
    const level: Level = {
      id: editing?.id ?? nextCustomId(existing),
      title: title.trim(),
      instructions: instructions.trim() || "Follow the path to the star.",
      blocks: allowed,
      path,
      toleranceCm: tolerance,
      bonusBlocks:
        bonus.trim() && Number.isFinite(bonusNum) && bonusNum > 0
          ? Math.round(bonusNum)
          : undefined,
      hint: hint.trim() || undefined,
      range: range || undefined,
      concept: concept.trim() || undefined,
      custom: true,
    };
    if (saveCustomLevel(level)) onSaved(level);
    else
      setSaveError(
        "This browser won't let us save. Check that site storage isn't blocked.",
      );
  };

  return (
    <main className="page maker">
      <header className="page-head">
        <div>
          <p className="eyebrow">Teacher corner</p>
          <h1>{editing ? `Edit “${editing.title}”` : "Make a level"}</h1>
          <p className="lede">
            Build the path with the same moves your students will use, then
            choose which blocks they get.
          </p>
        </div>
        <div className="row">
          <button className="btn btn-quiet" onClick={onCancel}>
            Cancel
          </button>
          <button
            className="btn btn-primary"
            onClick={save}
            disabled={!canSave}
          >
            {editing ? "Save changes" : "Save and try it"}
          </button>
        </div>
      </header>
      {saveError && <p className="message">{saveError}</p>}

      <div className="maker-grid">
        <section
          className="card step-card step-path"
          aria-label="Build the path"
        >
          <h2>
            <span className="step-num">1</span> Build the path
          </h2>
          <p className="muted">
            The robot starts at the green circle, facing up. 1 step = 10 cm, or
            about 14 cm corner to corner on a diagonal.
          </p>
          <div className="move-buttons">
            <div className="forward-group">
              <button
                className="btn btn-move"
                onClick={() => push({ kind: "forward", steps: stepsToAdd })}
              >
                <ArrowUp aria-hidden /> Forward {stepsToAdd}
              </button>
              <div className="stepper" aria-label="Steps to add">
                <button
                  className="btn btn-small"
                  onClick={() => setStepsToAdd((n) => Math.max(1, n - 1))}
                  aria-label="Fewer steps"
                >
                  −
                </button>
                <span>{stepsToAdd}</span>
                <button
                  className="btn btn-small"
                  onClick={() => setStepsToAdd((n) => Math.min(10, n + 1))}
                  aria-label="More steps"
                >
                  +
                </button>
              </div>
            </div>
            <div className="turn-group" role="group" aria-label="Turn">
              <button className="btn btn-move" onClick={() => push(left(90))}>
                <ArrowLeft aria-hidden /> Left 90°
              </button>
              <button className="btn btn-move btn-move-small" onClick={() => push(left(45))}>
                <ArrowUpLeft aria-hidden /> Left 45°
              </button>
              <button className="btn btn-move btn-move-small" onClick={() => push(right(45))}>
                <ArrowUpRight aria-hidden /> Right 45°
              </button>
              <button className="btn btn-move" onClick={() => push(right(90))}>
                <ArrowRight aria-hidden /> Right 90°
              </button>
            </div>
            <button
              className="btn btn-small"
              onClick={() => setMoves((m) => m.slice(0, -1))}
              disabled={moves.length === 0}
            >
              <Undo2 aria-hidden /> Undo
            </button>
            <button
              className="btn btn-small"
              onClick={() => setMoves([])}
              disabled={moves.length === 0}
            >
              Clear
            </button>
          </div>

          <ol className="move-list" aria-label="Moves">
            {moves.length === 0 && (
              <li className="muted">No moves yet. Start with Forward.</li>
            )}
            {moves.map((m, i) => (
              <li key={i} className={`move-chip move-${m.kind === "turn" ? (m.degrees > 0 ? "left" : "right") : m.kind}`}>
                {describeMove(m)}
              </li>
            ))}
          </ol>

          <TrackView
            path={path.length > 1 ? pathMm({ path } as Level) : null}
            toleranceMm={tolerance * 10}
            stepMm={DEFAULT_CONFIG.stepMm}
            pose={{ x: 0, y: 0, heading: 0 }}
            trail={[]}
            offTrack={false}
            showRobot={false}
          />
          {check.problems.length > 0 && moves.length > 0 && (
            <ul className="problems">
              {check.problems.map((p) => (
                <li key={p}>{p}</li>
              ))}
            </ul>
          )}
        </section>

        <div className="maker-settings">
          <section
            className="card step-card step-describe"
            aria-label="Describe it"
          >
            <h2>
              <span className="step-num">2</span> Describe it
            </h2>
            <label className="field">
              <span>Title</span>
              <input
                value={title}
                maxLength={60}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="e.g. Around the reading rug"
              />
            </label>
            <label className="field">
              <span>Instructions for students</span>
              <textarea
                value={instructions}
                maxLength={200}
                rows={2}
                onChange={(e) => setInstructions(e.target.value)}
                placeholder="e.g. Drive around the rug and stop at the star."
              />
            </label>
            <label className="field">
              <span>Hint (optional)</span>
              <input
                value={hint}
                maxLength={150}
                onChange={(e) => setHint(e.target.value)}
                placeholder="Shown when a student asks for help"
              />
            </label>
            <div className="field-row">
              <label className="field">
                <span>Level range</span>
                <select
                  value={range}
                  onChange={(e) => setRange(e.target.value as RangeId | "")}
                >
                  <option value="">None</option>
                  {RANGES.map((r) => (
                    <option key={r.id} value={r.id}>
                      {r.name}
                    </option>
                  ))}
                </select>
              </label>
              <label className="field">
                <span>What it teaches (optional)</span>
                <input
                  value={concept}
                  maxLength={40}
                  onChange={(e) => setConcept(e.target.value)}
                  placeholder="e.g. Loops"
                />
              </label>
            </div>
          </section>

          <section
            className="card step-card step-blocks"
            aria-label="Choose the blocks"
          >
            <h2>
              <span className="step-num">3</span> Choose the blocks
            </h2>
            <p className="muted">Blocks the path needs are always included.</p>
            <div className="block-choices">
              {BLOCK_CHOICES.map((b) => {
                const isRequired = required.has(b.type);
                return (
                  <label
                    key={b.type}
                    className={`block-choice ${isRequired ? "required" : ""}`}
                  >
                    <input
                      type="checkbox"
                      checked={isRequired || extraBlocks.has(b.type)}
                      disabled={isRequired}
                      onChange={() => toggleBlock(b.type)}
                    />
                    <b.icon className="icon" aria-hidden /> {b.label}
                  </label>
                );
              })}
            </div>
          </section>

          <section
            className="card step-card step-difficulty"
            aria-label="Difficulty"
          >
            <h2>
              <span className="step-num">4</span> Difficulty
            </h2>
            <label className="field">
              <span>
                How far off the path the robot may drift:{" "}
                <strong>{tolerance} cm</strong>
              </span>
              <input
                type="range"
                min={10}
                max={30}
                step={1}
                value={tolerance}
                onChange={(e) => setTolerance(Number(e.target.value))}
              />
              <span className="muted">
                Smaller is stricter. Raise it if the real robot drifts on your
                floor.
              </span>
            </label>
            <label className="field">
              <span>Bonus star for this many blocks or fewer (optional)</span>
              <div className="row">
                <input
                  type="number"
                  min={1}
                  max={50}
                  value={bonus}
                  onChange={(e) => setBonus(e.target.value)}
                  className="input-short"
                />
                {moves.length > 0 && (
                  <button
                    className="btn btn-small"
                    onClick={() => setBonus(String(suggestedBonus))}
                  >
                    Use {suggestedBonus} (no loops)
                  </button>
                )}
              </div>
              <span className="muted">
                Counts every block, including “when Run is pressed”. If you
                allow Repeat, a smaller number rewards using loops.
              </span>
            </label>
          </section>
        </div>
      </div>
    </main>
  );
}
