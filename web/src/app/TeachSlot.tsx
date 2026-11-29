import TeachPanel from "../teach/TeachPanel";

// Teach mode's full-width space (WS9-1): the Teach panel (#12, in ../teach/)
// mounts here. The block editor stays mounted behind it, so the kid's program
// is still there when they go back to Code.

interface Props {
  /** Back to Code mode. */
  onBack?: () => void;
}

export default function TeachSlot({ onBack }: Props) {
  return (
    <section className="teach-slot" aria-label="Teach the robot">
      <TeachPanel onBack={onBack} />
    </section>
  );
}
