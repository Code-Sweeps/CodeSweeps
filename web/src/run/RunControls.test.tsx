import { describe, expect, it } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import RunControls, { type RunControlsProps } from "./RunControls";
import { chooseTarget, isStopKey, runState, type Target } from "./runControlsLogic";
import type { RunStatus } from "../runtime/runtime";
import type { ConnectionStatus } from "../robot/esp32Robot";

// No DOM library in this project, so the component is checked through its
// server-rendered markup, and the logic through the functions it uses.

const noop = () => {};
function render(p: Partial<RunControlsProps>) {
  return renderToStaticMarkup(
    <RunControls target="sim" status="idle" link="off" onRun={noop} onStop={noop} onTargetChange={noop} {...p} />,
  );
}
const buttonTag = (html: string, text: string) => {
  const m = html.match(new RegExp(`<button[^>]*>(?:(?!</button>).)*${text}`));
  if (!m) throw new Error(`no ${text} button`);
  return m[0];
};
const isDisabled = (html: string, text: string) => /<button[^>]*disabled/.test(buttonTag(html, text));

const targets: Target[] = ["sim", "real"];
const statuses: RunStatus[] = ["idle", "running", "rewinding", "finished", "stopped", "error"];
const links: ConnectionStatus[] = ["off", "connecting", "connected", "silent", "reconnecting"];

describe("runState", () => {
  it("lets kids run in the simulator whenever nothing is running, whatever the robot is doing", () => {
    for (const link of links) {
      expect(runState("sim", "idle", link).canRun).toBe(true);
      expect(runState("sim", "finished", link).canRun).toBe(true);
      expect(runState("sim", "running", link).canRun).toBe(false);
    }
  });

  it("can't run while the robot drives back to the start, or must be carried there", () => {
    expect(runState("sim", "rewinding", "off").canRun).toBe(false);
    expect(runState("sim", "idle", "off", true)).toEqual({ canRun: false, reason: "Put the robot back on the start first." });
  });

  it("only runs on the real robot when it is connected", () => {
    for (const link of links) expect(runState("real", "idle", link).canRun).toBe(link === "connected");
    expect(runState("real", "running", "connected").canRun).toBe(false);
    expect(runState("real", "idle", "off").reason).toMatch(/asleep/);
  });
});

describe("RunControls", () => {
  it("never disables STOP", () => {
    for (const target of targets)
      for (const status of statuses)
        for (const link of links) expect(isDisabled(render({ target, status, link }), "STOP")).toBe(false);
  });

  it("disables Run while running and while the real robot is not connected", () => {
    expect(isDisabled(render({ target: "sim", status: "idle" }), "Run")).toBe(false);
    expect(isDisabled(render({ target: "sim", status: "running" }), "Run")).toBe(true);
    expect(isDisabled(render({ target: "real", status: "idle", link: "off" }), "Run on robot")).toBe(true);
    expect(isDisabled(render({ target: "real", status: "idle", link: "connected" }), "Run on robot")).toBe(false);
  });

  it("starts on the simulator and shows the robot light only for the real robot", () => {
    const sim = render({ target: "sim" });
    expect(buttonTag(sim, "Simulator")).toMatch(/aria-checked="true"/);
    expect(sim).not.toMatch(/link-/);
    expect(render({ target: "real", link: "connected" })).toMatch(/link-connected[^]*Robot ready/);
  });
});

describe("isStopKey", () => {
  const input = { tagName: "INPUT" } as unknown as EventTarget;
  const div = { tagName: "DIV" } as unknown as EventTarget;
  it("stops on Escape, even while typing", () => {
    expect(isStopKey({ key: "Escape", target: div })).toBe(true);
    expect(isStopKey({ key: "Escape", target: input })).toBe(true);
  });
  it("stops on space unless typing in a box", () => {
    expect(isStopKey({ key: " ", target: div })).toBe(true);
    expect(isStopKey({ key: " ", target: null })).toBe(true);
    expect(isStopKey({ key: " ", target: input })).toBe(false);
  });
  it("ignores other keys", () => {
    expect(isStopKey({ key: "Enter", target: div })).toBe(false);
  });
});

describe("chooseTarget", () => {
  function choose(status: RunStatus, from: Target, to: Target) {
    const calls: string[] = [];
    chooseTarget(from, to, status, () => calls.push("stop"), (t) => calls.push(`target:${t}`));
    return calls;
  }
  it("stops a running program before switching robots", () => {
    expect(choose("running", "sim", "real")).toEqual(["stop", "target:real"]);
  });
  it("stops a rewind before switching robots", () => {
    expect(choose("rewinding", "real", "sim")).toEqual(["stop", "target:sim"]);
  });
  it("just switches when nothing is running", () => {
    expect(choose("idle", "real", "sim")).toEqual(["target:sim"]);
  });
  it("does nothing when the target is already chosen", () => {
    expect(choose("running", "sim", "sim")).toEqual([]);
  });
});
