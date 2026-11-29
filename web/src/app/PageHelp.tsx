import { useEffect, useLayoutEffect, useState } from "react";
import { go } from "./routes";
import { attachHelpHighlight, findHelpElement, type Spot } from "./elementHighlight";
import { PAGE_HELP_STEPS } from "./pageHelpSteps";
import TutorialPreview from "./TutorialPreview";
import "./PageHelp.css";

export { PAGE_HELP_STEPS } from "./pageHelpSteps";

function askPlayView(view: "code" | "teach") {
  window.dispatchEvent(new CustomEvent("roomba-help", { detail: { view } }));
}

/** Corner ? — Free play slideshow with element-based (data-help) highlights. */
export default function PageHelp() {
  const [open, setOpen] = useState(false);
  const [i, setI] = useState(0);
  const [spot, setSpot] = useState<Spot | null>(null);
  const step = PAGE_HELP_STEPS[i];

  // Navigate, then bind the spotlight to the live data-help element.
  useLayoutEffect(() => {
    if (!open || !step) return;
    go(step.route);
    askPlayView(step.view);
  }, [open, i, step]);

  useEffect(() => {
    if (!open || !step) {
      setSpot(null);
      return;
    }
    if (!step.target) {
      setSpot(null);
      return;
    }

    let cleanup: (() => void) | undefined;
    let cancelled = false;

    const bind = () => {
      if (cancelled) return;
      cleanup?.();
      cleanup = undefined;
      const el = findHelpElement(step.target);
      if (!el) {
        setSpot(null);
        return;
      }
      cleanup = attachHelpHighlight(el, setSpot);
    };

    // Wait for Free play / Code view to mount the tagged element.
    const t0 = window.setTimeout(bind, 0);
    const t1 = window.setTimeout(bind, 80);
    const t2 = window.setTimeout(bind, 200);

    return () => {
      cancelled = true;
      window.clearTimeout(t0);
      window.clearTimeout(t1);
      window.clearTimeout(t2);
      cleanup?.();
    };
  }, [open, i, step]);

  const close = () => setOpen(false);
  const next = () => {
    if (i >= PAGE_HELP_STEPS.length - 1) close();
    else setI((n) => n + 1);
  };
  const back = () => setI((n) => Math.max(0, n - 1));

  return (
    <>
      <button
        type="button"
        className={`page-help-btn ${open ? "on" : ""}`}
        aria-label={open ? "Close help" : "Help — Free play tutorial"}
        aria-pressed={open}
        onClick={() => {
          if (open) close();
          else {
            setI(0);
            setOpen(true);
          }
        }}
      >
        ?
      </button>

      {open && step && (
        <div className="page-help" role="dialog" aria-modal="true" aria-labelledby="page-help-title">
          {spot ? (
            <div
              className="page-help-spot"
              style={{ top: spot.top, left: spot.left, width: spot.width, height: spot.height }}
            />
          ) : (
            <div className="page-help-dim" />
          )}
          <div className={`page-help-card ${step.demo ? "page-help-card-demo" : ""}`}>
            <p className="page-help-progress">
              {i + 1} / {PAGE_HELP_STEPS.length}
            </p>
            <h2 id="page-help-title">{step.title}</h2>
            <p>{step.body}</p>
            {step.demo === "blocks" && <TutorialPreview />}
            <div className="page-help-actions">
              <button type="button" className="btn btn-quiet btn-small" onClick={close}>
                Close
              </button>
              <div className="page-help-nav">
                <button type="button" className="btn btn-quiet btn-small" onClick={back} disabled={i === 0}>
                  Back
                </button>
                <button type="button" className="btn btn-primary btn-small" onClick={next}>
                  {i >= PAGE_HELP_STEPS.length - 1 ? "Done" : "Next"}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
