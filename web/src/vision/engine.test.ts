import { describe, expect, it } from "vitest";
import { TEACH, VisionEngine, searchWindows } from "./engine";
import { iou } from "./geometry";
import { APPLE_STEM, BANANA_CHILD, OPEN_PALM } from "./handheld.fixtures";
import {
  APPLE,
  APPLE_TURNED,
  BOTTLE,
  CHAIR,
  LEFT,
  RIGHT,
  appleBox,
  fakeModels,
  frame,
  holdingApple,
  onTheFloor,
} from "./testUtils";

describe("VisionEngine teaching", () => {
  it("saves the object in the student's hand under the variable name", () => {
    const { models } = fakeModels();
    const engine = new VisionEngine(models);
    const r = engine.analyse(holdingApple(), { capture: "apple", now: 0 });
    expect(r.capture).toEqual({ saved: true, name: "apple", count: 1 });
    expect(engine.labels()).toEqual([{ name: "apple", count: 1 }]);
  });

  it("embeds only the crop round the held object, never the whole frame", () => {
    const { models, calls } = fakeModels();
    const engine = new VisionEngine(models);
    engine.analyse(holdingApple(), { capture: "apple", now: 0 });
    expect(calls.embeds.length).toBeGreaterThan(0);
    for (const { crop } of calls.embeds) {
      expect(iou(crop, appleBox)).toBeGreaterThan(0.6);
      expect(crop.w).toBeCloseTo(crop.h);
    }
  });

  it("also saves a low-resolution copy, for when the robot sees the object from far away", () => {
    const { models, calls } = fakeModels();
    const engine = new VisionEngine(models);
    engine.analyse(holdingApple(), { capture: "apple", now: 0 });
    expect(calls.embeds.map((e) => e.shrink)).toEqual([1, TEACH.farShrink]);
    // Still one picture as far as the student is concerned.
    expect(engine.labels()).toEqual([{ name: "apple", count: 1 }]);
  });

  it("saves nothing when no hand is in view", () => {
    const { models } = fakeModels();
    const engine = new VisionEngine(models);
    const r = engine.analyse(onTheFloor({ box: LEFT, vector: APPLE }), { capture: "apple", now: 0 });
    expect(r.capture).toEqual({ saved: false, name: "apple", reason: "no-hand" });
    expect(engine.labels()).toEqual([]);
  });

  it("saves nothing when the hand is empty", () => {
    const { models } = fakeModels();
    const engine = new VisionEngine(models);
    const r = engine.analyse(frame(OPEN_PALM), { capture: "apple", now: 0 });
    expect(r.capture).toEqual({ saved: false, name: "apple", reason: "no-object" });
  });

  it("skips a picture that looks the same as one it already has", () => {
    const { models } = fakeModels();
    const engine = new VisionEngine(models);
    engine.analyse(holdingApple(), { capture: "apple", now: 0 });
    const again = engine.analyse(holdingApple(), { capture: "apple", now: 200 });
    expect(again.capture).toEqual({ saved: false, name: "apple", reason: "duplicate" });
    expect(engine.labels()).toEqual([{ name: "apple", count: 1 }]);
  });

  it("saves a new view once the object has been turned", () => {
    const { models } = fakeModels();
    const engine = new VisionEngine(models);
    engine.analyse(holdingApple(), { capture: "apple", now: 0 });
    const turned = engine.analyse(holdingApple(APPLE_TURNED), { capture: "apple", now: 200 });
    expect(turned.capture).toEqual({ saved: true, name: "apple", count: 2 });
  });

  it("stops skipping after a few look-alikes, so a plain round object can still be taught", () => {
    const { models } = fakeModels();
    const engine = new VisionEngine(models);
    engine.analyse(holdingApple(), { capture: "apple", now: 0 });
    const results = [];
    for (let i = 1; i <= TEACH.maxSkips + 1; i++) {
      results.push(engine.analyse(holdingApple(), { capture: "apple", now: i * 200 }).capture!.saved);
    }
    expect(results).toEqual([...Array(TEACH.maxSkips).fill(false), true]);
  });

  it("keeps capturing through a frame where the object hides the hand", () => {
    const { models } = fakeModels();
    const engine = new VisionEngine(models);
    engine.analyse(holdingApple(), { teach: true, now: 0 });
    const hidden = frame({
      detections: APPLE_STEM.detections,
      regions: [{ box: appleBox, vector: APPLE }],
    });
    expect(engine.analyse(hidden, { capture: "apple", now: 200 }).capture?.saved).toBe(true);
  });

  it("reports the hand and the held box so the page can draw them", () => {
    const { models } = fakeModels();
    const engine = new VisionEngine(models);
    const r = engine.analyse(holdingApple(), { teach: true, now: 0 });
    expect(r.hands).toHaveLength(1);
    expect(r.hands[0]).toHaveLength(21);
    expect(r.held).toMatchObject({ box: appleBox, source: "detector" });
    expect(r.capture).toBeNull();
  });
});

