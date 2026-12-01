import { useCallback, useEffect, useRef, useState, type FormEvent } from "react";
import { ArrowLeft, ArrowRight, BackToStart, Bell, BlockLimit, Blocks, BothViews, Camera, Code, Hint, Info, MapView, Question, Party, Repeat, Star, type AppIcon } from "./icons";
import * as Blockly from "blockly";
import BlocklyWorkspace from "../blocks/BlocklyWorkspace";
import CodeEditor from "../blocks/CodeEditor";
import { generatePython } from "../blocks/python";
import { compilePython, lineOfBlockId, pythonToBlocks } from "../blocks/pythonToBlocks";
import TrackView from "../levels/TrackView";
import LevelHelp from "../levels/LevelHelp";
import CameraView from "../frames/CameraView";
import { generateProgram, SONGS } from "../blocks/blocks";
import { TEACH_BUTTON, starterProgram } from "../blocks/toolbox";
import { emptyProgram, toolboxFor } from "../levels/toolbox";
import { DEFAULT_CONFIG, ProgramRunner, type RunStatus, type RuntimeEvents } from "../runtime/runtime";
import type { Pose } from "../robot/fakeRobot";
import type { ConnectionStatus } from "../robot/esp32Robot";
import { Odometry } from "../levels/odometry";
import { FREE_PLAY_AREA, FREE_PLAY_STAR, GOAL_RADIUS_MM, pathMm, placeStar, rangeOf, toleranceMm } from "../levels/levels";
import type { Pt } from "../levels/pathTracker";
import { LevelJudge, overBlockLimit, type StopState } from "../levels/judge";
import { CheckpointTracker, moveResult } from "../levels/checkpoints";
import { endRunOnStatus } from "../levels/runRecorder";
import { recordProgress, type LevelProgress } from "../levels/progress";
import type { Level } from "../levels/types";
import RunControls, { type Target } from "../run/RunControls";
import RobotSees from "../run/RobotSees";
import { linkBlocks } from "../teach/linkBlocks";
import { onPrediction, runOverlay, useLabels, useVisionView } from "../vision";
import { href } from "./routes";
import { getSession, logListeners, useTarget } from "./robotSession";
import {
  codingLocked,
  commandLabel,
  debugPrompt,
  formatPose,
  reasonReady,
  snapshotCommand,
  viewPose,
  viewTrail,
  wrongStepEntry,
  type AuditEntry,
  type StepFault,
} from "./auditView";
import ViewSwitch, { type View } from "./ViewSwitch";
import TeachSlot from "./TeachSlot";
import { kidsTheme } from "./blocklyTheme";
import Confetti from "./Confetti";
import InfoButton from "./InfoButton";
import { toggleTutorial } from "./pageHelpSteps";

// One level (or free play): blocks on the left, the track, camera and results
// on the right. Programs run on the simulator unless the teacher picked the
// real robot in Teacher corner (robotSession); kids can't switch it here.
//
// Where the robot is comes from odometry (the wheel encoders), drawn by
// TrackView, for levels and free play on both robots. Free play has no path,
// just a star to drive to, which kids can move (tap or drag on the map).

/** Where free play's star is; kept while the tab is open, so it's still there next visit. */
let freePlayStar: Pt = FREE_PLAY_STAR;
function rememberStar(p: Pt) {
  freePlayStar = p;
}

type Result =
  | { kind: "success"; bonus: boolean; blocks: number; bonusBlocks?: number }
  /** Free play: the run ended with the robot on the star. */
  | { kind: "star" }
  | { kind: "off" }
  | { kind: "missed"; past: boolean }
  | { kind: "silent"; song: number }
  | { kind: "wrong-song"; song: number; played: number }
  | { kind: "too-many"; blocks: number; max: number }
  | null;

const songName = (id: number) => SONGS.find(([, v]) => Number(v) === id)?.[0] ?? `song ${id}`;

const ORIGIN: Pose = { x: 0, y: 0, heading: 0 };
/** What the robot sees, for the Seeing blocks and the "Robot sees" readout. */
const VISION = { onPrediction };
const ASLEEP_MSG = "The robot is asleep. Ask your teacher to check it!";

// Bigger blocks and the kids' theme. Defined once so the workspace isn't rebuilt.
const WORKSPACE_OPTIONS: Blockly.BlocklyOptions = {
  theme: kidsTheme,
  zoom: { controls: true, wheel: true, startScale: 1.1, maxScale: 2, minScale: 0.6 },
  grid: { spacing: 36, length: 3, colour: "#dfe5f2", snap: true },
};

// Blockly measures block text when it draws, so wait for the rounded font first.
const fontsReady: Promise<unknown> =
  typeof document !== "undefined" && document.fonts
    ? Promise.race([
        document.fonts.load('600 15pt "Lexend Variable"'),
        new Promise((r) => setTimeout(r, 1500)),
      ])
    : Promise.resolve();

// The fake robot drives at real speed, so it can rewind as fast as the runtime
// allows. The real robot keeps the runtime's lower reverse-speed cap.
const RUNTIME_OPTIONS: Record<Target, { rewindMaxSpeed?: number }> = { sim: { rewindMaxSpeed: 500 }, real: {} };

