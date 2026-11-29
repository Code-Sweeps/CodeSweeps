import { describe, expect, it } from "vitest";
import { CAPTURE_EVERY_MS, TAP_GRACE_MS, VisionClient, type Port, type VisionStatus } from "./client";
import type { Frame, VisionModels } from "./models";
import { createHandler, type Response } from "./protocol";
import { APPLE, APPLE_TURNED, LEFT, fakeModels, frame, holdingApple, onTheFloor } from "./testUtils";

// The page-side client wired straight to the worker's request handler, with
// fake models behind it. No Worker, no camera, no timers: the test owns the
// clock, the newest frame, and when each worker reply is delivered.

function setup(opts: { loadModels?: () => Promise<VisionModels> } = {}) {
  const fake = fakeModels();
  const closed: Frame[] = [];
  const handler = createHandler(opts.loadModels ?? (async () => fake.models), (f) => closed.push(f));
  const replies: Response[] = [];
  let holdReplies = false;
  const port: Port = {
    onMessage: null,
    post: (req) => {
      void handler(req).then((res) => {
        if (holdReplies) replies.push(res);
        else port.onMessage?.(res);
      });
    },
  };
  let connects = 0;
  // `frame` is what both cameras show, unless a test gives one its own view.
  const world = {
    frame: null as Frame | null,
    webcam: undefined as Frame | null | undefined,
    robot: undefined as Frame | null | undefined,
    now: 0,
    timerRunning: false,
  };
  const client = new VisionClient({
    connect: () => {
      connects++;
      return port;
    },
    latestFrame: (camera) => {
      const own = world[camera];
      return own === undefined ? world.frame : own;
    },
    copyFrame: async (f) => f,
    now: () => world.now,
    timer: () => {
      world.timerRunning = true;
      return () => {
        world.timerRunning = false;
      };
    },
  });
  return {
    client,
    world,
    calls: fake.calls,
    closed,
    connects: () => connects,
    /** Make the worker slow: keep its replies back until `release()`. */
    hold: () => {
      holdReplies = true;
    },
    release: async () => {
      holdReplies = false;
      for (const r of replies.splice(0)) port.onMessage?.(r);
      await settle();
    },
  };
}

/** Let queued promises run. */
const settle = () => new Promise((r) => setTimeout(r, 0));

async function teachApple(t: ReturnType<typeof setup>) {
  await t.client.addExample("apple", holdingApple());
  await t.client.addExample("apple", holdingApple(APPLE_TURNED));
}

describe("VisionClient frame loop", () => {
  it("runs no model while nobody is listening", async () => {
    const t = setup();
    t.world.frame = onTheFloor({ box: LEFT, vector: APPLE });
    await t.client.tick();
    expect(t.connects()).toBe(0);
    expect(t.calls.objects).toBe(0);
    expect(t.world.timerRunning).toBe(false);
  });

  it("runs its timer only while someone listens", () => {
    const t = setup();
    const off = t.client.onPrediction(() => {});
    expect(t.world.timerRunning).toBe(true);
    off();
    expect(t.world.timerRunning).toBe(false);
  });

  it("gives listeners the planning doc's vision result for the newest frame", async () => {
    const t = setup();
    await teachApple(t);
    const seen: unknown[] = [];
    t.client.onPrediction((p) => seen.push(p));
    t.world.frame = onTheFloor({ box: LEFT, vector: APPLE });
    await t.client.tick();
    await settle();
    expect(seen).toEqual([{ variable: "apple", confidence: 1 }]);
  });

  it("skips frames that arrive during inference and classifies only the newest next", async () => {
    const t = setup();
    await teachApple(t);
    const frames = Array.from({ length: 11 }, () => onTheFloor({ box: LEFT, vector: APPLE }));
    t.client.onPrediction(() => {});
    t.hold();
    t.world.frame = frames[0]!;
    const first = t.client.tick();
    await settle();
    // Ten more frames arrive while the worker is busy with the first.
    for (const f of frames.slice(1)) {
      t.world.frame = f;
      await t.client.tick();
    }
    await t.release();
    await first;
    await t.client.tick();
    await settle();
    expect(t.closed.slice(-2)).toEqual([frames[0], frames[10]]);
  });

  it("does not analyse the same frame twice", async () => {
    const t = setup();
    await teachApple(t);
    t.client.onPrediction(() => {});
    t.world.frame = onTheFloor({ box: LEFT, vector: APPLE });
    await t.client.tick();
    await settle();
    const before = t.calls.objects;
    await t.client.tick();
    await settle();
    expect(t.calls.objects).toBe(before);
  });

  it("closes each frame once the models have read it", async () => {
    const t = setup();
    const f = holdingApple();
    await t.client.addExample("apple", f);
    expect(t.closed).toEqual([f]);
  });

  it("shows the Teach panel the hand and the held object", async () => {
    const t = setup();
    const views: Array<{ hands: unknown[]; held: unknown }> = [];
    t.client.onView("teach", (v) => views.push(v));
    t.world.frame = holdingApple();
    await t.client.tick();
    await settle();
    expect(views).toHaveLength(1);
    expect(views[0]!.hands).toHaveLength(1);
    expect(views[0]!.held).toMatchObject({ source: "detector" });
    expect(t.calls.embeds).toEqual([]);
  });

  it("shows a run view the taught variables in sight", async () => {
    const t = setup();
    await teachApple(t);
    const views: Array<{ sightings: unknown[] }> = [];
    t.client.onView("run", (v) => views.push(v));
    t.world.frame = onTheFloor({ box: LEFT, vector: APPLE });
    await t.client.tick();
    await settle();
    expect(views[0]!.sightings).toEqual([{ variable: "apple", confidence: 1, box: LEFT }]);
  });
});

