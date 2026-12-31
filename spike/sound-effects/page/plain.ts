/** What a few lines of plain synthesis give: a burst of noise, a swept filter, two sine tones. The test's own check: ears and speakers that cannot tell these from a recording cannot judge the rest. */
import { chance } from '../../../src/styles/chance.ts';
import type { SoundEffectName } from '../../../src/sound/effects.ts';

const RATE = 48000;
export function plain(name: SoundEffectName): { sound: [Float32Array, Float32Array]; hit: number } {
  const random = chance(`plain ${name}`), x = new Float32Array(Math.round({ pop: 0.16, switch: 0.12, success: 1.2, error: 0.8, tick: 0.06, transition: 0.6 }[name] * RATE));
  let low = 0, mid = 0;
  for (let i = 0; i < x.length; i++) {
    const t = i / RATE;
    if (name === 'switch') x[i] = (2 * random() - 1) * Math.exp(-t / 0.006) * 0.6 + Math.sin(2 * Math.PI * 1800 * t) * Math.exp(-t / 0.01) * 0.5;
    if (name === 'transition') {
      const up = Math.sin((Math.PI * t) / 0.6), g = 2 * Math.sin((Math.PI * (300 + 2200 * up)) / RATE);
      low += g * mid; mid += g * (2 * random() - 1 - low - 0.7 * mid);
      x[i] = mid * up * up;
    }
    if (name === 'pop') x[i] = Math.sin(2 * Math.PI * (260 * t + 360 * (t - (1 - Math.exp(-45 * t)) / 45))) * Math.exp(-38 * t) * Math.min(1, t / 0.003);
    if (name === 'tick') x[i] = (Math.sin(2 * Math.PI * 1900 * t) * Math.exp(-130 * t) + 0.4 * Math.sin(2 * Math.PI * 3100 * t) * Math.exp(-190 * t)) * Math.min(1, t / 0.001);
    if (name === 'error') for (const [at, hz] of [[0, 349.23], [0.17, 246.94]] as const) if (t >= at) x[i]! += Math.sin(2 * Math.PI * hz * (t - at)) * Math.min(1, (t - at) / 0.005) * Math.exp(-(t - at) / 0.18);
    if (name === 'success') for (const [at, hz] of [[0, 523.25], [0.13, 783.99]] as const) if (t >= at) x[i]! += Math.sin(2 * Math.PI * hz * (t - at)) * Math.min(1, (t - at) / 0.005) * Math.exp(-(t - at) / 0.22);
  }
  return { sound: [x, x.slice()], hit: name === 'transition' ? 0.3 : 0 };
}