// What the panel shows: the map, the camera, or both side by side. Map only
// by default, so it can use the whole width. The choice lasts for the visit
// (across levels); nothing is saved.
type PanelView = "map" | "both" | "camera";
let panelChoice: PanelView = "map";
const PANEL_VIEWS: [PanelView, string, AppIcon][] = [
  ["map", "Map", MapView],
  ["both", "Both", BothViews],
  ["camera", "Camera", Camera],
];

interface Props {
  /** null = free play */
  level: Level | null;
  nextLevel: Level | null;
  onProgress: (p: LevelProgress) => void;
}

export default function PlayPage({ level, nextLevel, onProgress }: Props) {
  const s = getSession();
  const { fake, real } = s;
  const target = useTarget(); // the teacher's choice
  const robot = s.tracked[target];
  const [link, setLink] = useState<ConnectionStatus>(() => real.getStatus());
  const workspaceRef = useRef<Blockly.WorkspaceSvg | null>(null);
  // Advanced mode: kids type Python instead of using blocks.
  const [mode, setMode] = useState<"blocks" | "code">("blocks");
  const modeRef = useRef(mode); // for the runner's highlight callback
  useEffect(() => {
    modeRef.current = mode;
  }, [mode]);
  const [pythonCode, setPythonCode] = useState("");
  // Code (build the program) or Teach (show the robot objects). Teach is for
  // free play only: levels don't use vision.
  const [view, setView] = useState<View>("code");
  const showTeach = !level && view === "teach";
  const [panelView, setPanelView] = useState<PanelView>(panelChoice);
  const choosePanelView = (v: PanelView) => {
    panelChoice = v;
    setPanelView(v);
  };
  const showMap = panelView !== "camera";
  const showCamera = panelView !== "map";
  // Objects taught in Teach mode. While some exist, the robot looks for them
  // through its camera in free play, and boxes them on the camera view.
  const labels = useLabels();
  const looking = !level && !showTeach && labels.length > 0;
  const seeing = useVisionView("run", looking);
  /** Stops the block menu following the taught objects, for the workspace that is going away. */
  const unlinkRef = useRef<(() => void) | null>(null);
  useEffect(() => () => unlinkRef.current?.(), []);
  const [activeLine, setActiveLine] = useState<number | null>(null);
  const blockCountRef = useRef(0); // blocks in the program that is running
  const allowed = level ? level.blocks : null;
  const [status, setStatus] = useState<RunStatus>("idle");
  const [message, setMessage] = useState("");
  const [log, setLog] = useState<AuditEntry[]>([]);
  const logRef = useRef<AuditEntry[]>([]);
  /** A websocket command the student is inspecting. The map then shows that spot, not the live robot. */
  const [audit, setAudit] = useState<AuditEntry | null>(null);
  const auditRef = useRef<AuditEntry | null>(null);
  const poseRef = useRef<Pose>(ORIGIN);
  const trailRef = useRef<Pt[]>([]);
  const auditSeq = useRef(1);
  const [replayOpen, setReplayOpen] = useState(false);
  const [code, setCode] = useState("");
  const [pose, setPose] = useState<Pose>(ORIGIN);
  const [trail, setTrail] = useState<Pt[]>([]);
  const [offTrack, setOffTrack] = useState(false);
  const [result, setResult] = useState<Result>(null);
  const [fails, setFails] = useState(0); // failed tries at this level, for hints and the answer
  /** The go command pinned after a failed try, until the student says why. */
  const [puzzle, setPuzzle] = useState<{ entryId: number; fault: StepFault } | null>(null);
  const [why, setWhy] = useState("");
  /** What they wrote. Kept on this page only, until the next try. */
  const [idea, setIdea] = useState<string | null>(null);
  /** Filled in once `lookAt` exists. The runner calls this from the first render. */
  const debugRef = useRef<(fault: StepFault) => void>(() => {});
  /** Show a failed try's result and count it. A step miss pins the block that sent it. */
  const failTry = (r: NonNullable<Result>) => {
    setResult(r);
    setFails((f) => f + 1);
    if (r.kind === "off") debugRef.current("off");
    else if (r.kind === "missed") debugRef.current(r.past ? "past" : "short");
    else if (r.kind === "silent" || r.kind === "wrong-song") debugRef.current(r.kind);
  };
  const [fontLoaded, setFontLoaded] = useState(false);
  const [wins, setWins] = useState(0); // replays the confetti on each win
  const [needsPlacing, setNeedsPlacing] = useState(false); // a rewind couldn't finish
  const [backingUp, setBackingUp] = useState(false); // both wheels in reverse

  useEffect(() => {
    let alive = true;
    fontsReady.then(() => alive && setFontLoaded(true));
    return () => {
      alive = false;
    };
  }, []);

  const [odometry] = useState(() => new Odometry());
  // The judge checks the path (its tracker), the bell spots and the star.
  const [judge] = useState(() => (level ? new LevelJudge(level) : null));
  const tracker = judge?.tracker ?? null;
  const [stops, setStops] = useState<StopState[]>(() => judge?.stops ?? []);
  const [blocksUsed, setBlocksUsed] = useState(0); // live count, for levels with a block limit
  const runningRef = useRef(false);
  const rewindingRef = useRef(false);

  // One runner per robot; the active one follows the toolbar switch.
  // Run records (#59): checkpoints are the corners of the level's path.
  const [checkpoints] = useState(() => new CheckpointTracker<Pose>(level ? pathMm(level) : [], level ? toleranceMm(level) : 0));
  const lastBlockRef = useRef<string | null>(null);
  const offTrackRef = useRef(false);

  const [runners] = useState(() => {
    const { recorder } = s;
    const events: RuntimeEvents = {
      onHighlight: (id) => {
        // A pinned command keeps its block lit when the run stops and clears the highlight.
        const show = id ?? auditRef.current?.blockId ?? null;
        if (modeRef.current === "code") setActiveLine(lineOfBlockId(show));
        else showBlock(workspaceRef.current, show, !id);
        if (id && id !== lastBlockRef.current) {
          const { kind, args } = blockInfo(workspaceRef.current, id);
          recorder.block(lastBlockRef.current, id, kind, args);
          lastBlockRef.current = id;
        }
      },
      onMove: (mv) => recorder.moveEnd(mv, moveResult(mv.wantMm, mv.gotMm, moveToleranceMm(mv.wantMm))),
      onStatus: (st, m) => {
        if (st === "error" && rewindingRef.current) setNeedsPlacing(true);
        setStatus(st);
        setMessage(m ?? "");
        runningRef.current = st === "running";
        rewindingRef.current = st === "rewinding";
        if (st === "finished") judgeFinish();
        endRunOnStatus(recorder, checkpoints, st, offTrackRef.current);
      },
    };
    return {
      sim: new ProgramRunner(s.tracked.sim, events, RUNTIME_OPTIONS.sim, VISION),
      real: new ProgramRunner(s.tracked.real, events, RUNTIME_OPTIONS.real, VISION),
    };
  });
  const runner = runners[target];

  // Free play's star: kids move it by tapping or dragging on the map.
  const [star, setStar] = useState<Pt>(freePlayStar);
  const starRef = useRef(star); // read when a run finishes
  const moveStar = useCallback((raw: Pt) => {
    const p = placeStar(raw);
    if (!p) return;
    setStar((old) => (old.x === p.x && old.y === p.y ? old : p));
    starRef.current = p;
    rememberStar(p);
    setResult(null); // an old "you reached the star" no longer applies
  }, []);

  function judgeFinish() {
    if (!level) {
      // Free play: a cheer if the robot stopped on the star, nothing if not.
      const p = odometry.pose;
      const st = starRef.current;
      if (Math.hypot(p.x - st.x, p.y - st.y) <= GOAL_RADIUS_MM) {
        setResult({ kind: "star" });
        setWins((w) => w + 1);
      }
      return;
    }
    if (!judge || judge.state === "off") return;
    const v = judge.finish(odometry.pose);
    if (v.kind === "goal") {
      const blocks = blockCountRef.current;
      const bonus = level.bonusBlocks !== undefined && blocks <= level.bonusBlocks;
      setResult({ kind: "success", bonus, blocks, bonusBlocks: level.bonusBlocks });
      setWins((w) => w + 1);
      onProgress(recordProgress(level.id, bonus));
    } else if (v.kind === "short" || v.kind === "past") {
      failTry({ kind: "missed", past: v.kind === "past" });
    } else if (v.kind === "silent") {
      failTry({ kind: "silent", song: v.song });
    } else if (v.kind === "wrong-song") {
      failTry({ kind: "wrong-song", song: v.song, played: v.played });
    }
  }


  // Command log for Code logic replay. Each line keeps the pose and the block
  // that sent it, so a wrong step can be pinned to that block.
  useEffect(() => {
    const add = (text: string) => {
      const entry = snapshotCommand(
        auditSeq.current++,
        text,
        poseRef.current,
        trailRef.current,
        lastBlockRef.current,
      );
      logRef.current = [...logRef.current.slice(-40), entry];
      setLog(logRef.current);
    };
    logListeners.add(add);
    return () => {
      logListeners.delete(add);
    };
  }, []);

  const lookAt = (entry: AuditEntry) => {
    auditRef.current = entry;
    setAudit(entry);
    if (modeRef.current === "code") setActiveLine(lineOfBlockId(entry.blockId));
    else showBlock(workspaceRef.current, entry.blockId, true);
  };
  const backInSync = () => {
    auditRef.current = null;
    setAudit(null);
    if (modeRef.current === "code") setActiveLine(null);
    else workspaceRef.current?.highlightBlock(null);
  };
  useEffect(() => {
    debugRef.current = (fault: StepFault) => {
      const entry = wrongStepEntry(logRef.current, lastBlockRef.current, fault);
      if (!entry) return;
      setWhy("");
      setIdea(null);
      setPuzzle({ entryId: entry.id, fault });
      setReplayOpen(true);
      lookAt(entry);
    };
  });
  const submitWhy = (event: FormEvent) => {
    event.preventDefault();
    const said = why.trim();
    if (!reasonReady(said)) return;
    setIdea(said);
    setWhy("");
    setPuzzle(null);
    backInSync();
  };

  const stopAll = useCallback(() => {
    runners.sim.stop();
    runners.real.stop();
  }, [runners]);

  // Stop the robots when leaving the page. (The real robot also sends its
  // own stop when the browser tab closes.)
  useEffect(() => stopAll, [stopAll]);

  // The real robot's connection light.
  useEffect(() => real.onStatus(setLink), [real]);

  // Talk to the run recorder only while a play page is open.
  useEffect(() => {
    s.recorder.connect();
    return () => s.recorder.close();
  }, [s]);

  // Open floor everywhere, levels and free play: no walls or boxes in the simulator.
  useEffect(() => {
    fake.setWorld(null);
  }, [fake]);

  // Follow the robot: update the pose, the trail, and check the path.
  useEffect(() => {
    return robot.onTelemetry((t) => {
      const p = odometry.update(t, robot.lastLeft, robot.lastRight);
      const snap = { x: p.x, y: p.y, heading: p.heading };
      poseRef.current = snap;
      setPose(snap);
      setBackingUp(robot.lastLeft < 0 && robot.lastRight < 0);
      if (rewindingRef.current) {
        // Rub out the line behind the robot as it backs along it.
        setTrail((tr) => {
          let n = tr.length;
          while (n > 0 && Math.hypot(tr[n - 1].x - snap.x, tr[n - 1].y - snap.y) < 25) n--;
          const next = n === tr.length ? tr : tr.slice(0, n);
          trailRef.current = next;
          return next;
        });
        return;
      }
      if (!runningRef.current) return;
      const hit = checkpoints.update(snap);
      if (hit) s.recorder.checkpoint(hit.index, hit.pose, hit.distanceMm);
      setTrail((tr) => {
        const last = tr[tr.length - 1];
        const next =
          !last || Math.hypot(last.x - snap.x, last.y - snap.y) > 10 ? [...tr, { x: snap.x, y: snap.y }] : tr;
        trailRef.current = next;
        return next;
      });
      if (tracker && tracker.state === "on" && tracker.update(snap).state === "off") {
        offTrackRef.current = true;
        setOffTrack(true);
        failTry({ kind: "off" });
        runner.stop();
      }
    });
  }, [s, robot, odometry, runner, tracker, checkpoints]);

  // Listen for songs: a song played while the robot sits on a bell rings it.
  useEffect(() => {
    if (!judge) return;
    return robot.onSound((id) => {
      if (!runningRef.current) return;
      judge.heard(id, odometry.pose);
      setStops(judge.stops);
    });
  }, [robot, odometry, judge]);

  /** Clear the last attempt. The robot is at the start. */
  const clearAttempt = useCallback(() => {
    odometry.reset();
    judge?.reset(); // resets its path tracker too
    setStops(judge?.stops ?? []);
    checkpoints.reset();
    offTrackRef.current = false;
    lastBlockRef.current = null;
    poseRef.current = ORIGIN;
    trailRef.current = [];
    auditRef.current = null;
    setAudit(null);
    setPuzzle(null);
    setWhy("");
    setIdea(null);
    if (modeRef.current === "code") setActiveLine(null);
    else workspaceRef.current?.highlightBlock(null);
    setPose(ORIGIN);
    setTrail([]);
    setOffTrack(false);
    setResult(null);
    setNeedsPlacing(false);
  }, [odometry, judge, checkpoints]);

  /** The robot was put on the start by hand (or a new level opened). */
  const placedOnStart = useCallback(() => {
    stopAll();
    runners.sim.clearHistory();
    runners.real.clearHistory();
    fake.reset(); // the pretend robot "gets carried"; the real one is moved by hand
    clearAttempt();
    logRef.current = [];
    setLog([]);
  }, [stopAll, runners, fake, clearAttempt]);

  /** Drive back along the path to the start, then maybe do something. */
  const goBack = useCallback(
    (then?: () => void) => {
      setResult(null);
      setOffTrack(false);
      setNeedsPlacing(false);
      runner.rewind(() => {
        if (runner === runners.sim) fake.reset(); // the pretend robot ends within a few mm; snap away the rounding
        clearAttempt();
        then?.();
      });
    },
    [runner, runners, fake, clearAttempt],
  );

  const onReady = useCallback(
    (ws: Blockly.WorkspaceSvg) => {
      workspaceRef.current = ws;
      // Dev only: lets you poke at the workspace from the browser console.
      if (import.meta.env.DEV) {
        Object.assign(window, {
          workspace: ws,
          loadProgram: (json: object) => Blockly.serialization.workspaces.load(json, ws),
        });
      }
      placedOnStart();
      ws.clear();
      Blockly.serialization.workspaces.load(level ? emptyProgram : starterProgram, ws);
      // The Seeing menu's button opens Teach mode.
      ws.registerButtonCallback(TEACH_BUTTON, () => setView("teach"));
      // The block menu, with a ready-made "when I see" for each taught object,
      // kept up to date as objects are taught or forgotten.
      unlinkRef.current?.();
      unlinkRef.current = linkBlocks(ws, { toolbox: (taught) => toolboxFor(level ? level.blocks : null, taught) });
      // Keep the block counter up to date while kids build.
      const count = () => setBlocksUsed(ws.getAllBlocks(false).length);
      count();
      let reverting = false;
      let pendingUndo = false;
      ws.addChangeListener((e) => {
        if (e.isUiEvent || reverting) return;
        // The map is on an old command. Put the blocks back and keep them there.
        if (auditRef.current) {
          if (!pendingUndo) {
            pendingUndo = true;
            setTimeout(() => {
              reverting = true;
              ws.undo(false);
              reverting = false;
              pendingUndo = false;
              count();
            }, 0);
          }
          return;
        }
        count();
      });
    },
    [level, placedOnStart],
  );

  const run = () => {
    const ws = workspaceRef.current;
    if (!ws) return;
    if (target === "real" && link !== "connected") {
      setStatus("error");
      setMessage(ASLEEP_MSG);
      return;
    }
    let program: string;
    if (mode === "code") {
      const compiled = compilePython(pythonCode, allowed);
      if (compiled.errors.length > 0) {
        setMessage(compiled.errors[0].message);
        return;
      }
      blockCountRef.current = compiled.blockCount;
      program = compiled.program;
    } else {
      program = generateProgram(ws);
      blockCountRef.current = ws.getAllBlocks(false).length;
    }
    setCode(program);
    // Levels with a block limit: check before the robot moves.
    const max = level ? overBlockLimit(level, blockCountRef.current) : null;
    if (level && max !== null) {
      failTry({ kind: "too-many", blocks: blockCountRef.current, max });
      return;
    }
    const start = () => {
      // This try's commands only. Rewind commands from the trip back are not part of it.
      logRef.current = [];
      setLog([]);
      lastBlockRef.current = null;
      s.recorder.start(level ? level.id : null, target, level ? pathMm(level) : []);
      runner.run(program);
    };
    // Every try starts from the start: if the robot isn't there, drive back first.
    if (runner.canRewind) {
      goBack(start);
    } else {
      clearAttempt();
      logRef.current = [];
      setLog([]);
      start();
    }
  };

  /**
   * Code <-> Teach. The block editor stays mounted (only hidden), so the kid's
   * program is kept; Blockly measures its area again when it comes back.
   */
  const changeView = (v: View) => {
    setView(v);
    const ws = workspaceRef.current;
    if (v === "code" && mode === "blocks" && ws) requestAnimationFrame(() => Blockly.svgResize(ws));
  };

  // The ? tutorial on Free play asks for Code view so blocks + arena are visible.
  useEffect(() => {
    const onHelp = (e: Event) => {
      const v = (e as CustomEvent<{ view?: View }>).detail?.view;
      if (v !== "code" && v !== "teach") return;
      setView(v);
      const ws = workspaceRef.current;
      if (v === "code" && modeRef.current === "blocks" && ws) {
        requestAnimationFrame(() => Blockly.svgResize(ws));
      }
    };
    window.addEventListener("roomba-help", onHelp);
    return () => window.removeEventListener("roomba-help", onHelp);
  }, []);

  /** Blocks -> Python, or Python -> blocks. */
  const toggleMode = () => {
    const ws = workspaceRef.current;
    if (!ws) return;
    runner.stop();
    if (mode === "blocks") {
      setPythonCode(generatePython(ws));
      setMode("code");
      return;
    }
    const { json, errors } = pythonToBlocks(pythonCode, allowed);
    if (errors.length > 0) {
      const ok = window.confirm(
        `${errors[0].message}\n\nYour code can't turn into blocks until that's fixed. Go back to the blocks you had before?`,
      );
      if (!ok) return;
    } else {
      ws.clear();
      Blockly.serialization.workspaces.load(json, ws);
    }
    setMode("blocks");
    // Blockly was hidden; let it measure its area again once it's visible.
    requestAnimationFrame(() => Blockly.svgResize(ws));
  };

  const linkOk = link === "connected";
  // Once the robot wakes up, the "robot is asleep" warning from an earlier Run no longer applies.
  const stale = linkOk && message === ASLEEP_MSG;
  const shownStatus: RunStatus = stale ? "idle" : status;
  const shownMessage = stale ? "" : message;

  const busy = status === "running" || status === "rewinding";
  const canGoBack = !busy && !needsPlacing && runner.canRewind;

  const range = rangeOf(level?.range);

  return (
    <div className="play">
      <div className="toolbar">
        <div className="toolbar-start">
          <a className="back" href={href({ page: "home" })}>
            <ArrowLeft aria-hidden /> All levels
          </a>
          <div className="toolbar-title">
            {level ? (
              <>
                <span className="toolbar-level">{level.custom ? "Class level" : `Level ${level.id}`}</span>
                <strong>{level.title}</strong>
                {range && <span className={`chip chip-${range.id}`}>{range.name}</span>}
              </>
            ) : (
              <strong>Free play</strong>
            )}
          </div>
        </div>
        {!level && (
          <div className="toolbar-modes">
            <ViewSwitch view={view} onChange={changeView} />
          </div>
        )}
        <div className="toolbar-run" data-help="play-run">
          <button className="btn btn-back" onClick={() => goBack()} disabled={!canGoBack}>
            <BackToStart aria-hidden /> Back to start
          </button>
          <RunControls
            target={target}
            status={shownStatus}
            link={link}
            blocked={needsPlacing || puzzle !== null}
            onRun={run}
            onStop={stopAll}
          />
        </div>
      </div>

      {showTeach && <TeachSlot onBack={() => changeView("code")} />}
      <main className="main" hidden={showTeach}>
        {/* The blocks or the code, with the switch between them in the top-right corner. */}
        <div className="editor-wrap" data-help="play-blocks">
          <div className="editor-slot" hidden={mode === "code"}>
            {fontLoaded ? <BlocklyWorkspace onReady={onReady} options={WORKSPACE_OPTIONS} /> : <div className="blockly-area" />}
          </div>
          {mode === "code" && (
            <CodeEditor
              value={pythonCode}
              onChange={setPythonCode}
              allowed={allowed}
              activeLine={activeLine}
              locked={codingLocked(audit)}
            />
          )}
          {audit && (
            <div className={`sync-lock${puzzle ? " is-why" : ""}`}>
              <div className={`sync-card${puzzle ? " sync-card-why" : ""}`}>
                {puzzle && audit.id === puzzle.entryId ? (
                  <WhyStep fault={puzzle.fault} command={audit.text} why={why} onWhy={setWhy} onSubmit={submitWhy} />
                ) : puzzle ? (
                  <>
                    <p>This is a different step.</p>
                    <button
                      type="button"
                      className="btn btn-small"
                      onClick={() => {
                        const pinned = log.find((entry) => entry.id === puzzle.entryId);
                        if (pinned) lookAt(pinned);
                      }}
                    >
                      Show the wrong step
                    </button>
                  </>
                ) : (
                  <>
                    <p>Out of sync</p>
                    <button type="button" className="btn btn-small" onClick={backInSync}>
                      Back in sync
                    </button>
                  </>
                )}
              </div>
            </div>
          )}
          <button
            className="btn btn-small editor-mode"
            aria-pressed={mode === "code"}
            onClick={toggleMode}
            disabled={!fontLoaded || codingLocked(audit)}
            title={mode === "blocks" ? "Write your program as Python code" : "Turn your code back into blocks"}
          >
            {mode === "blocks" ? (
              <>
                <Code aria-hidden /> Advanced mode
              </>
            ) : (
              <>
                <Blocks aria-hidden /> Back to blocks
              </>
            )}
          </button>
        </div>

        <aside className="panel">
          {/* A level's block limit stays in view: going over it fails the try. */}
          {level?.maxBlocks !== undefined && (
            <p className={`block-limit ${mode === "blocks" && blocksUsed > level.maxBlocks ? "is-over" : ""}`}>
              <BlockLimit className="icon" aria-hidden /> Use {level.maxBlocks} blocks or fewer
              {mode === "blocks" && <span className="block-count"> (you have {blocksUsed})</span>}
            </p>
          )}

          <div className={`panel-views panel-${panelView}`} data-help="play-arena">
            {/* What to do (info), the tour (?), hints after a failed try, and the bonus or free play's star. */}
            <div className="panel-bar" data-help="play-goal">
              <InfoButton
                icon={Info}
                label="What to do"
                title={level ? `${level.custom ? "Class level" : `Level ${level.id}`}: ${level.title}` : "Free play"}
              >
                <p className="info-goal">
                  {level
                    ? level.instructions
                    : labels.length > 0
                      ? "Build anything you like, then press Run!"
                      : "Build anything you like, then press Run! To use the Seeing blocks, train the robot to see an object first."}
                </p>
                <p className="reset-note">
                  The robot drives itself back to the start along its path. Keep the space behind it clear: it can't
                  see backwards.
                </p>
              </InfoButton>
              {/* The Free play tutorial (PageHelp); it takes kids to Free play. */}
              <button
                type="button"
                className="info-btn"
                aria-label="How to play: a short tour"
                title="How to play"
                onClick={toggleTutorial}
              >
                <Question aria-hidden />
              </button>
              {!level && (
                <InfoButton icon={Star} label="The star" tone="star" title="Drive to the star">
                  <p className="info-goal">Tap the map to move the star, then drive the robot to it.</p>
                </InfoButton>
              )}
              {/* Hints (then the answer) open up after a failed try. */}
              {level && fails > 0 && (
                <InfoButton icon={Hint} label="Hints" tone="hint" title="Need a hand?">
                  <LevelHelp level={level} fails={fails} mode={mode} theme={kidsTheme} />
                </InfoButton>
              )}
              {level?.bonusBlocks !== undefined && (
                <InfoButton icon={Star} label="Bonus star" tone="star" title="Bonus star">
                  <p className="info-goal">Finish the level with {level.bonusBlocks} blocks or fewer to earn a bonus star.</p>
                </InfoButton>
              )}
              <div className="view-switch panel-switch" role="radiogroup" aria-label="Show the map, the camera, or both">
                {PANEL_VIEWS.map(([v, label, ViewIcon]) => (
                  <button
                    key={v}
                    role="radio"
                    aria-checked={panelView === v}
                    className={panelView === v ? "on" : ""}
                    onClick={() => choosePanelView(v)}
                  >
                    <ViewIcon aria-hidden /> {label}
                  </button>
                ))}
              </div>
            </div>
            {showMap && (
              <TrackView
                path={level ? pathMm(level) : null}
                star={level ? null : star}
                area={level ? undefined : FREE_PLAY_AREA}
                onStarMove={level || busy || audit ? undefined : moveStar}
                toleranceMm={level ? toleranceMm(level) : 0}
                stepMm={DEFAULT_CONFIG.stepMm}
                pose={viewPose(pose, audit)}
                trail={viewTrail(trail, audit)}
                offTrack={offTrack}
                rewinding={status === "rewinding" && backingUp}
                stops={stops.map((st) => ({ at: st.at, label: songName(st.song), done: st.done }))}
              />
            )}
            {showCamera && <CameraView overlay={looking ? runOverlay(seeing) : undefined} />}
          </div>
          {/* Vision is for free play only. The models stay off until an object has been taught. */}
          {!level &&
            (labels.length > 0 ? (
              <div data-help="play-teach">
                <RobotSees source={looking ? VISION : null} />
              </div>
            ) : (
              <p className="vision-readout" data-help="play-teach">
                The robot hasn&apos;t learned any objects yet.{" "}
                <button className="btn btn-small" onClick={() => changeView("teach")}>
                  Train it
                </button>
              </p>
            ))}

          {result && (
            <div className="result-wrap">
              <ResultBanner result={result} holdFix={puzzle !== null} />
              {(result.kind === "success" || result.kind === "star") && <Confetti burst={wins} />}
            </div>
          )}
          {needsPlacing && (
            <div className="result result-fail">
              <strong>The robot stopped on the way back.</strong>
              <span>Carry it to the start, facing the same way, then press the button.</span>
              <button className="btn btn-small" onClick={placedOnStart}>
                It's on the start
              </button>
            </div>
          )}
          {idea && puzzle === null && (
            <p className="debug-idea">You said: {idea}. Change that block, then press Run.</p>
          )}
          {result && result.kind !== "success" && result.kind !== "star" && (
            <div className="row">
              <button className="btn btn-small" onClick={() => goBack()} disabled={busy || puzzle !== null}>
                <BackToStart aria-hidden /> Try again
              </button>
            </div>
          )}
          {(result?.kind === "success" || result?.kind === "star") && (
            <div className="row">
              <button className="btn btn-small" onClick={() => goBack()} disabled={busy}>
                <BackToStart aria-hidden /> Do it again
              </button>
            </div>
          )}
          {result?.kind === "success" &&
            (nextLevel ? (
              <a className="btn btn-run btn-next" href={href({ page: "play", levelId: nextLevel.id })}>
                Next level <ArrowRight aria-hidden className="after" />
              </a>
            ) : (
              <a className="btn btn-run btn-next" href={href({ page: "home" })}>
                Back to all levels
              </a>
            ))}
          {shownMessage && <p className="message">{shownMessage}</p>}

          <div className="debug">
            <button
              type="button"
              className={`btn replay-toggle${replayOpen ? " is-open" : ""}`}
              aria-expanded={replayOpen}
              onClick={() => setReplayOpen((open) => !open)}
            >
              <Repeat aria-hidden />
              Code logic replay
              <Chevron open={replayOpen} />
            </button>
            {replayOpen && (
              <div className="replay-panel">
                <p className="replay-note">Pick a command to light up the block that sent it.</p>
                <p className="pose">{audit ? formatPose(audit.pose) : `${formatPose(pose)} (wheel encoders)`}</p>
                {audit && !puzzle && (
                  <button className="btn btn-small sync-back" type="button" onClick={backInSync}>
                    Back in sync
                  </button>
                )}
                {puzzle && audit?.id !== puzzle.entryId && (
                  <button
                    className="btn btn-small sync-back"
                    type="button"
                    onClick={() => {
                      const pinned = log.find((entry) => entry.id === puzzle.entryId);
                      if (pinned) lookAt(pinned);
                    }}
                  >
                    Show the wrong step
                  </button>
                )}
                {target === "sim" && (
                  <button className="btn btn-small" onClick={() => fake.bump("both")}>
                    Pretend bump
                  </button>
                )}
                <ol className="log">
                  {log.map((entry) => {
                    const wrong = puzzle?.entryId === entry.id;
                    return (
                      <li key={entry.id}>
                        <button
                          type="button"
                          className={`btn ${commandTone(entry.text)}${audit?.id === entry.id ? " is-on" : ""}${wrong ? " is-wrong" : ""}`}
                          aria-pressed={audit?.id === entry.id}
                          aria-invalid={wrong || undefined}
                          disabled={busy}
                          onClick={() => lookAt(entry)}
                        >
                          {entry.text}
                          {wrong && <span className="wrong-tag">Wrong step</span>}
                        </button>
                      </li>
                    );
                  })}
                </ol>
                <pre className="code">{code || "(press Run)"}</pre>
              </div>
            )}
          </div>
        </aside>
      </main>
    </div>
  );
}

