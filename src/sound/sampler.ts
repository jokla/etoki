/** Plays recorded instruments: for each note the nearest recording, shifted to its pitch. */
import type { Control, Note } from './compose.ts';
import { panGains, RATE, rise, samplesIn, shiftPitch, silence, type Stereo } from './dsp.ts';
import type { Sampled } from './instruments.ts';
import type { Library, RecordingFile } from './library.ts';
import { recordingFiles } from './library.ts';
import { decodeRecording } from './recording.ts';

interface Region {
  root: number;
  from: number;
  to: number;
  sound: () => Stereo;
}

const PITCH_CLASSES: Readonly<Record<string, number>> = { c: 0, 'c#': 1, db: 1, d: 2, 'd#': 3, eb: 3, e: 4, f: 5, 'f#': 6, gb: 6, g: 7, 'g#': 8, ab: 8, a: 9, 'a#': 10, bb: 10, b: 11 };

/** The note that a recording's name gives, such as 60 for "UR1_C4_mf_RR1.wav". */
export function namedNote(name: string): number | undefined {
  const [, note, octave] = /(?:^|[_\-\s])([A-Ga-g][#b]?)(-?\d)(?=[_\-.\s]|$)/.exec(name.slice(name.lastIndexOf('/') + 1)) ?? [];
  const pitchClass = note === undefined ? undefined : PITCH_CLASSES[note.toLowerCase()];
  return pitchClass === undefined ? undefined : (Number(octave) + 1) * 12 + pitchClass;
}

/** Every recording is brought to this peak, so that its soft and loud layers join and velocity alone says how loud a note is. */
const PEAK = 0.45;

/**
 * Two repairs that are always made. A recording whose sides are in opposite phase disappears on a single speaker (16 of
 * the piano's do), so one side is turned over. And all are brought to one peak.
 */
export function condition(sound: Stereo): Stereo {
  const [left, right] = sound;
  let [both, l, r, peak] = [0, 0, 0, 0];
  for (let i = 0; i < left.length; i++) {
    both += left[i]! * right[i]!;
    l += left[i]! ** 2;
    r += right[i]! ** 2;
    peak = Math.max(peak, Math.abs(left[i]!), Math.abs(right[i]!));
  }
  const gain = peak > 1e-5 ? PEAK / peak : 1;
  const turned = both / Math.sqrt(Math.max(l * r, 1e-24)) < -0.15 ? -1 : 1;
  for (let i = 0; i < left.length; i++) {
    left[i]! *= gain;
    right[i]! *= gain * turned;
  }
  return sound;
}

/** Decoded once for a whole render. */
export type Decoded = Map<string, Stereo>;

function regionsOf(instrument: Sampled, library: Library, decoded: Decoded): Region[] {
  const load = (file: RecordingFile) => () => {
    let sound = decoded.get(file.name);
    if (sound === undefined) decoded.set(file.name, (sound = condition(decodeRecording(library.read(file)))));
    return sound;
  };
  const files = instrument.sets.flatMap(recordingFiles);
  if (instrument.kit !== undefined) {
    return Object.entries(instrument.kit).map(([note, part]) => ({ root: Number(note), from: 0, to: 127, sound: load(files.find((f) => f.name.includes(part))!) }));
  }
  return files.map((file) => {
    const [, from, to] = instrument.layers?.find(([name]) => name.test(file.name)) ?? [undefined, 0, 127];
    return { root: namedNote(file.name)! + (instrument.octave ?? 0), from, to, sound: load(file) };
  });
}

/** Everything `notes` play on an instrument, `length` samples of it. `touch` is how much more a harder note sounds. */
export function playSampled(instrument: Sampled, notes: readonly Note[], controls: readonly Control[], { library, decoded, length, pan, touch }: { library: Library; decoded: Decoded; length: number; pan: number; touch: number }): Stereo {
  const out = silence(length);
  const gains = panGains(pan);
  const regions = regionsOf(instrument, library, decoded);
  const pedal = controls.filter((c) => c.control === 64);
  for (const note of notes) {
    const fitting = regions.filter((r) => note.velocity >= r.from && note.velocity <= r.to);
    const region = (fitting.length > 0 ? fitting : regions).reduce((a, b) => (Math.abs(b.root - note.pitch) < Math.abs(a.root - note.pitch) ? b : a));
    const recording = region.sound();
    const oneShot = instrument.kit !== undefined;
    const held = samplesIn(Math.max(0.06, pedalled(note.end, pedal) - note.start));
    const release = samplesIn(instrument.release);
    const wanted = oneShot ? recording[0].length : held + release + samplesIn(0.05);
    const sound = stretch(recording, oneShot ? 0 : note.pitch - region.root, wanted, instrument.loop === true);
    const attack = Math.min(sound[0].length, samplesIn(instrument.attack));
    const force = (note.velocity / 127) ** touch;
    const at = samplesIn(note.start);
    const ends = sound[0].length;
    const tail = Math.min(256, Math.floor(ends / 4));
    for (let i = 0; i < ends && at + i < length; i++) {
      let level = force;
      if (i < attack - 1) level *= rise(i / (attack - 1));
      if (oneShot) level *= Math.min(1, (ends - 1 - i) / (tail - 1));
      else if (i >= held) level *= (1 - rise((i - held) / (release - 1))) ** 1.2;
      out[0][at + i]! += sound[0][i]! * level * gains[0];
      out[1][at + i]! += sound[1][i]! * level * gains[1];
    }
  }
  express(out, controls.filter((c) => c.control === 11));
  return out;
}

/** When a note is damped: at its end, or when the pedal that is down by then comes up. */
function pedalled(end: number, pedal: readonly Control[]): number {
  let down = false;
  for (const { time, value } of pedal) {
    if (time <= end) down = value >= 64;
    else if (!down) return end;
    else if (value < 64) return Math.min(time, end + 3.2);
  }
  return down ? end + 2.2 : end;
}

/** A recording `semitones` higher, up to `wanted` samples of it; with `loop`, its middle goes round until there are enough. */
function stretch(recording: Stereo, semitones: number, wanted: number, loop: boolean): Stereo {
  const shifted = shiftPitch(recording, semitones, wanted);
  const length = shifted[0].length;
  if (!loop || length >= wanted || length <= samplesIn(0.8)) return shifted;
  const [from, to, cross] = [Math.floor(0.32 * length), Math.floor(0.8 * length), samplesIn(0.1)];
  return shifted.map((side) => {
    const out = new Float32Array(wanted);
    out.set(side.subarray(0, to));
    for (let at = to; at < wanted; at += to - from - cross) {
      for (let i = 0; i < cross; i++) out[at - cross + i] = out[at - cross + i]! * (1 - i / (cross - 1)) + side[from + i]! * (i / (cross - 1));
      out.set(side.subarray(from + cross, Math.min(to, from + cross + wanted - at)), at);
    }
    return out;
  }) as [Float32Array, Float32Array];
}

/** Swell and fall as the expression values say, in straight lines between them. */
function express(sound: Stereo, points: readonly Control[]): void {
  if (points.length === 0) return;
  const level = (value: number) => 0.35 + 0.65 * (value / 127) ** 1.2;
  let next = 0;
  for (let i = 0; i < sound[0].length; i++) {
    const time = i / RATE;
    while (next < points.length && points[next]!.time <= time) next++;
    const [a, b] = [points[Math.max(0, next - 1)]!, points[Math.min(points.length - 1, next)]!];
    const part = b.time > a.time ? Math.min(1, Math.max(0, (time - a.time) / (b.time - a.time))) : 0;
    const gain = level(a.value) + (level(b.value) - level(a.value)) * part;
    sound[0][i]! *= gain;
    sound[1][i]! *= gain;
  }
}

