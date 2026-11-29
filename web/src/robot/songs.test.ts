import { afterEach, describe, expect, it, vi } from "vitest";
import { SONG_CHUNKS, SONG_NOTES, playBrowserSong, stopBrowserSong } from "./songs";

const CLOWN_HORN = [
  [
    [73, 7],
    [0, 2],
    [76, 5],
    [0, 3],
    [73, 6],
    [0, 2],
    [76, 5],
    [0, 2],
    [72, 6],
    [0, 3],
    [76, 8],
    [0, 27],
  ],
  [
    [73, 7],
    [0, 2],
    [76, 5],
    [0, 3],
    [73, 6],
    [0, 2],
    [76, 5],
    [0, 2],
    [72, 6],
    [0, 3],
    [76, 8],
  ],
] as const;

function soundingCount(id: number): number {
  return SONG_CHUNKS[id].flat().filter(([midi]) => midi > 0).length;
}

describe("song beeps", () => {
  afterEach(() => {
    stopBrowserSong();
    vi.unstubAllGlobals();
  });

  it("keeps ids 0 to 3 on the Roomba and splits 4 to 8 into short chunks", () => {
    for (const id of [0, 1, 2, 3]) {
      expect(SONG_CHUNKS[id]).toBeUndefined();
      expect(SONG_NOTES[id]).toBeUndefined();
    }
    for (const id of [4, 5, 6, 7, 8]) {
      const chunks = SONG_CHUNKS[id];
      expect(chunks.length).toBeGreaterThanOrEqual(1);
      expect(chunks.length).toBeLessThanOrEqual(4);
      expect(SONG_NOTES[id]).toEqual(chunks.flat());
      for (const chunk of chunks) {
        expect(chunk.length).toBeGreaterThan(0);
        expect(chunk.length).toBeLessThanOrEqual(16);
        for (const [midi, dur] of chunk) {
          expect(midi === 0 || (midi >= 31 && midi <= 127)).toBe(true);
          expect(dur).toBeGreaterThan(0);
          expect(dur).toBeLessThanOrEqual(32);
        }
      }
    }
  });

  it("keeps the clown horn as two articulated honk phrases", () => {
    expect(SONG_CHUNKS[5]).toEqual(CLOWN_HORN);
  });

  it("beeps every sounding note across all chunks and skips rests", () => {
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
    expect(started).toHaveLength(soundingCount(5));
    started.length = 0;
    playBrowserSong(4);
    expect(started).toHaveLength(soundingCount(4));
    started.length = 0;
    playBrowserSong(6);
    expect(started).toHaveLength(soundingCount(6));
    started.length = 0;
    playBrowserSong(7);
    expect(started).toHaveLength(soundingCount(7));
    started.length = 0;
    playBrowserSong(8);
    expect(started).toHaveLength(soundingCount(8));
    started.length = 0;
    playBrowserSong(0);
    expect(started).toEqual([]);
  });
});
