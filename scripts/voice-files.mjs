// Copies the voice engine into dist/voice/, laid out as in node_modules. Etoki ships these
// files instead of depending on their packages, which bring 600 MB that only Node would use
// (onnxruntime-node, sharp), while the voice runs in the browser (ADR 0008).
import { cpSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';

/** What the voice page and its worker load of each package. */
const FILES = {
  '@met4citizen/headtts': ['modules/headtts.mjs', 'modules/worker-tts.mjs', 'modules/language.mjs', 'modules/language-en-us.mjs', 'modules/utils.mjs', 'dictionaries/en-us.txt'],
  '@huggingface/transformers': ['dist/transformers.min.js'],
  'onnxruntime-web': ['dist/ort-wasm-simd-threaded.asyncify.mjs', 'dist/ort-wasm-simd-threaded.asyncify.wasm'],
};

/** The folder of an installed npm package, found from its main module (not every package exports package.json). */
function packageDir(name, from) {
  let dir = dirname(createRequire(from).resolve(name));
  while (!existsSync(join(dir, 'package.json')) || JSON.parse(readFileSync(join(dir, 'package.json'), 'utf8')).name !== name) {
    const parent = dirname(dir);
    if (parent === dir) throw new Error(`cannot find the installed package ${name}`);
    dir = parent;
  }
  return dir;
}

/** Copy the files to `to`, with engine.json naming their versions. Returns the packages' folders, for the notices. */
export function copyVoiceFiles(to) {
  const transformers = packageDir('@huggingface/transformers', import.meta.url);
  const folders = {
    '@met4citizen/headtts': packageDir('@met4citizen/headtts', import.meta.url),
    '@huggingface/transformers': transformers,
    // The one transformers.js depends on, not whichever is on top.
    'onnxruntime-web': packageDir('onnxruntime-web', join(transformers, 'package.json')),
  };
  const versions = {};
  for (const [name, folder] of Object.entries(folders)) {
    versions[name] = JSON.parse(readFileSync(join(folder, 'package.json'), 'utf8')).version;
    for (const file of FILES[name]) {
      mkdirSync(dirname(join(to, name, file)), { recursive: true });
      cpSync(join(folder, file), join(to, name, file));
    }
  }
  writeFileSync(join(to, 'engine.json'), `${JSON.stringify(versions, null, 2)}\n`);
  return Object.values(folders);
}
