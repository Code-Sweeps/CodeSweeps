import { describe, expect, it } from "vitest";
import { createWebcam, squareCrop, type OpenCamera } from "./webcam";

// A fake camera: the test decides when it opens, what each frame is, and
// when the frame loop ticks.

type FakeBitmap = ImageBitmap & { name: string; closed: boolean };
const bitmap = (name: string): FakeBitmap => {
  const b = { name, closed: false, close: () => void (b.closed = true) };
  return b as unknown as FakeBitmap;
};

function setup(opts: { refuse?: boolean } = {}) {
  const cam = { opens: 0, stops: 0, next: null as FakeBitmap | null, ticking: false };
  let tick: () => void = () => {};
  let finishOpening: () => void = () => {};
  const opened = new Promise<void>((r) => (finishOpening = r));
  const open: OpenCamera = async () => {
    cam.opens++;
    await opened;
    if (opts.refuse) throw new Error("NotAllowedError");
    return {
      grab: async () => {
        const b = cam.next;
        cam.next = null;
        return b;
      },
      stop: () => void cam.stops++,
    };
  };
  const webcam = createWebcam({
    open,
    timer: (fn) => {
      tick = fn;
      cam.ticking = true;
      return () => void (cam.ticking = false);
    },
  });
  return { webcam, cam, finishOpening, tick: () => tick() };
}

const settle = () => new Promise((r) => setTimeout(r, 0));

describe("webcam", () => {
  it("is off until someone uses it", () => {
    const t = setup();
    expect(t.webcam.state()).toBe("off");
    expect(t.cam.opens).toBe(0);
    expect(t.webcam.latest()).toBeNull();
  });

  it("opens the camera once for several users and releases it when the last one leaves", async () => {
    const t = setup();
    const leaveA = t.webcam.use();
    const leaveB = t.webcam.use();
    t.finishOpening();
    await settle();
    expect(t.cam.opens).toBe(1);
    expect(t.webcam.state()).toBe("on");
    leaveA();
    expect(t.cam.stops).toBe(0);
    leaveB();
    expect(t.cam.stops).toBe(1);
    expect(t.cam.ticking).toBe(false);
    expect(t.webcam.state()).toBe("off");
  });

  it("hands out the newest frame and closes the one before it", async () => {
    const t = setup();
    t.webcam.use();
    t.finishOpening();
    await settle();
    const first = bitmap("first");
    const second = bitmap("second");
    const seen: ImageBitmap[] = [];
    t.webcam.onFrame((b) => seen.push(b));

    t.cam.next = first;
    t.tick();
    await settle();
    expect(t.webcam.latest()).toBe(first);

    t.cam.next = second;
    t.tick();
    await settle();
    expect(t.webcam.latest()).toBe(second);
    expect(first.closed).toBe(true);
    expect(second.closed).toBe(false);
    expect(seen).toEqual([first, second]);
  });

  it("keeps the last frame when the camera has nothing new", async () => {
    const t = setup();
    t.webcam.use();
    t.finishOpening();
    await settle();
    const first = bitmap("first");
    t.cam.next = first;
    t.tick();
    await settle();
    t.tick(); // nothing new
    await settle();
    expect(t.webcam.latest()).toBe(first);
    expect(first.closed).toBe(false);
  });

  it("forgets and closes the last frame when the camera is released", async () => {
    const t = setup();
    const leave = t.webcam.use();
    t.finishOpening();
    await settle();
    const first = bitmap("first");
    t.cam.next = first;
    t.tick();
    await settle();
    leave();
    expect(t.webcam.latest()).toBeNull();
    expect(first.closed).toBe(true);
  });

  it("releases the camera if everyone left while it was still opening", async () => {
    const t = setup();
    const leave = t.webcam.use();
    leave();
    t.finishOpening();
    await settle();
    expect(t.cam.stops).toBe(1);
    expect(t.webcam.state()).toBe("off");
    expect(t.cam.ticking).toBe(false);
  });

  it("says the camera is blocked when the browser refuses it, and tries again next time", async () => {
    const t = setup({ refuse: true });
    const states: string[] = [];
    t.webcam.onState(() => states.push(t.webcam.state()));
    const leave = t.webcam.use();
    t.finishOpening();
    await settle();
    expect(t.webcam.state()).toBe("blocked");
    expect(states).toEqual(["starting", "blocked"]);
    leave();
    t.webcam.use();
    expect(t.cam.opens).toBe(2);
  });
});

describe("squareCrop", () => {
  it("takes the middle square of a wide camera picture", () => {
    expect(squareCrop(640, 480)).toEqual({ sx: 80, sy: 0, side: 480 });
  });

  it("takes the middle square of a tall camera picture", () => {
    expect(squareCrop(480, 640)).toEqual({ sx: 0, sy: 80, side: 480 });
  });
});
