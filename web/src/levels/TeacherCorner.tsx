import { useState } from "react";
import { Play } from "lucide-react";
import { deleteCustomLevel, fromShareCode, nextCustomId, saveCustomLevel, toShareCode } from "./customLevels";
import { checkPath } from "./pathBuilder";
import { rangeOf } from "./levels";
import type { Level } from "./types";
import "./levels.css";

// Teacher corner: the class levels saved in this browser, with ways to play,
// edit, delete and share them.

interface Props {
  levels: Level[];
  onChange: () => void;
}

export default function TeacherCorner({ levels, onChange }: Props) {
  const [importText, setImportText] = useState("");
  const [note, setNote] = useState("");
  const [shownCode, setShownCode] = useState<{ id: number; code: string } | null>(null);

  const remove = (lvl: Level) => {
    if (!window.confirm(`Delete “${lvl.title}”? This can't be undone.`)) return;
    deleteCustomLevel(lvl.id);
    onChange();
  };

  const share = async (lvl: Level) => {
    const code = toShareCode(lvl);
    try {
      await navigator.clipboard.writeText(code);
      setNote(`Copied the share code for “${lvl.title}”. Paste it into Teacher corner on another computer.`);
      setShownCode(null);
    } catch {
      // Clipboard can be blocked; show the code to copy by hand instead.
      setShownCode({ id: lvl.id, code });
    }
  };

  const addFromCode = () => {
    const lvl = fromShareCode(importText, nextCustomId(levels));
    if (!lvl || !checkPath(lvl.path).ok) {
      setNote("That share code doesn't look right. Copy the whole code and try again.");
      return;
    }
    if (saveCustomLevel(lvl)) {
      setImportText("");
      setNote(`Added “${lvl.title}”.`);
      onChange();
    } else {
      setNote("This browser won't let us save. Check that site storage isn't blocked.");
    }
  };

  return (
    <main className="page">
      <header className="page-head">
        <div>
          <p className="eyebrow">For teachers</p>
          <h1>Teacher corner</h1>
          <p className="lede">Make levels for your class. They show up on the homepage under “Class levels”.</p>
        </div>
        <a className="btn btn-primary btn-big" href="#/teacher/new">
          + Make a level
        </a>
      </header>

      {note && (
        <p className="message" role="status">
          {note}
        </p>
      )}

      <section className="card tint-peach">
        <h2>Your class levels</h2>
        {levels.length === 0 ? (
          <p className="empty">
            No class levels yet. <a href="#/teacher/new">Make your first one</a>: it takes about a minute.
          </p>
        ) : (
          <ul className="teacher-list">
            {levels.map((lvl) => {
              const range = rangeOf(lvl.range);
              return (
                <li key={lvl.id} className="teacher-item">
                  <div className="teacher-item-text">
                    <strong>{lvl.title}</strong>
                    <span className="muted">
                      {range ? `${range.name} · ` : ""}
                      {lvl.path.length - 1} path {lvl.path.length - 1 === 1 ? "part" : "parts"} · {lvl.blocks.length} block types
                    </span>
                  </div>
                  <div className="row">
                    <a className="btn btn-small" href={`#/play/${lvl.id}`}>
                      <Play aria-hidden fill="currentColor" /> Play
                    </a>
                    <a className="btn btn-small" href={`#/teacher/edit/${lvl.id}`}>
                      Edit
                    </a>
                    <button className="btn btn-small" onClick={() => share(lvl)}>
                      Share code
                    </button>
                    <button className="btn btn-small btn-danger" onClick={() => remove(lvl)}>
                      Delete
                    </button>
                  </div>
                  {shownCode?.id === lvl.id && (
                    <textarea className="share-code" readOnly rows={3} value={shownCode.code} onFocus={(e) => e.target.select()} />
                  )}
                </li>
              );
            })}
          </ul>
        )}
      </section>

      <section className="card tint-sky">
        <h2>Add a level from another teacher</h2>
        <p className="muted">Paste a share code from Teacher corner on another computer.</p>
        <textarea
          className="share-code"
          rows={3}
          value={importText}
          onChange={(e) => setImportText(e.target.value)}
          placeholder='{"roombaLevel":1, ...}'
        />
        <button className="btn btn-primary" onClick={addFromCode} disabled={!importText.trim()}>
          Add level
        </button>
      </section>

      <section className="card tint-butter tips">
        <h2>Tips</h2>
        <ul>
          <li>Class levels are saved in this browser only. Use share codes to move them to the smartboard computer.</li>
          <li>Keep courses within about 1.5 m each way so they fit the floor.</li>
          <li>The real robot drifts a little. If good attempts keep failing, raise the drift allowance.</li>
          <li>Allowing Repeat and setting a low bonus number turns any path into a loops challenge.</li>
        </ul>
      </section>
    </main>
  );
}