describe("VisionClient with two cameras", () => {
  it("teaches from the screen's camera, not the robot's", async () => {
    const t = setup();
    t.world.webcam = holdingApple();
    t.world.robot = onTheFloor({ box: LEFT, vector: APPLE });
    t.client.startCapture("apple");
    await t.client.tick();
    await settle();
    expect(t.client.listLabels()).toEqual([{ name: "apple", count: 1 }]);
    expect(t.closed).toEqual([t.world.webcam]);
  });

  it("recognises from the robot's camera, not the screen's", async () => {
    const t = setup();
    await teachApple(t);
    const seen: unknown[] = [];
    t.client.onPrediction((p) => seen.push(p.variable));
    // The student is still holding the apple up to the screen; the robot faces an empty floor.
    t.world.webcam = holdingApple();
    t.world.robot = frame({});
    await t.client.tick();
    await settle();
    t.world.robot = onTheFloor({ box: LEFT, vector: APPLE });
    await t.client.tick();
    await settle();
    expect(seen).toEqual([null, "apple"]);
  });

  it("keeps a teach view and a run view going at once, each on its own camera", async () => {
    const t = setup();
    await teachApple(t);
    const held: unknown[] = [];
    const sighted: unknown[] = [];
    t.client.onView("teach", (v) => held.push(v.held?.source ?? null));
    t.client.onView("run", (v) => sighted.push(v.sightings.map((s) => s.variable)));
    t.world.webcam = holdingApple();
    t.world.robot = onTheFloor({ box: LEFT, vector: APPLE });
    await t.client.tick();
    await settle();
    expect(held).toEqual(["detector"]);
    expect(sighted).toEqual([["apple"]]);
  });

  it("waits for the robot's camera without holding up teaching", async () => {
    const t = setup();
    const views: unknown[] = [];
    t.client.onView("teach", (v) => views.push(v.held?.source ?? null));
    t.client.onPrediction(() => {});
    t.world.webcam = holdingApple();
    t.world.robot = null; // the phone is not connected yet
    await t.client.tick();
    await settle();
    expect(views).toEqual(["detector"]);
  });
});

