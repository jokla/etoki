// Writes ../sounds/door-bell.wav, the explainer's own Sound effect: two struck bars, calculated here, so nobody else has a right to them.
//   node examples/sound-tour/clips/door-bell.mjs
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';

const RATE = 48000;
/** What a struck bar rings at, against its note: [times, level, seconds until it is a third as loud]. */
const BAR = [[1, 1, 0.55], [2.76, 0.28, 0.22], [5.4, 0.12, 0.08]];
const samples = new Float64Array(1.9 * RATE);
for (const [hertz, start] of [[659.26, 0], [523.25, 0.5]]) {
  for (let i = Math.round(start * RATE); i < samples.length; i++) {
    const t = i / RATE - start;
    for (const [times, level, decay] of BAR) samples[i] += level * Math.exp(-t / decay) * Math.sin(2 * Math.PI * hertz * times * t) * Math.min(1, t / 0.002);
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
samples.forEach((x, i) => wav.writeInt16LE(Math.round((x / most) * 0.7 * Math.min(1, (samples.length - i) / 14400) * 32767), 44 + i * 2));
writeFileSync(join(import.meta.dirname, '../sounds/door-bell.wav'), wav);
