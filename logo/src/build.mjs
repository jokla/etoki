// Makes the files of the logo from its outlines (shapes.mjs):
//   node logo/src/build.mjs
// writes logo/*.svg, and src/presentation/favicon.ts, the only part of the logo that ships with Etoki.
import { writeFileSync } from 'node:fs';
import { favicon, files } from './svg.mjs';

for (const [name, svg] of Object.entries(files)) writeFileSync(new URL(`../${name}`, import.meta.url), `${svg}\n`);
writeFileSync(
  new URL('../../src/presentation/favicon.ts', import.meta.url),
  `// Made by logo/src/build.mjs; change the logo there.
/** Etoki's small icon for the browser tab, inside the page: nothing is requested, and it works offline. */
export const FAVICON = \`<link rel="icon" type="image/svg+xml" href="data:image/svg+xml,${encodeURIComponent(favicon).replace(/'/g, '%27')}">\`;
`,
);
console.log(`${Object.keys(files).length} SVG files in logo/, and src/presentation/favicon.ts`);
