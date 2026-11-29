// Code / Teach toggle for the play page's top bar (WS9-1). Code is the block
// editor; Teach is where kids show the robot objects (the Teach panel, #12).

import { Brain, Puzzle, type LucideIcon } from "lucide-react";

export type View = "code" | "teach";

interface Props {
  view: View;
  onChange(view: View): void;
}

export default function ViewSwitch({ view, onChange }: Props) {
  const option = (v: View, label: string, Icon: LucideIcon) => (
    <button role="radio" aria-checked={view === v} className={view === v ? "on" : ""} onClick={() => onChange(v)}>
      <Icon aria-hidden /> {label}
    </button>
  );
  return (
    <div className="view-switch" role="radiogroup" aria-label="Code or train the robot">
      {option("code", "Code", Puzzle)}
      {option("teach", "Train", Brain)}
    </div>
  );
}
