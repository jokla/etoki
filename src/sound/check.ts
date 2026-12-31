/** Checks a project's finished sound by measuring it: `etoki check --sound`. Its limits come from the same tracks as those in `lint.ts`. */
import type { Project } from '../project/load.ts';
import { VOICE_LOUDNESS } from '../render/mix.ts';
import type { PreparedVoice } from '../voice/prepare.ts';
import { butterworth, filter, fourier, highest, limit, loudness, mixInto, RATE, samplesIn, silence, toDb, truePeaks, type Stereo } from './dsp.ts';
import { rawBed, bedLibrary, makeSound } from './make.ts';
import type { Findings } from './lint.ts';
import type { Span } from './plan.ts';

export interface SoundReport extends Findings {
  /** What was measured, a line each. */
  measured: string[];
}

/**
 * How far the voice has to be above the Bed (dB), and how low the Bed's centre may be (hertz). Both are a little beyond the
 * furthest of the Scores that were approved by ear: 11 dB, and 139 Hz.
 */
const CLEAR = 10;
const DARK = 120;

export async function checkSound(project: Project, voice: PreparedVoice | undefined, log?: (line: string) => void): Promise<SoundReport> {
  const problems: string[] = [];
  const advice: string[] = [];
  const measured: string[] = [];
  const made = await makeSound(project, { voice, log });
  if (made === undefined) return { problems, advice, measured: [project.sound === undefined ? 'etoki.yaml asks for no sound' : 'there is nothing to hear'] };
  const mix = silence(samplesIn(project.timeline.duration));
  for (const sound of Object.values(made) as Stereo[]) mixInto(mix, sound);
  limit(mix);

  const whole = loudness(mix);
  const peak = toDb(highest(truePeaks(mix)));
  measured.push(`Loudness of the whole: ${whole?.toFixed(1) ?? '-'} LUFS, true peak ${peak.toFixed(1)} dBTP`);
  if (peak > -0.95) problems.push(`the sound's true peak is ${peak.toFixed(2)} dBTP, over -1; this is a mistake in Etoki, please report it`);
  if (made.voice !== undefined && whole !== undefined && Math.abs(whole - VOICE_LOUDNESS) > 1) advice.push(`the whole is at ${whole.toFixed(1)} LUFS instead of ${VOICE_LOUDNESS} ± 1; the Bed or the Sound effects take too large a part in it`);

  const { bed: source, effects } = project.sound!;
  if (source !== undefined && made.bed !== undefined) {
    const { shown, plan } = source;
    const bed = made.bed;
    const last = levelIn(bed, project.timeline.duration - 0.3, project.timeline.duration);
    if (last > -80) problems.push(`${shown}: the Bed is still heard (${last.toFixed(0)} dBFS) when the explainer ends; this is a mistake in Etoki, please report it`);
    for (const { start, end } of plan.silences) {
      // It dies away for the first part of a silence, and comes back just before the next word.
      const level = end - start > 0.9 ? levelIn(bed, start + 0.65, end - 0.15) : -Infinity;
      if (level > -45) problems.push(`${shown}: the Bed is heard (${level.toFixed(0)} dBFS) in the silence at ${start.toFixed(1)} s; this is a mistake in Etoki, please report it`);
    }
    if (made.voice !== undefined) {
      const above = voiceAbove(made.voice, bed, plan.speech);
      if (above !== undefined) {
        measured.push(`Voice over the Bed where speech is understood (1 to 4 kHz): ${above.toFixed(1)} dB`);
        if (above < CLEAR) advice.push(`${shown}: the voice is only ${above.toFixed(1)} dB above the Bed between 1 and 4 kHz, and ${CLEAR} dB keep the words clear; lower "loudness" or the level of the bright instruments, or give them a "lowpass"`);
      }
    }
    // The Bed by itself, for what the mix does to it is not the Score's.
    const alone = await rawBed(source, Math.min(60, project.timeline.duration), await bedLibrary(source, log));
    const together = correlation(alone);
    if (together < 0.3) advice.push(`${shown}: much of the Bed cancels out on a device with one speaker (correlation ${together.toFixed(2)}, wanted 0.3 or more); give the widest instrument a "width" of 0.7 or less`);
    const centre = centroid(alone);
    measured.push(`Bed: centre of its spectrum ${centre.toFixed(0)} Hz, left and right alike by ${together.toFixed(2)}`);
    if (centre < DARK && source.score?.instruments.some((i) => i.role !== 'percussion') !== false) advice.push(`${shown}: most of the Bed is so low (centre at ${centre.toFixed(0)} Hz) that a tablet or laptop hardly plays it; add something higher, or raise a part by an octave`);
  }
  if (effects.length > 0) {
    const clear = effects.filter((e) => e.clear).length;
    measured.push(`Sound effects: ${effects.length}, of which ${clear} begin between two words or where no one speaks; the others begin during a word, because words follow each other without a gap there`);
  }
  return { problems, advice, measured };
}

