// Makes the files of the logo from its outlines (shapes.mjs) and its movement (movement.mjs):
//   node logo/src/build.mjs
// writes logo/*.svg, logo/sensui.glb, and src/presentation/favicon.ts, the only part of the logo that ships with Etoki.
import { writeFileSync } from 'node:fs';
import { glb } from './glb.mjs';
import { favicon, files } from './svg.mjs';

for (const [name, svg] of Object.entries(files)) writeFileSync(new URL(`../${name}`, import.meta.url), `${svg}\n`);
const solid = await glb();
writeFileSync(new URL('../sensui.glb', import.meta.url), solid);
writeFileSync(
  new URL('../../src/presentation/favicon.ts', import.meta.url),
  `// Made by logo/src/build.mjs; change the logo there.
/** Etoki's icon for the browser tab, inside the page: nothing is requested, and it works offline. */
export const FAVICON = \`<link rel="icon" type="image/svg+xml" href="data:image/svg+xml,${encodeURIComponent(favicon).replace(/'/g, '%27')}">\`;
`,
);
console.log(`${Object.keys(files).length} SVG files and sensui.glb (${(solid.length / 1024).toFixed(0)} KB) in logo/, and src/presentation/favicon.ts`);
