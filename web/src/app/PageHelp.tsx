import { useEffect, useLayoutEffect, useState } from "react";
import { go } from "./routes";
import {
  attachHelpHighlight,
  findHelpElement,
  placeHelpCard,
  type CardBox,
  type Spot,
  viewBox,
} from "./elementHighlight";
import { PAGE_HELP_STEPS, TUTORIAL_EVENT } from "./pageHelpSteps";
import TutorialPreview from "./TutorialPreview";
import "./PageHelp.css";

export { PAGE_HELP_STEPS } from "./pageHelpSteps";

function askPlayView(view: "code" | "teach") {
  window.dispatchEvent(new CustomEvent("roomba-help", { detail: { view } }));
}

/**
 * The Free play slideshow, with element-based (data-help) highlights. It lives
 * in the app shell so it survives moving to Free play; the ? button that opens
 * it sits in the play panel (PlayPage) and sends TUTORIAL_EVENT.
 */
export default function PageHelp() {
  const [open, setOpen] = useState(false);
  const [i, setI] = useState(0);
  const [spot, setSpot] = useState<Spot | null>(null);
  const [card, setCard] = useState<CardBox>(() => placeHelpCard(null, false));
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

  // Keep the tip card in the visible viewport and near the spot (zoom / resize / scroll).
  useEffect(() => {
    if (!open || !step) return;
    const place = () => setCard(placeHelpCard(spot, Boolean(step.demo)));
    place();
    window.addEventListener("resize", place);
    window.addEventListener("scroll", place, true);
    const vv = window.visualViewport;
    vv?.addEventListener("resize", place);
    vv?.addEventListener("scroll", place);
    return () => {
      window.removeEventListener("resize", place);
      window.removeEventListener("scroll", place, true);
      vv?.removeEventListener("resize", place);
      vv?.removeEventListener("scroll", place);
    };
  }, [open, step, spot]);

  const close = () => setOpen(false);

  // The ? button in the play panel opens the tutorial from the start, or closes it.
  useEffect(() => {
    const toggle = () => {
      setI(0);
      setOpen((was) => !was);
    };
    window.addEventListener(TUTORIAL_EVENT, toggle);
    return () => window.removeEventListener(TUTORIAL_EVENT, toggle);
  }, []);
  const next = () => {
    if (i >= PAGE_HELP_STEPS.length - 1) close();
    else setI((n) => n + 1);
  };
  const back = () => setI((n) => Math.max(0, n - 1));

  // Clip the dim layer to what the user can see under zoom.
  const seen = open ? viewBox() : null;

  return (
    <>
      {open && step && (
        <div className="page-help" role="dialog" aria-modal="true" aria-labelledby="page-help-title">
          {spot ? (
            <div
              className="page-help-spot"
              style={{ top: spot.top, left: spot.left, width: spot.width, height: spot.height }}
            />
          ) : (
            <div
              className="page-help-dim"
              style={
                seen
                  ? { top: seen.top, left: seen.left, width: seen.width, height: seen.height }
                  : undefined
              }
            />
          )}
          <div
            className={`page-help-card ${step.demo ? "page-help-card-demo" : ""}`}
            style={{
              top: card.top,
              left: card.left,
              width: card.width,
              maxHeight: card.maxHeight,
            }}
          >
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