/** The level of [from, to) seconds, in dBFS. */
export function levelIn([left, right]: Stereo, from: number, to: number): number {
  const [a, b] = [Math.max(0, samplesIn(from)), Math.min(left.length, samplesIn(to))];
  let sum = 0;
  for (let i = a; i < b; i++) sum += left[i]! ** 2 + right[i]! ** 2;
  return toDb(Math.sqrt(sum / (2 * Math.max(1, b - a))));
}

/** 1 for the same on both sides, 0 for unrelated sides, -1 for sides that cancel. */
export function correlation([left, right]: Stereo): number {
  let [l, r, both] = [0, 0, 0];
  for (let i = 0; i < left.length; i++) {
    l += left[i]! ** 2;
    r += right[i]! ** 2;
    both += left[i]! * right[i]!;
  }
  return l > 0 && r > 0 ? both / Math.sqrt(l * r) : 1;
}

const middle = ([left, right]: Stereo): Float64Array => Float64Array.from(left, (x, i) => (x + right[i]!) / 2);

/** The mean frequency of a sound, by its power. */
export function centroid(sound: Stereo): number {
  const size = 4096;
  const transform = fourier(size);
  const signal = middle(sound);
  let [weighted, total] = [0, 0];
  for (let at = 0; at + size <= signal.length; at += size / 2) {
    const re = signal.slice(at, at + size).map((x, i) => x * (0.5 - 0.5 * Math.cos((2 * Math.PI * i) / (size - 1))));
    const im = new Float64Array(size);
    transform(re, im);
    for (let k = 1; k < size / 2; k++) {
      const power = re[k]! ** 2 + im[k]! ** 2;
      weighted += ((k * RATE) / size) * power;
      total += power;
    }
  }
  return total > 0 ? weighted / total : 0;
}

/** By how many dB the voice is above the Bed between 1 and 4 kHz, on average over what is spoken; undefined when nothing is. */
export function voiceAbove(voice: Stereo, bed: Stereo, speech: readonly Span[]): number | undefined {
  const band = [...butterworth('high', 4, 1000), ...butterworth('low', 4, 4000)];
  const [spoken, under] = [filter(middle(voice), band), filter(middle(bed), band)];
  const [long, step] = [samplesIn(0.4), samplesIn(0.2)];
  const power = (signal: Float64Array, at: number) => {
    let sum = 0;
    for (let i = at; i < Math.min(at + long, signal.length); i++) sum += signal[i]! ** 2;
    return sum / long;
  };
  const ratios: number[] = [];
  for (const { start, end } of speech) {
    for (let at = samplesIn(start); at + long <= samplesIn(end); at += step) {
      const words = power(spoken, at);
      if (words > 1e-6) ratios.push(10 * Math.log10(words / Math.max(power(under, at), 1e-12)));
    }
  }
  return ratios.length > 0 ? ratios.reduce((sum, r) => sum + r, 0) / ratios.length : undefined;
}
