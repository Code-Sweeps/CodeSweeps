import { afterEach, describe, expect, it, vi } from "vitest";
import { SONG_NOTES, playBrowserSong, stopBrowserSong } from "./songs";

describe("song beeps", () => {
  afterEach(() => {
    stopBrowserSong();
    vi.unstubAllGlobals();
  });

  it("uses a short note list for ids 4 to 7 and none for the Roomba songs", () => {
    for (const id of [0, 1, 2, 3]) expect(SONG_NOTES[id]).toBeUndefined();
    for (const id of [4, 5, 6, 7]) {
      const notes = SONG_NOTES[id];
      expect(notes?.length).toBeGreaterThan(0);
      expect(notes!.length).toBeLessThanOrEqual(16);
      for (const [midi, dur] of notes!) {
        expect(midi === 0 || (midi >= 31 && midi <= 127)).toBe(true);
        expect(dur).toBeGreaterThan(0);
        expect(dur).toBeLessThanOrEqual(32);
      }
    }
  });

  it("beeps each sounding note and skips rests", () => {
    const started: number[] = [];
    vi.stubGlobal(
      "AudioContext",
      class {
        currentTime = 0;
        resume() {
          return Promise.resolve();
        }
        createGain() {
          return {
            gain: { setValueAtTime() {} },
            connect() {},
          };
        }
        createOscillator() {
          const osc = {
            type: "square",
            frequency: { value: 0 },
            connect() {},
            start() {
              started.push(osc.frequency.value);
            },
            stop() {},
            onended: null as (() => void) | null,
          };
          return osc;
        }
      },
    );

    playBrowserSong(5);
    expect(started).toHaveLength(2);
    started.length = 0;
    playBrowserSong(0);
    expect(started).toEqual([]);
  });
});
