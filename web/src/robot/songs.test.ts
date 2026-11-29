import { afterEach, describe, expect, it, vi } from "vitest";
import { SONGS } from "../blocks/blocks";
import { playBrowserSong, stopBrowserSong } from "./songs";

const FILES: Record<string, string> = {
  "baby shark": "/sounds/baby-shark.mp3",
  "clown horn": "/sounds/clown-horn.mp3",
  barbie: "/sounds/barbie.mp3",
  celebrate: "/sounds/celebrate.mp3",
};

describe("smartboard songs", () => {
  afterEach(() => {
    stopBrowserSong();
    vi.unstubAllGlobals();
  });

  it("plays the mp3 for the same id the sound packet sends", () => {
    const played: string[] = [];
    vi.stubGlobal(
      "Audio",
      class {
        constructor(public src = "") {
          if (src) played.push(src);
        }
        play() {
          return Promise.resolve();
        }
        pause() {}
      },
    );

    for (const [name, id] of SONGS) {
      played.length = 0;
      playBrowserSong(Number(id));
      expect(played).toEqual(FILES[name] ? [FILES[name]] : []);
    }
  });
});
