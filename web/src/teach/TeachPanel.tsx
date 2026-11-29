import { useEffect, useState, useSyncExternalStore } from "react";
import { ArrowLeft, ArrowRight } from "../app/icons";
import { CameraView, latestFrame, webcam } from "../frames";
import {
  captureNothing,
  clearLabel,
  runOverlay,
  teachOverlay,
  useLabels,
  useVisionStatus,
  useVisionView,
  vision,
  type CaptureResult,
} from "../vision";
import { checkName, normalizeName } from "./validate";
import "./TeachPanel.css";

// Teach mode (Flow A). A student holds an object up to the screen's own
// camera, names it, and holds Capture while turning it slowly. Each picture is
// saved as numbers under that name; the name becomes a variable for their code.
//
// Two cameras take part. Teaching uses the laptop or smartboard webcam, because
// that is where the student stands. The empty-room step and "Test it" use the
// phone on the robot, because that is the camera the robot runs with.

/** Pictures to aim for. More are welcome. */
export const PICTURE_GOAL = 15;
/** Frames of the empty room to learn "nothing" from, and the gap between them. */
const ROOM_FRAMES = 5;
const ROOM_GAP_MS = 300;

interface Props {
  /** Back to coding, with the taught objects ready in the Seeing menu. */
  onBack?: () => void;
}

export default function TeachPanel({ onBack }: Props) {
  const { status, error } = useVisionStatus();
  const labels = useLabels();
  const [typed, setTyped] = useState("");
  const [testing, setTesting] = useState(false);
  const [capturing, setCapturing] = useState(false);
  const [lastCapture, setLastCapture] = useState<CaptureResult | null>(null);
  // Done once the empty room is learned, or the step is skipped.
  const [roomReady, setRoomReady] = useState(() => vision().nothingCount > 0);
  const webcamState = useSyncExternalStore(webcam.onState, webcam.state, webcam.state);
  const [roomNote, setRoomNote] = useState("");
  const [roomBusy, setRoomBusy] = useState(false);

  const teachView = useVisionView("teach", roomReady && !testing);
  const runView = useVisionView("run", testing);

  const check = checkName(typed);
  const name = check.ok ? check.name : "";
  const count = labels.find((l) => l.name === name)?.count ?? 0;

  // Load the models as soon as the page opens, not on the first capture.
  useEffect(() => {
    vision()
      .load()
      .catch(() => {}); // the status line shows what went wrong
  }, []);

  useEffect(() => vision().onCapture(setLastCapture), []);
  // Leaving the page with the button down must not keep capturing.
  useEffect(() => () => vision().stopCapture(), []);

  const learnRoom = async () => {
    setRoomBusy(true);
    setRoomNote("");
    try {
      const frames: ImageBitmap[] = [];
      for (let i = 0; i < ROOM_FRAMES; i++) {
        const frame = latestFrame();
        if (frame) frames.push(await createImageBitmap(frame));
        await new Promise((r) => setTimeout(r, ROOM_GAP_MS));
      }
      if (frames.length === 0) {
        setRoomNote("No robot camera yet. Open the capture page on the robot's phone, then try again.");
        return;
      }
      await captureNothing(frames);
      setRoomReady(true);
    } catch {
      setRoomNote("That didn't work. Try again.");
    } finally {
      setRoomBusy(false);
    }
  };

  const begin = () => {
    if (!check.ok || capturing) return;
    setLastCapture(null);
    setCapturing(true);
    vision().startCapture(check.name);
  };
  const end = () => {
    if (!capturing) return;
    setCapturing(false);
    vision().stopCapture();
  };

  const forget = (label: string) => {
    if (!window.confirm(`Forget “${label}”? The robot will stop seeing it.`)) return;
    void clearLabel(label);
  };

  const sees = runView?.prediction ?? null;
  const onRobot = !roomReady || testing;

  return (
    <div className="teach">
      <header className="page-head">
        <div>
          <h1>Train the robot to see an object</h1>
          <p className="lede">
            Hold something up to this screen&apos;s camera and give it a name. The name becomes a variable for your
            code, and the robot looks for it with its own camera.
          </p>
        </div>
        {onBack && (
          <button className="btn btn-primary" onClick={onBack}>
            <ArrowLeft aria-hidden /> Back to coding
          </button>
        )}
      </header>

      <div className="teach-grid">
        <section className="teach-camera" aria-label="Camera">
          {/* The robot's camera for the empty room and for testing; this screen's camera for teaching. */}
          <p className={`teach-source teach-source-${onRobot ? "robot" : "screen"}`}>
            {onRobot ? "The robot's camera" : "This screen's camera"}
          </p>
          {onRobot ? (
            <CameraView key="robot" source="robot" overlay={testing ? runOverlay(runView) : undefined} />
          ) : (
            <CameraView key="webcam" source="webcam" overlay={teachOverlay(teachView, name)} />
          )}
          <p className="teach-guide" aria-live="polite">
            {guide({
              status,
              error,
              roomReady,
              testing,
              sees,
              check,
              typed,
              teachView,
              capturing,
              lastCapture,
              count,
              cameraBlocked: webcamState === "blocked",
            })}
          </p>
        </section>

        <section className="teach-side">
          {!roomReady ? (
            <div className="card teach-card">
              <h2>First, show the robot the empty room</h2>
              <p>
                Point the robot&apos;s camera at the room with nobody and nothing new in front of it. Then tap Ready.
              </p>
              <button className="btn btn-primary btn-big" onClick={learnRoom} disabled={roomBusy || status === "error"}>
                {roomBusy ? "Looking…" : "Ready"}
              </button>
              {roomNote && <p className="teach-note">{roomNote}</p>}
              <button className="btn btn-small btn-quiet" onClick={() => setRoomReady(true)} disabled={roomBusy}>
                Skip for now
              </button>
            </div>
          ) : (
            <div className="card teach-card">
              <label className="teach-label" htmlFor="teach-name">
                What is this?
              </label>
              <input
                id="teach-name"
                className="teach-input"
                value={typed}
                onChange={(e) => setTyped(normalizeName(e.target.value))}
                placeholder="water_bottle"
                autoComplete="off"
                autoCapitalize="none"
                spellCheck={false}
                disabled={capturing || testing}
              />
              <button
                className={`btn btn-big teach-capture${capturing ? " is-down" : ""}`}
                disabled={!check.ok || testing || status !== "ready"}
                onPointerDown={(e) => {
                  e.currentTarget.setPointerCapture(e.pointerId);
                  begin();
                }}
                onPointerUp={end}
                onPointerCancel={end}
                onLostPointerCapture={end}
                onKeyDown={(e) => {
                  if ((e.key === " " || e.key === "Enter") && !e.repeat) begin();
                }}
                onKeyUp={(e) => {
                  if (e.key === " " || e.key === "Enter") end();
                }}
                onBlur={end}
                onContextMenu={(e) => e.preventDefault()}
              >
                {capturing ? "Capturing…" : "Hold to capture"}
              </button>
              {check.ok && (
                <div className="teach-progress">
                  <progress max={PICTURE_GOAL} value={Math.min(count, PICTURE_GOAL)} aria-label="Pictures taken" />
                  <span>
                    {count < PICTURE_GOAL ? `${count} of ${PICTURE_GOAL} pictures` : `${count} pictures. Nice!`}
                  </span>
                </div>
              )}
            </div>
          )}

          <div className="card teach-card">
            <h2>What the robot knows</h2>
            {labels.length === 0 ? (
              <p className="muted">Nothing yet. Train it on your first object!</p>
            ) : (
              <ul className="teach-list">
                {labels.map((l) => (
                  <li key={l.name}>
                    <button
                      className="teach-pill"
                      onClick={() => setTyped(l.name)}
                      disabled={capturing || testing}
                      title="Add more pictures"
                    >
                      {l.name}
                    </button>
                    <span className="teach-count">
                      {l.count} {l.count === 1 ? "picture" : "pictures"}
                    </span>
                    <button className="btn btn-small btn-danger" onClick={() => forget(l.name)} disabled={capturing}>
                      Forget
                    </button>
                  </li>
                ))}
              </ul>
            )}
            <button
              className="btn btn-small teach-test"
              aria-pressed={testing}
              onClick={() => setTesting((t) => !t)}
              disabled={labels.length === 0 || capturing}
            >
              {testing ? "Stop testing" : "Test it on the robot"}
            </button>
            {labels.length > 0 && onBack && (
              <button className="btn btn-small teach-code" onClick={onBack} disabled={capturing}>
                Code with it <ArrowRight aria-hidden className="after" />
              </button>
            )}
          </div>
        </section>
      </div>
    </div>
  );
}

