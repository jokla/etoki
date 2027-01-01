// Writes the WAV files in sounds/: small bells for the signature, wooden bars for the others. Calculated here, so nobody else has a right to them.
//   node examples/brand-plugin/make-sounds.mjs
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';

const RATE = 48000;
const [D2, D3, A3, B3, E4, A4, D5, E5, FIS5, A5] = [73.42, 146.83, 220, 246.94, 329.63, 440, 587.33, 659.26, 739.99, 880];
/** What a tuned bar rings at, against its note: [times, level, seconds until it is a third as loud]. */
const BAR = [[1, 1, 0.3], [2, 0.12, 0.2], [3.98, 0.3, 0.08], [9.7, 0.1, 0.025]];
/** And a small bell: two that are not quite in tune with each other, so that it shimmers. */
const BELL = [[0.9985, 0.6, 0.9], [1.0015, 0.6, 0.9], [2.001, 0.35, 0.5], [3.01, 0.16, 0.3], [5.43, 0.1, 0.12]];
/** A low, warm note that comes up under the last one. */
const WARM = [[1, 1, 0.9], [2, 0.5, 0.7], [3, 0.16, 0.4]];

/** `notes`: [hertz, start in seconds, level, what rings, seconds until it is there]. */
function make(name, seconds, notes) {
  const samples = new Float64Array(Math.round(seconds * RATE));
  for (const [hertz, start, level, ring = BAR, attack = 0.002] of notes) {
    for (let i = Math.round(start * RATE); i < samples.length; i++) {
      const t = i / RATE - start;
      for (const [times, loud, decay] of ring) samples[i] += level * loud * Math.exp(-t / decay) * Math.sin(2 * Math.PI * hertz * times * t) * Math.min(1, t / attack);
    }
  }
  const most = samples.reduce((m, x) => Math.max(m, Math.abs(x)), 0);
  const wav = Buffer.alloc(44 + samples.length * 2);
  wav.write('RIFF', 0, 'latin1');
  wav.writeUInt32LE(wav.length - 8, 4);
  wav.write('WAVEfmt ', 8, 'latin1');
  for (const [at, value] of [[20, 1], [22, 1], [32, 2], [34, 16]]) wav.writeUInt16LE(value, at);
  for (const [at, value] of [[16, 16], [24, RATE], [28, RATE * 2], [40, samples.length * 2]]) wav.writeUInt32LE(value, at);
  wav.write('data', 36, 'latin1');
  samples.forEach((x, i) => wav.writeInt16LE(Math.round((x / most) * 0.7 * Math.min(1, (samples.length - i) / (samples.length > RATE * 2 ? 28800 : 2400)) * 32767), 44 + i * 2));
  writeFileSync(join(import.meta.dirname, 'sounds', `${name}.wav`), wav);
}

// Each of the first three lands with a parcel of the logo, and the last one with the name (logo.ts).
make('signature', 3, [
  [A4, 0, 0.7, BELL], [E5, 0.18, 0.75, BELL], [D5, 0.36, 0.7, BELL],
  [FIS5, 0.66, 0.9, BELL], [A5, 0.68, 0.35, BELL], [D5, 0.67, 0.4, BELL], [A3, 0.66, 0.35, WARM, 0.05], [D3, 0.66, 0.6, WARM, 0.05], [D2, 0.66, 0.6, WARM, 0.06],
]);
make('chime', 0.95, [[D5, 0, 0.8], [FIS5, 0.09, 0.9], [A5, 0.18, 0.8]]);
make('low-chime', 0.8, [[E4, 0, 0.9], [B3, 0.13, 1]]);