describe("VisionEngine recognising", () => {
  function taughtApple() {
    const fake = fakeModels();
    const engine = new VisionEngine(fake.models);
    engine.analyse(holdingApple(), { capture: "apple", now: 0 });
    engine.analyse(holdingApple(APPLE_TURNED), { capture: "apple", now: 200 });
    fake.calls.embeds.length = 0;
    fake.calls.hands = 0;
    return { engine, calls: fake.calls };
  }

  it("finds a taught object on the floor and says where it is", () => {
    const { engine } = taughtApple();
    const r = engine.analyse(onTheFloor({ box: LEFT, vector: APPLE }), { recognise: true, now: 1000 });
    expect(r.sightings).toEqual([{ variable: "apple", confidence: 1, box: LEFT }]);
    expect(r.prediction).toEqual({ variable: "apple", confidence: 1 });
  });

  it("does not look for hands while recognising", () => {
    const { engine, calls } = taughtApple();
    const r = engine.analyse(onTheFloor({ box: LEFT, vector: APPLE }), { recognise: true, now: 1000 });
    expect(calls.hands).toBe(0);
    expect(r.hands).toEqual([]);
    expect(r.held).toBeNull();
  });

  it("sees nothing when only other things are in view", () => {
    const { engine } = taughtApple();
    const r = engine.analyse(onTheFloor({ box: LEFT, vector: BOTTLE }), { recognise: true, now: 1000 });
    expect(r.sightings).toEqual([]);
    expect(r.prediction).toEqual({ variable: null, confidence: 0 });
  });

  it("never looks at people", () => {
    const { engine, calls } = taughtApple();
    engine.analyse(onTheFloor({ label: "person", box: LEFT, vector: APPLE }), { recognise: true, now: 1000 });
    expect(calls.embeds).toEqual([]);
  });

  it("does no work before anything is taught", () => {
    const { models, calls } = fakeModels();
    const engine = new VisionEngine(models);
    const r = engine.analyse(onTheFloor({ box: LEFT, vector: APPLE }), { recognise: true, now: 0 });
    expect(r.prediction).toEqual({ variable: null, confidence: 0 });
    expect(calls.objects).toBe(0);
    expect(calls.embeds).toEqual([]);
  });

  it("reports two taught objects at once, and predicts the closer match", () => {
    const { engine } = taughtApple();
    const holdingBottle = (vector: number[]) =>
      frame({
        hands: APPLE_STEM.hands,
        detections: APPLE_STEM.detections,
        regions: [{ box: appleBox, vector }],
      });
    engine.analyse(holdingBottle(BOTTLE), { capture: "water_bottle", now: 400 });
    engine.analyse(holdingBottle([0, 0.9, 0.3, 0]), { capture: "water_bottle", now: 600 });
    const r = engine.analyse(
      onTheFloor({ box: LEFT, vector: [0.95, 0.25, 0, 0] }, { box: RIGHT, vector: BOTTLE }),
      { recognise: true, now: 1000 },
    );
    expect(r.sightings.map((s) => s.variable).sort()).toEqual(["apple", "water_bottle"]);
    expect(r.prediction.variable).toBe("water_bottle");
  });

  it("reports each variable once, at its best box", () => {
    const { engine } = taughtApple();
    const r = engine.analyse(
      onTheFloor({ box: LEFT, vector: [0.8, 0.5, 0, 0.3] }, { box: RIGHT, vector: APPLE }),
      { recognise: true, now: 1000 },
    );
    expect(r.sightings).toEqual([{ variable: "apple", confidence: 1, box: RIGHT }]);
  });

  it("stops seeing a variable after it is cleared", () => {
    const { engine } = taughtApple();
    engine.clearLabel("apple");
    expect(engine.labels()).toEqual([]);
    const r = engine.analyse(onTheFloor({ box: LEFT, vector: APPLE }), { recognise: true, now: 1000 });
    expect(r.prediction.variable).toBeNull();
  });
});

