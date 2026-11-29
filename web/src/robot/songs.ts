// Ids 4 to 8. Same notes as firmware/main/oi.c (MIDI number, duration in 1/64 s).
// Cues are split into chunks of at most 16 notes so they fit the Roomba song
// slot. A 0 note is a rest. The smartboard beeps every chunk back-to-back;
// the Roomba loads the same chunks into the free slot one after another.
// Ids 0 to 3 stay the tunes stored on the Roomba.

export const SONG_CHUNKS: Record<number, readonly (readonly (readonly [number, number])[])[]> = {
  4: [
    [[62, 8], [64, 8], [67, 15], [0, 2], [67, 14], [0, 2], [67, 14], [0, 2], [67, 15], [0, 2], [67, 14], [0, 2], [67, 14], [0, 2], [67, 17]],
    [[62, 8], [64, 8], [67, 15], [0, 2], [67, 14], [0, 2], [67, 14], [0, 2], [67, 15], [0, 2], [67, 14], [0, 2], [67, 14], [0, 2], [67, 17]],
    [[62, 8], [64, 8], [67, 15], [0, 2], [67, 14], [0, 2], [67, 14], [0, 2], [67, 15], [0, 2], [67, 14], [0, 2], [67, 14], [0, 2], [67, 17]],
    [[67, 14], [0, 2], [67, 14], [0, 3], [66, 32], [0, 32], [0, 32], [0, 2]],
  ],
  5: [
    [[73, 7], [0, 2], [76, 5], [0, 3], [73, 6], [0, 2], [76, 5], [0, 2], [72, 6], [0, 3], [76, 8], [0, 27]],
    [[73, 7], [0, 2], [76, 5], [0, 3], [73, 6], [0, 2], [76, 5], [0, 2], [72, 6], [0, 3], [76, 8]],
  ],
  6: [
    [[80, 12], [76, 12], [80, 12], [85, 12], [81, 24], [0, 16], [78, 12], [75, 12], [78, 12], [83, 12], [80, 24], [78, 12], [76, 16]],
    [[76, 12], [73, 12], [78, 24], [73, 24], [0, 24], [78, 12], [76, 12], [80, 24], [78, 24]],
    [[80, 12], [76, 12], [80, 12], [85, 12], [81, 24], [81, 16], [78, 12], [75, 12], [78, 12], [83, 12], [80, 24], [78, 12], [76, 16]],
  ],
  7: [
    [[70, 8], [72, 6], [70, 5], [0, 2], [75, 8], [0, 2], [75, 32], [0, 16], [70, 8], [72, 6], [70, 5], [0, 2], [75, 8], [0, 2], [75, 32]],
    [[70, 8], [72, 6], [70, 5], [0, 2], [75, 8], [0, 2], [75, 32]],
    [[75, 24], [0, 8], [72, 32], [70, 8], [72, 6], [70, 5], [0, 2], [75, 8], [0, 2], [68, 32]],
  ],
  8: [
    [[0, 12], [61, 12], [0, 6], [61, 12], [0, 5], [60, 12], [0, 6], [60, 12], [0, 4], [60, 12], [0, 7], [60, 12], [0, 5], [59, 12], [0, 5]],
    [[59, 12], [0, 5], [59, 8], [0, 3], [58, 15], [0, 3], [61, 12]],
  ],
};

export const SONG_NOTES: Record<number, readonly (readonly [number, number])[]> =
  Object.fromEntries(
    Object.entries(SONG_CHUNKS).map(([id, chunks]) => [Number(id), chunks.flat()]),
  );

const live = new Set<OscillatorNode>();
let ctx: AudioContext | null = null;

function audioContext(): AudioContext | null {
  const AC =
    typeof AudioContext !== "undefined"
      ? AudioContext
      : (globalThis as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!AC) return null;
  if (!ctx) ctx = new AC();
  return ctx;
}

/** Call from the Run click so a beep later in the program is allowed to play. */
export function unlockSongs(): void {
  const c = audioContext();
  void c?.resume()?.catch(() => {});
}

export function stopBrowserSong(): void {
  for (const osc of live) {
    try {
      osc.stop();
    } catch {
      // Already finished.
    }
  }
  live.clear();
}

/** Beep the notes for this song id. Ids without notes (0 to 3) are left to the Roomba. */
export function playBrowserSong(id: number): void {
  const chunks = SONG_CHUNKS[id];
  const c = audioContext();
  if (!chunks || !c) return;
  stopBrowserSong();
  let t = c.currentTime;
  for (const chunk of chunks) {
    for (const [midi, dur] of chunk) {
      const sec = dur / 64;
      if (midi >= 31 && midi <= 127) {
        const osc = c.createOscillator();
        const gain = c.createGain();
        osc.type = "square";
        osc.frequency.value = 440 * 2 ** ((midi - 69) / 12);
        gain.gain.setValueAtTime(0.12, t);
        osc.connect(gain);
        gain.connect(c.destination);
        osc.start(t);
        osc.stop(t + sec);
        live.add(osc);
        osc.onended = () => live.delete(osc);
      }
      t += sec;
    }
  }
}
