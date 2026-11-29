import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';

/**
 * `@font-face` rules for Inter (OFL) as data URIs. An SVG drawn as an image cannot
 * fetch anything, so fonts are embedded; this is built once per render and passed to
 * every frame.
 */
export function interFontFaceCss(): string {
  const require = createRequire(import.meta.url);
  const files = join(dirname(require.resolve('@fontsource/inter/package.json')), 'files');
  return ([400, 600] as const)
    .map((weight) => {
      const data = readFileSync(join(files, `inter-latin-${weight}-normal.woff2`)).toString('base64');
      return `@font-face{font-family:Inter;font-weight:${weight};src:url(data:font/woff2;base64,${data}) format("woff2");}`;
    })
    .join('');
}