describe("VisionClient teaching", () => {
  it("addExample saves the held object and updates the label list", async () => {
    const t = setup();
    const changes: unknown[] = [];
    t.client.onLabelsChanged(() => changes.push(t.client.listLabels()));
    const r = await t.client.addExample("apple", holdingApple());
    expect(r).toEqual({ saved: true, name: "apple", count: 1 });
    expect(t.client.listLabels()).toEqual([{ name: "apple", count: 1 }]);
    expect(changes).toEqual([[{ name: "apple", count: 1 }]]);
  });

  it("while capture is held, saves at most one picture per capture interval", async () => {
    const t = setup();
    const results: unknown[] = [];
    t.client.onCapture((r) => results.push(r.saved));
    t.client.startCapture("apple");
    const turns = [APPLE, APPLE_TURNED, [0.7, 0.7, 0, 0]];
    for (let i = 0; i < 3; i++) {
      t.world.now = i * (CAPTURE_EVERY_MS / 2);
      t.world.frame = holdingApple(turns[i]);
      await t.client.tick();
      await settle();
    }
    // Frames at 0, half an interval and one interval: the middle one is too soon.
    expect(results).toEqual([true, true]);
    expect(t.client.listLabels()).toEqual([{ name: "apple", count: 2 }]);
  });

  it("stops saving when capture is released", async () => {
    const t = setup();
    t.client.onView("teach", () => {});
    t.client.startCapture("apple");
    t.world.frame = holdingApple();
    await t.client.tick();
    await settle();
    t.client.stopCapture();
    t.world.now = 10 * CAPTURE_EVERY_MS;
    t.world.frame = holdingApple(APPLE_TURNED);
    await t.client.tick();
    await settle();
    expect(t.client.listLabels()).toEqual([{ name: "apple", count: 1 }]);
  });

  it("a quick tap still takes one picture, even if no frame arrived while the button was down", async () => {
    const t = setup();
    t.client.startCapture("apple");
    t.client.stopCapture();
    expect(t.world.timerRunning).toBe(true);
    t.world.frame = holdingApple();
    await t.client.tick();
    await settle();
    expect(t.client.listLabels()).toEqual([{ name: "apple", count: 1 }]);
    expect(t.world.timerRunning).toBe(false);
  });

  it("forgets a tap that got no frame, instead of taking a picture much later", async () => {
    const t = setup();
    t.client.startCapture("apple");
    t.client.stopCapture();
    // The camera only comes back long after the tap.
    t.world.now = TAP_GRACE_MS + 1;
    t.world.frame = holdingApple();
    await t.client.tick();
    await settle();
    expect(t.client.listLabels()).toEqual([]);
    expect(t.connects()).toBe(0);
    expect(t.world.timerRunning).toBe(false);
  });

  it("tells capture listeners why a picture was not saved", async () => {
    const t = setup();
    const results: unknown[] = [];
    t.client.onCapture((r) => results.push(r));
    t.client.startCapture("apple");
    t.world.frame = onTheFloor({ box: LEFT, vector: APPLE });
    await t.client.tick();
    await settle();
    expect(results).toEqual([{ saved: false, name: "apple", reason: "no-hand" }]);
  });

  it("clearLabel and clearAll update the label list", async () => {
    const t = setup();
    await teachApple(t);
    await t.client.addExample("pear", holdingApple([0, 0, 1, 0]));
    await t.client.clearLabel("apple");
    expect(t.client.listLabels()).toEqual([{ name: "pear", count: 1 }]);
    await t.client.clearAll();
    expect(t.client.listLabels()).toEqual([]);
  });

  it("captureNothing learns the empty room and never lists it as a variable", async () => {
    const t = setup();
    const n = await t.client.captureNothing([frame({}), frame({})]);
    expect(n).toBeGreaterThan(0);
    expect(t.client.nothingCount).toBe(n);
    expect(t.client.listLabels()).toEqual([]);
  });
});

describe("VisionClient status", () => {
  it("goes from idle to loading to ready as the models load", async () => {
    const t = setup();
    const seen: VisionStatus[] = [t.client.status];
    t.client.onStatus(() => seen.push(t.client.status));
    await t.client.load();
    expect(seen).toEqual(["idle", "loading", "ready"]);
  });

  it("fails waiting requests when the worker itself breaks", async () => {
    const t = setup();
    t.hold();
    const loading = t.client.load();
    t.client.workerFailed("worker script did not load");
    await expect(loading).rejects.toThrow("worker script did not load");
    expect(t.client.status).toBe("error");
  });

  it("reports an error when the model files cannot be loaded", async () => {
    const t = setup({
      loadModels: async () => {
        throw new Error("404 hand_landmarker.task");
      },
    });
    await expect(t.client.load()).rejects.toThrow("404");
    expect(t.client.status).toBe("error");
    expect(t.client.error).toContain("404");
  });
});
