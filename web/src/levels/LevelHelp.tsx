import { useState } from "react";
import { Lightbulb, Lock, LockOpen } from "lucide-react";
import type * as Blockly from "blockly";
import AnswerBlocks from "./AnswerBlocks";
import { ANSWER_AFTER_FAILS, answerFor, hintsFor } from "./help";
import type { Level } from "./types";

interface Props {
  level: Level;
  /** Failed tries at this level so far. */
  fails: number;
  /** Show the answer as Python in advanced mode, as blocks otherwise. */
  mode: "blocks" | "code";
  theme?: Blockly.Theme;
}

/**
 * Help after a failed try: each fail opens one more hint (kids press to read
 * it), and after ANSWER_AFTER_FAILS fails the locked answer button opens.
 */
export default function LevelHelp({ level, fails, mode, theme }: Props) {
  const hints = hintsFor(level);
  const answer = answerFor(level);
  const [read, setRead] = useState(0); // hints opened so far
  const [showAnswer, setShowAnswer] = useState(false);
  if (fails < 1) return null;

  const unlocked = Math.min(fails, hints.length);
  const left = ANSWER_AFTER_FAILS - fails;
  return (
    <section className="level-help" aria-label="Help">
      {hints.slice(0, read).map((h, i) => (
        <p className="hint" key={i}>
          <strong>Hint {i + 1}:</strong> {h}
        </p>
      ))}
      <div className="row">
        {read < unlocked ? (
          <button className="btn btn-small" onClick={() => setRead(read + 1)}>
            <Lightbulb aria-hidden /> {read === 0 ? "Show a hint" : "Show another hint"}
          </button>
        ) : (
          read < hints.length && <span className="help-note">
              <Lightbulb className="icon" aria-hidden /> Another hint after your next try
            </span>
        )}
        {answer && !showAnswer && (
          <button
            className="btn btn-small btn-answer"
            disabled={left > 0}
            onClick={() => setShowAnswer(true)}
            title={left > 0 ? `Try ${left} more ${left === 1 ? "time" : "times"} to unlock the answer` : undefined}
          >
            {left > 0 ? <Lock aria-hidden /> : <LockOpen aria-hidden />}
            {left > 0 ? `Answer unlocks in ${left} ${left === 1 ? "try" : "tries"}` : "Show the answer"}
          </button>
        )}
      </div>
      {showAnswer && (
        <div className="answer-card">
          <strong>The answer</strong>
          <span>Build these {mode === "code" ? "lines" : "blocks"} yourself, then press Run.</span>
          {mode === "code" ? <pre className="answer-code">{answer}</pre> : <AnswerBlocks python={answer} theme={theme} />}
        </div>
      )}
    </section>
  );
}