type GuideState = {
  status: ReturnType<typeof useVisionStatus>["status"];
  error: string | null;
  roomReady: boolean;
  testing: boolean;
  sees: { variable: string | null; confidence: number } | null;
  check: ReturnType<typeof checkName>;
  typed: string;
  teachView: ReturnType<typeof useVisionView>;
  capturing: boolean;
  lastCapture: CaptureResult | null;
  count: number;
  cameraBlocked: boolean;
};

/** The one line under the camera that says what to do next. */
function guide(s: GuideState): string {
  if (s.status === "error") return s.error ?? "The robot's eyes didn't start.";
  if (s.status !== "ready") return "Getting the robot's eyes ready…";
  if (!s.roomReady) return "Point the robot's camera at the empty room.";
  if (s.testing) {
    if (!s.sees) return "Looking…";
    return s.sees.variable
      ? `Robot sees: ${s.sees.variable} (${Math.round(s.sees.confidence * 100)}%)`
      : "Robot sees: nothing";
  }
  if (s.cameraBlocked) return "This screen's camera is blocked. Allow the camera in the browser, then reload.";
  if (!s.check.ok) return s.typed ? s.check.message : "Type a name for your object.";
  if (!s.teachView || s.teachView.hands.length === 0) return "Hold your object up to this screen's camera.";
  if (!s.teachView.held) return "I can see your hand, but not what it's holding. Hold the object out in front.";
  if (!s.capturing) {
    return s.count >= PICTURE_GOAL
      ? `${s.check.name} is ready to use in your code. You can add more pictures.`
      : "Got it! Press and hold the button, and turn it slowly.";
  }
  if (s.lastCapture && !s.lastCapture.saved && s.lastCapture.reason === "duplicate") {
    return "Turn it a little, so I can see another side.";
  }
  return s.count >= PICTURE_GOAL ? "That's plenty. Let go when you're ready." : "Keep turning it slowly…";
}
