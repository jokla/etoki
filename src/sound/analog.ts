/** Four synthesizers of the 1980s, calculated: oscillators through a low-pass filter, each note by itself. */
import type { Note } from './compose.ts';
import { butterworth, filter, panGains, RATE, rise, samplesIn, silence, type Stereo } from './dsp.ts';
import type { AnalogVoice } from './instruments.ts';

const TURN = 2 * Math.PI;
/** A sawtooth wave; `turns` is how often it has gone round. */
const saw = (turns: number) => 2 * (turns - Math.floor(turns)) - 1;
const sine = (turns: number) => Math.sin(TURN * turns);
const triangle = (turns: number) => 2 * Math.abs(saw(turns)) - 1;

interface Voice {
  /** How long it is heard after a note ends, in seconds. */
  release: number;
  /** Left and right, before the filter, at `t` seconds of a note of `f` hertz. One value is for both. */
  wave: (t: number, f: number) => readonly [number, number] | number;
  /** The filter's order and frequency. */
  lowpass: (note: Note, f: number) => readonly [order: number, frequency: number];
  /** How loud a note held for `held` seconds is after `t`. */
  level: (t: number, held: number) => number;
}

const VOICES: Record<AnalogVoice, Voice> = {
  // A round, dark bass with the weight in its sine.
  'analog-bass': {
    release: 0.35,
    wave: (t, f) => 0.55 * sine(t * f) + 0.3 * saw(t * f) + 0.15 * saw(t * f * 1.002 + 0.1),
    lowpass: (_, f) => [4, Math.min(540, Math.max(240, f * 3.4))],
    level: (t, held) => Math.min(1, t / 0.008) * (t <= held ? 1 : Math.max(0, 1 - (t - held) / 0.35) ** 1.5),
  },
  // Two detuned oscillators with a plucked shape; the filter opens and closes over 23 seconds.
  'analog-arp': {
    release: 0.24,
    wave: (t, f) => {
      const [a, b] = [saw(t * f * 1.0035), saw(t * f * 0.9965 + 0.21)];
      return [0.55 * a + 0.45 * b + 0.25 * sine((t * f) / 2), 0.55 * b + 0.45 * a + 0.25 * Math.sin((TURN * t * f) / 2 + 0.4)];
    },
    lowpass: ({ start, velocity }) => [4, Math.min(3500, 900 + 1400 * (0.5 + 0.5 * sine(start / 23)) * (velocity / 127))],
    level: (t, held) => Math.min(1, t / 0.003) * Math.exp(-t / Math.max(0.14, held * 0.88)),
  },
  // Three slightly detuned oscillators, spread between left and right, that come and go slowly.
  'analog-pad': {
    release: 1.05,
    wave: (t, f) => {
      const [a, b, c] = [saw(t * f * 0.996), saw(t * f), saw(t * f * 1.004 + 0.33)];
      return [0.4 * a + 0.35 * b + 0.25 * c, 0.25 * a + 0.35 * b + 0.4 * c];
    },
    lowpass: () => [4, 1080],
    level: (t, held) => rise(t / 0.28) * (t <= held ? 1 : 1 - rise((t - held) / 1.05)),
  },
  // A soft bell for melodies.
  'analog-bell': {
    release: 0.65,
    wave: (t, f) => 0.65 * triangle(t * f) + 0.25 * sine(2 * t * f) * Math.exp(-3.8 * t) + 0.15 * sine(t * f),
    lowpass: () => [3, 2600],
    level: (t, held) => Math.min(1, t / 0.01) * Math.exp(-t / Math.max(0.45, held * 0.95)),
  },
};

export function playAnalog(name: AnalogVoice, notes: readonly Note[], { length, pan, touch }: { length: number; pan: number; touch: number }): Stereo {
  const out = silence(length);
  const gains = panGains(pan);
  const voice = VOICES[name];
  for (const note of notes) {
    const f = 440 * 2 ** ((note.pitch - 69) / 12);
    const held = Math.max(0.06, note.end - note.start);
    const count = samplesIn(held + voice.release);
    const sides = [new Float64Array(count), new Float64Array(count)] as const;
    let mono = true;
    for (let i = 0; i < count; i++) {
      const wave = voice.wave(i / RATE, f);
      if (typeof wave === 'number') sides[0][i] = wave;
      else {
        [sides[0][i], sides[1][i]] = wave;
        mono = false;
      }
    }
    const sections = butterworth('low', ...voice.lowpass(note, f));
    filter(sides[0], sections);
    if (!mono) filter(sides[1], sections);
    const right = mono ? sides[0] : sides[1];
    const force = (note.velocity / 127) ** touch;
    const at = samplesIn(note.start);
    // A few milliseconds to silence, where the shape has not quite got there by itself.
    const last = samplesIn(0.005);
    for (let i = 0; i < count && at + i < length; i++) {
      const level = force * voice.level(i / RATE, held) * Math.min(1, (count - i) / last);
      out[0][at + i]! += sides[0][i]! * level * gains[0];
      out[1][at + i]! += right[i]! * level * gains[1];
    }
  }
  return out;
}