/**
 * How far a move may end from its target and still count as on target [suggested]:
 * 2 cm, or 10% of the move for long moves and turns.
 */
function moveToleranceMm(wantMm: number): number {
  return Math.max(20, wantMm * 0.1);
}

/** A block's type and its inputs' values, e.g. move_forward {STEPS: 3}, for run records. */
function blockInfo(ws: Blockly.WorkspaceSvg | null, id: string): { kind: string; args: Record<string, string | number> } {
  const block = ws?.getBlockById(id);
  if (!block) return { kind: "unknown", args: {} };
  const args: Record<string, string | number> = {};
  for (const input of block.inputList) {
    for (const field of input.fieldRow) {
      if (field.name) args[field.name] = toArg(field.getValue());
    }
    // Number inputs hold a shadow block (e.g. math_number) with the value.
    const child = input.connection?.targetBlock();
    if (child?.isShadow()) {
      const f = child.inputList.flatMap((i) => i.fieldRow).find((x) => x.name);
      if (f) args[input.name] = toArg(f.getValue());
    }
  }
  return { kind: block.type, args };
}
function toArg(v: unknown): string | number {
  return typeof v === "number" ? v : String(v);
}

/** Colour for one websocket command, using the site palette. */
/** Down mark on the replay button. It flips up while the list is open. */
function Chevron({ open }: { open: boolean }) {
  return (
    <svg className={`replay-chevron${open ? " is-open" : ""}`} viewBox="0 0 24 24" aria-hidden="true">
      <path d="M6 9l6 6 6-6" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

function commandTone(line: string): string {
  const drive = /^drive left=(-?\d+) right=(-?\d+)$/.exec(line.trim());
  if (drive) {
    const left = Number(drive[1]);
    const right = Number(drive[2]);
    if (left !== 0 && right !== 0 && Math.sign(left) !== Math.sign(right)) {
      return left > 0 ? "tone-right" : "tone-left";
    }
    return left + right < 0 ? "tone-back" : "tone-forward";
  }
  if (line.trim() === "stop") return "tone-stop";
  if (line.startsWith("sound")) return "tone-sound";
  if (line.startsWith("bump")) return "tone-bump";
  return "tone-other";
}

/** Light up one block. `center` scrolls it into view, for a pinned step. */
function showBlock(ws: Blockly.WorkspaceSvg | null, blockId: string | null, center: boolean): void {
  if (!ws) return;
  if (blockId && ws.getBlockById(blockId)) {
    ws.highlightBlock(blockId);
    if (center) ws.centerOnBlock(blockId);
    return;
  }
  ws.highlightBlock(null);
}

function WhyStep({
  fault,
  command,
  why,
  onWhy,
  onSubmit,
}: {
  fault: StepFault;
  command: string;
  why: string;
  onWhy: (text: string) => void;
  onSubmit: (event: FormEvent) => void;
}) {
  return (
    <form className="why-form" onSubmit={onSubmit}>
      <p>{debugPrompt(fault, commandLabel(command))}</p>
      <label htmlFor="why-step">
        Why was this step wrong?
        <textarea id="why-step" value={why} rows={3} onChange={(e) => onWhy(e.target.value)} />
      </label>
      <button className="btn btn-small" type="submit" disabled={!reasonReady(why)}>
        That's my idea
      </button>
    </form>
  );
}

function ResultBanner({ result, holdFix }: { result: NonNullable<Result>; holdFix: boolean }) {
  if (result.kind === "star") {
    return (
      <div className="result result-success">
        <strong>
          <Party className="icon" aria-hidden /> You reached the star!
        </strong>
        <span>Can you get there a different way?</span>
      </div>
    );
  }
  if (result.kind === "success") {
    return (
      <div className="result result-success">
        <strong>
          <Party className="icon" aria-hidden /> You did it!
        </strong>
        {result.bonus ? (
          <span>
            <Star className="icon" aria-hidden /> Bonus star: only {result.blocks} blocks!
          </span>
        ) : result.bonusBlocks !== undefined ? (
          <span>
            Can you do it with {result.bonusBlocks} blocks or fewer? You used {result.blocks}.
          </span>
        ) : null}
      </div>
    );
  }
  if (result.kind === "off") {
    return (
      <div className="result result-fail">
        <strong>Oops! The robot left the path.</strong>
        {!holdFix && <span>Look at where the robot's line turned red, then fix your code.</span>}
      </div>
    );
  }
  if (result.kind === "too-many") {
    return (
      <div className="result result-fail">
        <strong>Too many blocks!</strong>
        {!holdFix && (
          <span>
            This level lets you use {result.max} blocks, and you have {result.blocks}. Which moves happen again and again?
            Try a repeat block.
          </span>
        )}
      </div>
    );
  }
  if (result.kind === "silent") {
    return (
      <div className="result result-fail">
        <strong>
          <Bell className="icon" aria-hidden /> The bell didn't ring!
        </strong>
        {!holdFix && <span>Stop right on the bell, then play “{songName(result.song)}”.</span>}
      </div>
    );
  }
  if (result.kind === "wrong-song") {
    return (
      <div className="result result-fail">
        <strong>Wrong tune!</strong>
        {!holdFix && (
          <span>
            You played “{songName(result.played)}”, but this bell needs “{songName(result.song)}”.
          </span>
        )}
      </div>
    );
  }
  if (result.past) {
    return (
      <div className="result result-fail">
        <strong>Whoa! The robot drove past the star.</strong>
        {!holdFix && <span>The middle of the robot has to stop on the star. Try fewer steps.</span>}
      </div>
    );
  }
  return (
    <div className="result result-fail">
      <strong>So close! The robot stopped before the star.</strong>
      {!holdFix && <span>The middle of the robot has to stop on the star. Count the dots again.</span>}
    </div>
  );
}
