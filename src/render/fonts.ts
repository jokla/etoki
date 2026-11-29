import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { basename, dirname, extname, join } from 'node:path';

/** The font every frame uses unless the theme names a font file. */
export const DEFAULT_FONT = 'Inter';

/** Font files a theme may name, by extension: their media type and CSS format. */
export const FONT_FILES: Record<string, { mime: string; format: string }> = {
  '.woff2': { mime: 'font/woff2', format: 'woff2' },
  '.woff': { mime: 'font/woff', format: 'woff' },
  '.ttf': { mime: 'font/ttf', format: 'truetype' },
};

/** The family name frames use for a theme's font file: its base name, reduced to letters, digits and dashes. */
export function fontFamilyOf(file: string): string {
  const name = basename(file, extname(file)).toLowerCase().replace(/[^a-z0-9-]+/g, '-').replace(/^-+|-+$/g, '');
  return `etoki-${name || 'font'}`;
}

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

/**
 * The `@font-face` rules for a project's theme font, embedded once into every SVG frame,
 * Snapshot and the Presentation: Inter by default, else the font file the theme names
 * (loadProject has checked it exists), under the family name frames use.
 */
export function projectFontFaceCss(project: { fontFile?: string }): string {
  if (project.fontFile === undefined) return interFontFaceCss();
  const type = FONT_FILES[extname(project.fontFile).toLowerCase()]!;
  const data = readFileSync(project.fontFile).toString('base64');
  return `@font-face{font-family:"${fontFamilyOf(project.fontFile)}";src:url(data:${type.mime};base64,${data}) format("${type.format}");}`;
}
