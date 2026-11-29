// The landing page's sound: a clunk as the Go block goes down, a vacuum motor
// that spins up and runs for the drive, and a rising "pop" for each letter the
// robot swallows. Made with the Web Audio API, so there are no sound files to
// load and it works offline in class.

export interface SweepSound {
  /**
   * Play the pop for the `step`-th letter swallowed (0 is the first). Each one
   * is a note higher. The `last` one jumps up to a high note and rings, to finish the tune.
   */
  pop(step: number, last?: boolean): void;
  /** Fade out and let go of the audio device. Safe to call more than once. */
  stop(): void;
}

/** C major pentatonic, in semitones: any run of these notes sounds like a tune. */
const SCALE = [0, 2, 4, 7, 9];
const C5 = 523.25;

/** The pitch of the `step`-th pop, in Hz. It climbs the scale so the title plays as a little run. */
export function popPitch(step: number): number {
  const n = Math.max(0, Math.floor(step));
  const semitones = 12 * Math.floor(n / SCALE.length) + SCALE[n % SCALE.length];
  return C5 * Math.pow(2, semitones / 12);
}

/** The pitch of the note the tune ends on, in Hz: the next C above where the run had got to. */
export function endPitch(step: number): number {
  const n = Math.max(0, Math.floor(step));
  return C5 * Math.pow(2, Math.floor(n / SCALE.length) + 1);
}

/**
 * Build the sound on an audio context and start it now. `driveMs` is how long
 * the robot will be moving: the motor fades out as it leaves.
 */
export function buildSweepSound(ctx: BaseAudioContext, driveMs: number): Pick<SweepSound, "pop"> & { out: GainNode } {
  const t0 = ctx.currentTime;
  const end = t0 + driveMs / 1000;
  const out = ctx.createGain();
  out.gain.value = 0.9;
  out.connect(ctx.destination);

  // The Go block going down: a short low thump.
  blip(ctx, out, t0, { from: 240, to: 130, glide: 0.07, length: 0.14, level: 0.36, type: "sine" });

  // The motor's rush of air: hiss through a filter that opens as it spins up.
  const hiss = ctx.createBufferSource();
  const buffer = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
  const samples = buffer.getChannelData(0);
  for (let i = 0; i < samples.length; i++) samples[i] = Math.random() * 2 - 1;
  hiss.buffer = buffer;
  hiss.loop = true;
  const air = ctx.createBiquadFilter();
  air.type = "bandpass";
  air.Q.value = 0.8;
  air.frequency.setValueAtTime(260, t0);
  air.frequency.exponentialRampToValueAtTime(1100, t0 + 0.4);
  const airLevel = ctx.createGain();
  hold(airLevel.gain, 0.15, t0, end);
  hiss.connect(air).connect(airLevel).connect(out);
  hiss.start(t0);
  hiss.stop(end + 0.05);

  // The motor's hum underneath.
  const hum = ctx.createOscillator();
  hum.type = "sawtooth";
  hum.frequency.setValueAtTime(55, t0);
  hum.frequency.exponentialRampToValueAtTime(96, t0 + 0.4);
  const soften = ctx.createBiquadFilter();
  soften.type = "lowpass";
  soften.frequency.value = 420;
  const humLevel = ctx.createGain();
  hold(humLevel.gain, 0.06, t0, end);
  hum.connect(soften).connect(humLevel).connect(out);
  hum.start(t0);
  hum.stop(end + 0.05);

  return {
    out,
    pop(step, last = false) {
      const now = ctx.currentTime;
      if (last) {
        // The last letter: slide up from where the run was to a high note, and let it ring.
        blip(ctx, out, now, { from: popPitch(step), to: endPitch(step), glide: 0.06, length: 0.55, level: 0.3, type: "triangle" });
        return;
      }
      const pitch = popPitch(step);
      // The pitch slides up a little as the letter goes in, like a slurp. It stays
      // well under the note the tune ends on.
      blip(ctx, out, now, { from: pitch, to: pitch * 1.26, glide: 0.08, length: 0.16, level: 0.3, type: "triangle" });
    },
  };
}

/** Start the sound for a drive of `driveMs`. Returns null where the browser has no audio. */
export function startSweepSound(driveMs: number): SweepSound | null {
  const Ctor: typeof AudioContext | undefined =
    typeof window === "undefined"
      ? undefined
      : (window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext);
  if (!Ctor) return null;
  let ctx: AudioContext;
  try {
    ctx = new Ctor();
  } catch {
    return null; // sound is a nicety: the drive goes ahead without it
  }
  void ctx.resume().catch(() => {});
  const sound = buildSweepSound(ctx, driveMs);
  let stopped = false;
  return {
    pop(step, last) {
      if (!stopped) sound.pop(step, last);
    },
    stop() {
      if (stopped) return;
      stopped = true;
      const now = ctx.currentTime;
      sound.out.gain.cancelScheduledValues(now);
      sound.out.gain.setValueAtTime(sound.out.gain.value, now);
      sound.out.gain.linearRampToValueAtTime(0, now + 0.3); // long enough for the last note to ring out
      setTimeout(() => void ctx.close().catch(() => {}), 400);
    },
  };
}

/** Fade a level in, hold it until just before `end`, then fade it out. */
function hold(level: AudioParam, value: number, start: number, end: number) {
  const fadeOut = Math.max(start + 0.3, end - 0.35);
  level.setValueAtTime(0, start);
  level.linearRampToValueAtTime(value, start + 0.3);
  level.setValueAtTime(value, fadeOut);
  level.linearRampToValueAtTime(0, Math.max(fadeOut + 0.05, end));
}

/** One short note that glides from one pitch to another and dies away. */
function blip(
  ctx: BaseAudioContext,
  out: AudioNode,
  at: number,
  note: { from: number; to: number; glide: number; length: number; level: number; type: OscillatorType },
) {
  const osc = ctx.createOscillator();
  osc.type = note.type;
  osc.frequency.setValueAtTime(note.from, at);
  osc.frequency.exponentialRampToValueAtTime(note.to, at + note.glide);
  const level = ctx.createGain();
  level.gain.setValueAtTime(0, at);
  level.gain.linearRampToValueAtTime(note.level, at + 0.006);
  level.gain.exponentialRampToValueAtTime(0.0001, at + note.length);
  osc.connect(level).connect(out);
  osc.start(at);
  osc.stop(at + note.length + 0.02);
}
