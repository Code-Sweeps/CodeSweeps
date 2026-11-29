import { useEffect, useId, useRef, useState } from "react";
import type { AppIcon } from "./icons";

interface Props {
  /** The icon on the button: Info for what to do, Star for the bonus. */
  icon: AppIcon;
  /** What the button opens, for screen readers and the tooltip. */
  label: string;
  /** Colours the button (e.g. "star"); plain white by default. */
  tone?: string;
  /** The dialog's heading. */
  title: string;
  children: React.ReactNode;
}

/**
 * A small round button in the play panel that opens a dialog: the level's
 * instructions, or its bonus. They used to fill the panel all the time.
 * The native <dialog> gives Escape to close and keeps focus inside while open.
 */
export default function InfoButton({ icon: Icon, label, tone, title, children }: Props) {
  const ref = useRef<HTMLDialogElement>(null);
  const [open, setOpen] = useState(false);
  const titleId = useId();

  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (open && !d.open) d.showModal();
    if (!open && d.open) d.close();
  }, [open]);

  return (
    <>
      <button
        type="button"
        className={tone ? `info-btn info-btn-${tone}` : "info-btn"}
        aria-label={label}
        aria-haspopup="dialog"
        title={label}
        onClick={() => setOpen(true)}
      >
        <Icon aria-hidden />
      </button>
      <dialog
        ref={ref}
        className="info-dialog"
        aria-labelledby={titleId}
        onClose={() => setOpen(false)}
        // A tap on the dimmed backdrop (outside the card) closes it too.
        onClick={(e) => e.target === e.currentTarget && setOpen(false)}
      >
        <div className="info-dialog-body">
          <h2 id={titleId}>{title}</h2>
          {children}
          <button type="button" className="btn btn-primary btn-small" onClick={() => setOpen(false)} autoFocus>
            Got it
          </button>
        </div>
      </dialog>
    </>
  );
}
