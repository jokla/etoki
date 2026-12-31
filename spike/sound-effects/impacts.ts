/** When something hit: node impacts.ts <file.wav> : short bursts of high-frequency energy and their level. */
import { RATE, readWav } from './wav.ts';

const s = readWav(process.argv[2]!), hop = 12;
const env: number[] = [];
for (let i = 2; i + hop < s[0].length; i += hop) {
  let e = 0;
  for (let k = i; k < i + hop; k++) for (const x of s) { const d = x[k]! - 2 * x[k - 1]! + x[k - 2]!; e += d * d; }
  env.push(10 * Math.log10(e / hop + 1e-12));
}
const top = Math.max(...env), found: string[] = [];
for (let i = 4; i < env.length; i++) {
  const before = Math.max(env[i - 2]!, env[i - 3]!, env[i - 4]!);
  if (env[i]! > top - 45 && env[i]! - before > 7 && env[i]! >= env[i - 1]!) { let k = i; while (env[k + 1]! > env[k]!) k++; found.push(`${((i * hop) / RATE * 1000).toFixed(2)} ms (${(env[k]! - top).toFixed(0)} dB, +${(env[k]! - before).toFixed(0)})`); i = k + 2; }
}
console.log(process.argv[2]!.split('/').pop(), found.join('  '));
