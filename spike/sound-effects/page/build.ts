/** Builds out/sound-effects/listen.html, the blind test: `node … build.mjs` from the repository's root. Only the first run needs the network, for the recordings. */
import { createHash } from 'node:crypto';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { build } from 'esbuild';
import { SOUND_EFFECTS, soundEffect } from '../../../src/sound/effects.ts';
import { gainTo } from '../../../src/sound/loudness.ts';
import { fetchRecordings, HEARD } from '../recordings.ts';
import { scenes } from '../scenes.ts';
import { gain, peak } from '../measure.ts';
import { toPcm16 } from '../wav.ts';
import { SOLO, type Data } from './data.ts';
import { sha256 } from './sha256.ts';

const root = process.cwd(), here = join(root, 'spike/sound-effects/page'), out = join(root, 'out/sound-effects'), folder = join(out, 'recordings');
await fetchRecordings(folder, HEARD);
const base64 = (x: Int16Array) => Buffer.from(x.buffer, x.byteOffset, x.byteLength).toString('base64');
const hash = (name: (typeof SOUND_EFFECTS)[number], take: number) => {
  const { sides } = soundEffect(name, take), bytes = Buffer.concat(sides.map((x) => Buffer.from(x.buffer))), sum = createHash('sha256').update(bytes).digest('hex');
  if (sha256(bytes) !== sum) throw new Error('The page would add up its sounds wrongly');
  return sum;
};
const data: Data = {
  node: Object.fromEntries(SOUND_EFFECTS.map((name) => [name, [0, 1, 2].map((take) => hash(name, take))])) as Data['node'],
  scenes: scenes(root, folder).map(({ effect, words, nth, at, level, speech, sounds }) => ({
    effect, words, nth, at, level, speech: base64(Int16Array.from(speech[0], (v) => Math.round(v * 32767))),
    recordings: sounds.filter((s) => !s.made).map(({ name, from, hit, sound }) => {
      const even = gain(sound, gainTo(sound, SOLO));
      if (peak(even) > 1) throw new Error(`${name} is too loud`);
      return { name, from, hit, sound: base64(toPcm16(even)) };
    }),
  })),
};
const bundle = await build({ entryPoints: [join(here, 'page.ts')], bundle: true, write: false, format: 'iife', target: 'safari16', minify: true, legalComments: 'none' });
const page = readFileSync(join(here, 'page.html'), 'utf8').replace('@@data@@', () => JSON.stringify(data)).replace('@@script@@', () => bundle.outputFiles[0]!.text.replaceAll('</script', '<\\/script'));
mkdirSync(out, { recursive: true });
writeFileSync(join(out, 'listen.html'), page);
console.log(`out/sound-effects/listen.html, ${(page.length / 1e6).toFixed(1)} MB`, data.node);