describe("VisionEngine and the empty room", () => {
  it("learns what is already in the room as nothing", () => {
    const { models } = fakeModels();
    const engine = new VisionEngine(models);
    // The apple is taught with a chair-ish look so that, without the nothing
    // class, the chair is close enough to be mistaken for it.
    engine.analyse(holdingApple([0.8, 0, 0.6, 0]), { capture: "apple", now: 0 });
    const chair = onTheFloor({ label: "chair", box: RIGHT, vector: CHAIR });
    expect(engine.analyse(chair, { recognise: true, now: 100 }).prediction.variable).toBe("apple");

    expect(engine.captureNothing([chair, chair, chair])).toBeGreaterThan(0);
    expect(engine.analyse(chair, { recognise: true, now: 200 }).prediction.variable).toBeNull();
    expect(engine.labels()).toEqual([{ name: "apple", count: 1 }]);
  });

  it("clearAll forgets the variables and the empty room", () => {
    const { models } = fakeModels();
    const engine = new VisionEngine(models);
    engine.analyse(holdingApple(), { capture: "apple", now: 0 });
    engine.captureNothing([onTheFloor({ box: RIGHT, vector: CHAIR })]);
    engine.clearAll();
    expect(engine.labels()).toEqual([]);
    expect(engine.nothingCount).toBe(0);
  });
});

describe("VisionEngine with an object the detector cannot box", () => {
  const holdingBanana = frame({
    hands: BANANA_CHILD.hands,
    detections: BANANA_CHILD.detections,
    regions: [{ box: { x: 0.15, y: 0.15, w: 0.7, h: 0.7 }, vector: BOTTLE }],
  });
  const window = searchWindows().find((w) => w.w < 1)!;

  it("teaches from the box round the hand", () => {
    const { models } = fakeModels();
    const engine = new VisionEngine(models);
    const r = engine.analyse(holdingBanana, { capture: "banana", now: 0 });
    expect(r.held?.source).toBe("hand");
    expect(r.capture).toEqual({ saved: true, name: "banana", count: 1 });
  });

  it("then searches fixed windows of the frame, since no box will come from the detector", () => {
    const { models } = fakeModels();
    const engine = new VisionEngine(models);
    engine.analyse(holdingBanana, { capture: "banana", now: 0 });
    const seen = frame({ regions: [{ box: window, vector: BOTTLE }] });
    const r = engine.analyse(seen, { recognise: true, now: 100 });
    expect(r.sightings).toEqual([{ variable: "banana", confidence: 1, box: window }]);
  });

  it("does not search windows when every variable was taught from a detector box", () => {
    const { models, calls } = fakeModels();
    const engine = new VisionEngine(models);
    engine.analyse(holdingApple(), { capture: "apple", now: 0 });
    calls.embeds.length = 0;
    engine.analyse(onTheFloor({ box: LEFT, vector: BOTTLE }), { recognise: true, now: 100 });
    expect(calls.embeds).toHaveLength(1);
  });
});
