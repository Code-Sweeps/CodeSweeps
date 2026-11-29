import { useEffect, useMemo, useRef } from "react";
import CodeMirror, { type ReactCodeMirrorRef } from "@uiw/react-codemirror";
import { python, pythonLanguage } from "@codemirror/lang-python";
import { completeFromList } from "@codemirror/autocomplete";
import { linter, lintGutter } from "@codemirror/lint";
import { Decoration, EditorView, type DecorationSet } from "@codemirror/view";
import { StateEffect, StateField } from "@codemirror/state";
import { examplesFor, pythonToBlocks } from "./pythonToBlocks";
import "./CodeEditor.css";

// Advanced mode: kids type Python instead of snapping blocks. CodeMirror does
// the editing (line numbers, indenting, colours, completion); its linter shows
// our mistakes in kid words; the running line lights up like a block does.

interface Props {
  value: string;
  onChange: (code: string) => void;
  /** Blocks a level allows, or null for all of them. */
  allowed: string[] | null;
  /** 1-based line that is running now, or null. */
  activeLine: number | null;
  /** The map is showing an old command, so the program cannot change yet. */
  locked?: boolean;
}

// The running line: one line decoration, moved by an effect.
const setRunningLine = StateEffect.define<number | null>();
const runningLineMark = Decoration.line({ class: "cm-running-line" });
const runningLine = StateField.define<DecorationSet>({
  create: () => Decoration.none,
  update(deco, tr) {
    for (const e of tr.effects) {
      if (!e.is(setRunningLine)) continue;
      const n = e.value;
      if (n === null || n < 1 || n > tr.state.doc.lines) return Decoration.none;
      return Decoration.set([runningLineMark.range(tr.state.doc.line(n).from)]);
    }
    return deco.map(tr.changes);
  },
  provide: (f) => EditorView.decorations.from(f),
});

export default function CodeEditor({ value, onChange, allowed, activeLine, locked = false }: Props) {
  const ref = useRef<ReactCodeMirrorRef>(null);

  const extensions = useMemo(() => {
    const examples = examplesFor(allowed);
    return [
      python(),
      pythonLanguage.data.of({
        autocomplete: completeFromList(
          examples.map((ex) => ({ label: ex.replace(/\(.*$|:$/, ""), apply: ex, type: "function", detail: ex })),
        ),
      }),
      lintGutter(),
      linter(
        (view) =>
          pythonToBlocks(view.state.doc.toString(), allowed).errors.map((e) => ({
            from: Math.min(e.from, view.state.doc.length),
            to: Math.min(e.to, view.state.doc.length),
            severity: "error" as const,
            message: e.message,
          })),
        { delay: 400 },
      ),
      runningLine,
      EditorView.lineWrapping,
    ];
  }, [allowed]);

  useEffect(() => {
    const view = ref.current?.view;
    if (!view) return;
    view.dispatch({ effects: setRunningLine.of(activeLine) });
    if (activeLine !== null && activeLine <= view.state.doc.lines) {
      view.dispatch({ effects: EditorView.scrollIntoView(view.state.doc.line(activeLine).from, { y: "nearest" }) });
    }
  }, [activeLine]);

  return (
    <div className="code-area">
      <CodeMirror
        ref={ref}
        className="code-editor"
        value={value}
        onChange={locked ? () => {} : onChange}
        editable={!locked}
        readOnly={locked}
        extensions={extensions}
        height="100%"
        basicSetup={{ foldGutter: false, highlightActiveLine: true }}
        aria-label="Your program in Python"
      />
      <p className="code-help">
        <strong>You can use:</strong>{" "}
        {examplesFor(allowed).map((ex) => (
          <code key={ex}>{ex}</code>
        ))}
      </p>
    </div>
  );
}
