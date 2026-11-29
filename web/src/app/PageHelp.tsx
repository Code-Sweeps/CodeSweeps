import { useEffect, useLayoutEffect, useState } from "react";
import { go } from "./routes";
import { PAGE_HELP_STEPS } from "./pageHelpSteps";
import TutorialPreview from "./TutorialPreview";
import "./PageHelp.css";

export { PAGE_HELP_STEPS } from "./pageHelpSteps";

type Spot = { top: number; left: number; width: number; height: number };

function measure(target: string): Spot | null {
  const el = document.querySelector(`[data-help="${target}"]`);
  if (!(el instanceof HTMLElement)) return null;
  const r = el.getBoundingClientRect();
  const pad = 6;
  return { top: r.top - pad, left: r.left - pad, width: r.width + pad * 2, height: r.height + pad * 2 };
}

function askPlayView(view: "code" | "teach") {
  window.dispatchEvent(new CustomEvent("roomba-help", { detail: { view } }));
}

/** Corner ? — Free play slideshow: blocks, arena preview, Run, Teach. */
export default function PageHelp() {
  const [open, setOpen] = useState(false);
  const [i, setI] = useState(0);
  const [spot, setSpot] = useState<Spot | null>(null);
  const step = PAGE_HELP_STEPS[i];

  useLayoutEffect(() => {
    if (!open || !step) return;
    go(step.route);
    askPlayView(step.view);
    let cancelled = false;
    const paint = () => {
      if (!cancelled) setSpot(step.target ? measure(step.target) : null);
    };
    // Wait for Free play + Code view to mount before measuring.
    const t1 = requestAnimationFrame(() => {
      paint();
      window.setTimeout(paint, 80);
      window.setTimeout(paint, 200);
    });
    return () => {
      cancelled = true;
      cancelAnimationFrame(t1);
    };
  }, [open, i, step]);

  useEffect(() => {
    if (!open || !step) return;
    const refresh = () => setSpot(measure(step.target));
    window.addEventListener("resize", refresh);
    window.addEventListener("hashchange", refresh);
    return () => {
      window.removeEventListener("resize", refresh);
      window.removeEventListener("hashchange", refresh);
    };
  }, [open, step]);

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
