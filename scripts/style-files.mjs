// Copies what the Styles need into dist/styles/: the one or two weights of each font they use, and
// Tabler's outline icons with the words to find them by, as one JSON file. Etoki ships these instead
// of depending on the packages, which bring 60 MB more (every alphabet, weight and format).
import { cpSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { build } from 'esbuild';

const require = createRequire(import.meta.url);
const folderOf = (name) => dirname(require.resolve(`${name}/package.json`));

/** Copy the files to `to`. Returns the packages' folders, for the notices. */
export async function copyStyleFiles(root, to) {
  const { outputFiles } = await build({ absWorkingDir: root, entryPoints: ['src/styles/looks.ts'], bundle: true, format: 'esm', write: false, logLevel: 'warning' });
  const { SHIPPED_STYLES } = await import(`data:text/javascript;base64,${Buffer.from(outputFiles[0].contents).toString('base64')}`);
  mkdirSync(join(to, 'fonts'), { recursive: true });
  const folders = new Set();
  for (const { fonts } of Object.values(SHIPPED_STYLES)) {
    for (const [family, weight] of [fonts.body, fonts.heading]) {
      const folder = folderOf(`@fontsource/${family}`);
      folders.add(folder);
      cpSync(join(folder, 'files', `${family}-latin-${weight}-normal.woff2`), join(to, 'fonts', `${family}-${weight}.woff2`));
    }
  }
  const tabler = folderOf('@tabler/icons');
  folders.add(tabler);
  const read = (file) => JSON.parse(readFileSync(join(tabler, file), 'utf8'));
  const about = read('icons.json');
  // What is drawn with a line only: a few outlines hold a filled dot, which no Style could draw its own way.
  const icons = Object.entries(read('tabler-nodes-outline.json')).filter(([, nodes]) => nodes.every(([kind, { fill }]) => kind === 'path' && (fill === undefined || fill === 'none')));
  writeFileSync(
    join(to, 'icons.json'),
    JSON.stringify(Object.fromEntries(icons.map(([name, nodes]) => [name, { paths: nodes.map(([, { d }]) => d), words: (about[name]?.tags ?? []).map(String).join(' ').toLowerCase() }]))),
  );
  return [...folders];
}
