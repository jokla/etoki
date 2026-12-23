/** Reads the files that Styles need from the package: fonts and icons, which the build puts into dist/styles (scripts/style-files.mjs). */
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { ShippedFont } from './looks.ts';

/** Next to the bundled CLI, or in a checkout's dist from the source. */
function stylesDir(): string {
  const found = ['./styles', '../../dist/styles'].map((path) => fileURLToPath(new URL(path, import.meta.url))).find((dir) => existsSync(join(dir, 'icons.json')));
  if (found === undefined) throw new Error("the Styles' fonts and icons are not built; in a checkout of Etoki, run \"npm run build\"");
  return found;
}

/** The file of a font that comes with Etoki. */
export const shippedFontFile = ([family, weight]: ShippedFont): string => join(stylesDir(), 'fonts', `${family}-${weight}.woff2`);

export interface TablerIcon {
  paths: string[];
  /** Words it is found by. */
  words: string;
}

let icons: Record<string, TablerIcon> | undefined;
/** Tabler's outline icons by their names there. */
export const tablerIcons = (): Record<string, TablerIcon> => (icons ??= JSON.parse(readFileSync(join(stylesDir(), 'icons.json'), 'utf8')) as Record<string, TablerIcon>);
