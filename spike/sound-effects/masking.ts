/**
 * How much of the speech stays audible while an effect sounds: 1 is all of it, 0 none. After the Speech Intelligibility
 * Index (ANSI S3.5): in every band of hearing, speech counts fully when it is 15 dB above what covers it and not at all
 * when it is 15 dB below, and the bands that carry most of what we understand weigh most. An estimate, not a listener.
 */
import { BANDS, inBands, spectrum } from './measure.ts';
import { RATE, type Stereo } from './wav.ts';

const FRAME = 1024, HOP = 480;
const middle = BANDS.slice(0, -1).map((b, i) => Math.sqrt(b * BANDS[i + 1]!));
const weight = middle.map((f) => (f < 300 || f > 7000 ? 0.25 : f < 800 || f > 5000 ? 0.7 : 1)), all = weight.reduce((a, b) => a + b, 0);

export function audible(speech: Stereo, effect: Stereo): { mean: number; worst: number } {
  const n = Math.min(speech[0].length, effect[0].length), frames: { speech: Float64Array; effect: Float64Array; loud: number; heard: number }[] = [];
  const levels = (s: Stereo, at: number) => { const [a, b] = s.map((x) => inBands(spectrum(x, at, FRAME), FRAME)) as [Float64Array, Float64Array]; return a.map((v, i) => v + b[i]!); };
  const total = (x: Float64Array) => x.reduce((a, b) => a + b, 0);
  for (let at = 0; at + FRAME < n; at += HOP) { const s = levels(speech, at), e = levels(effect, at); frames.push({ speech: s, effect: e, loud: total(s), heard: total(e) }); }
  const loud = Math.max(...frames.map((f) => f.loud)), heard = Math.max(...frames.map((f) => f.heard));
  // Only where somebody speaks and the effect is within 30 dB of its loudest.
  const both = frames.filter((f) => f.loud > loud / 1000 && f.heard > heard / 1000).map(({ speech: s, effect: e }) => {
    let sum = 0;
    for (let b = 0; b < s.length; b++) {
      let cover = 1e-12;
      // A loud band also covers its neighbours, those above it more than those below.
      for (let c = 0; c < e.length; c++) cover = Math.max(cover, e[c]! * 10 ** ((c <= b ? -10 : -25) * Math.abs(b - c) / 10));
      sum += weight[b]! * Math.max(0, Math.min(1, (10 * Math.log10(s[b]! / cover + 1e-12) + 15) / 30));
    }
    return sum / all;
  });
  if (both.length === 0) return { mean: 1, worst: 1 };
  const run = both.map((_, i) => { const part = both.slice(i, i + 10); return part.reduce((a, b) => a + b, 0) / part.length; });
  return { mean: both.reduce((a, b) => a + b, 0) / both.length, worst: Math.min(...run.slice(0, Math.max(1, both.length - 9))) };
}
