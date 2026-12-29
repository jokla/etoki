import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { basename, dirname, extname, join } from 'node:path';
import { MONO_FONT } from '../display/list.ts';
import type { Scene } from '../frame/scene.ts';
import type { LoadedStyle } from '../styles/load.ts';
import { shippedFontFile } from '../styles/shipped.ts';
import { styleFamily } from '../styles/style.ts';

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

/** Absolute path to a shipped Inter Latin WOFF2 file for the given weight. */
export function interFontFile(weight: 400 | 600): string {
  const require = createRequire(import.meta.url);
  const files = join(dirname(require.resolve('@fontsource/inter/package.json')), 'files');
  return join(files, `inter-latin-${weight}-normal.woff2`);
}

/**
 * `@font-face` rules for Inter (OFL) as data URIs. An SVG drawn as an image cannot
 * fetch anything, so fonts are embedded; this is built once per render and passed to
 * every frame.
 */
export function interFontFaceCss(): string {
  return ([400, 600] as const)
    .map((weight) => {
      const data = readFileSync(interFontFile(weight)).toString('base64');
      return `@font-face{font-family:Inter;font-weight:${weight};src:url(data:font/woff2;base64,${data}) format("woff2");}`;
    })
    .join('');
}

/** Absolute path to a shipped JetBrains Mono Latin WOFF2 file for the given weight. */
export function monoFontFile(weight: 400 | 700): string {
  return shippedFontFile(['jetbrains-mono', weight]);
}

/**
 * `@font-face` rules for embedded JetBrains Mono (400 and 700, with 700 mapped to font-weight 600
 * so `Text.fontWeight: 600` selects bold monospace) as data URIs.
 */
export function monoFontFaceCss(): string {
  return ([
    [400, 400],
    [600, 700],
  ] as const)
    .map(([cssWeight, fileWeight]) => {
      const data = readFileSync(monoFontFile(fileWeight)).toString('base64');
      return `@font-face{font-family:${MONO_FONT};font-weight:${cssWeight};src:url(data:font/woff2;base64,${data}) format("woff2");}`;
    })
    .join('');
}

/**
 * The `@font-face` rules for a project's theme font, embedded once into every SVG frame,
 * Snapshot and the Presentation: Inter by default, else the font file the theme names
 * (loadProject has checked it exists), under the family name frames use. With a Style, its two
 * fonts, as the weights 400 and 600 of one family. Appends embedded JetBrains Mono only when
 * the Scene carries loaded source files (`Scene.sources`).
 */
export function projectFontFaceCss(project: { fontFile?: string; style?: Pick<LoadedStyle, 'look' | 'fonts'>; scene?: Pick<Scene, 'sources'> }): string {
  const mono = project.scene?.sources !== undefined && Object.keys(project.scene.sources).length > 0 ? monoFontFaceCss() : '';
  if (project.style !== undefined) {
    const { look, fonts } = project.style;
    return ([[400, fonts.body], [600, fonts.heading]] as const).map(([weight, file]) => `@font-face{font-family:${styleFamily(look)};font-weight:${weight};${source(file)}}`).join('') + mono;
  }
  if (project.fontFile === undefined) return interFontFaceCss() + mono;
  return `@font-face{font-family:"${fontFamilyOf(project.fontFile)}";${source(project.fontFile)}}` + mono;
}

function source(file: string): string {
  const type = FONT_FILES[extname(file).toLowerCase()]!;
  return `src:url(data:${type.mime};base64,${readFileSync(file).toString('base64')}) format("${type.format}");`;
}
