import { useEffect, useState } from "react";
import { BackToStart, Monitor, Music, Robot } from "../app/icons";
import CameraView from "../frames/CameraView";
import { STATUS_LABEL, type ConnectionStatus } from "../robot/esp32Robot";
import { getSession, loadUrl, normaliseUrl, saveUrl, setTarget, useTarget } from "../app/robotSession";
import type { Target } from "../run/runControlsLogic";
import "../run/ConnectionPill.css"; // the connection light
import "./SetupScreen.css";

// Teacher setup (#41), at the top of Teacher corner: which robot programs run
// on, the robot's address with a test beep, a camera test, and a session reset.
// Kids can't switch robots from the play page; only this panel can.

export default function SetupScreen() {
  const { real } = getSession();
  const target = useTarget();
  const [link, setLink] = useState<ConnectionStatus>(() => real.getStatus());
  const [url, setUrl] = useState<string>(() => real.getUrl() ?? loadUrl());
  const [note, setNote] = useState("");

  useEffect(() => real.onStatus(setLink), [real]);

  const choose = (t: Target) => {
    setTarget(t);
    setNote(t === "real" ? "Programs now run on the real robot." : "Programs now run in the simulator.");
  };

  const connect = () => {
    const u = normaliseUrl(url);
    setUrl(u);
    saveUrl(u);
    real.connect(u);
  };

  const reset = () => {
    if (!window.confirm("Reset the classroom session? Programs go back to the simulator and the robot is disconnected.")) {
      return;
    }
    setTarget("sim");
    real.disconnect();
    setNote("Session reset: back on the simulator. Each play page starts with the starter program.");
  };

  const linkOk = link === "connected";

  return (
    <section className="setup" aria-labelledby="setup-title">
      <h2 id="setup-title">Robot setup</h2>

      <div className="setup-grid">
        <div className="setup-card">
          <h3>Where programs run</h3>
          <div className="target-switch" role="radiogroup" aria-label="Where programs run">
            <button role="radio" aria-checked={target === "sim"} className={target === "sim" ? "on" : ""} onClick={() => choose("sim")}>
              <Monitor aria-hidden /> Simulator only
            </button>
            <button role="radio" aria-checked={target === "real"} className={target === "real" ? "on" : ""} onClick={() => choose("real")}>
              <Robot aria-hidden /> Real robot
            </button>
          </div>
          <p className="setup-hint">Kids see which one is on, but only you can change it. Every visit starts on the simulator.</p>
        </div>

        <form
          className="setup-card"
          onSubmit={(e) => {
            e.preventDefault();
            connect();
          }}
        >
          <h3>
            <label htmlFor="esp32-url">Robot address</label>
          </h3>
          <input
            id="esp32-url"
            className="setup-input"
            value={url}
            onChange={(e) => setUrl(e.target.value)}
            placeholder="roomba.local"
            spellCheck={false}
            autoComplete="off"
          />
          <div className="row">
            <button className="btn btn-small" type="submit">
              {link === "off" || link === "replaced" ? "Connect" : "Reconnect"}
            </button>
            {link !== "off" && link !== "replaced" && (
              <button className="btn btn-small" type="button" onClick={() => real.disconnect()}>
                Disconnect
              </button>
            )}
            <button className="btn btn-small" type="button" disabled={!linkOk} onClick={() => real.sound(0)}>
              <Music aria-hidden /> Beep the robot
            </button>
          </div>
          <p className={`link link-${link}`}>
            <span className="dot" aria-hidden /> {STATUS_LABEL[link]}
          </p>
          <p className="setup-hint">
            The app finds the robot by itself at <code>roomba.local</code>. If it doesn't, type the IP address the robot
            printed and press Connect.
          </p>
          <p className="setup-hint">
            Testing without the robot? In <code>shared/</code>, run <code>npm run fake-esp32</code>, then connect to{" "}
            <code>localhost:81</code>.
          </p>
        </form>

        <div className="setup-card">
          <h3>Camera test</h3>
          <CameraView />
          <p className="setup-hint">Open the capture page on the robot's phone; the picture shows here.</p>
        </div>

        <div className="setup-card">
          <h3>New lesson</h3>
          <button className="btn btn-small" type="button" onClick={reset}>
            <BackToStart aria-hidden /> Reset classroom session
          </button>
          <p className="setup-hint">Back to the simulator and disconnects the robot. Asks first.</p>
        </div>
      </div>

      {note && (
        <p className="setup-note" role="status">
          {note}
        </p>
      )}
    </section>
  );
}
