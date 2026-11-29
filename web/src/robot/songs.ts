// Ids 4 to 7. Same notes as firmware/main/oi.c (MIDI number, duration in 1/64 s).
// A 0 note is a rest. The smartboard beeps them; the Roomba plays the same
// notes from its free song slot. Ids 0 to 3 stay the tunes stored on the Roomba.

export const SONG_NOTES: Record<number, readonly (readonly [number, number])[]> = {
  4: [[67, 6], [67, 6], [71, 8], [0, 6], [74, 6], [74, 6], [79, 16]],
  5: [[58, 14], [0, 6], [53, 28]],
  6: [[88, 8], [91, 8], [96, 16], [91, 8], [96, 20]],
  7: [[79, 8], [84, 8], [88, 8], [91, 16], [96, 24]],
};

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
  const notes = SONG_NOTES[id];
  const c = audioContext();
  if (!notes || !c) return;
  stopBrowserSong();
  let t = c.currentTime;
  for (const [midi, dur] of notes) {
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
