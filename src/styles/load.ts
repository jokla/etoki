/** Loads the Style a project names in `theme.style`: one Etoki ships, or a file of the project's own that changes one. */
import { existsSync, readFileSync } from 'node:fs';
import { dirname, extname, relative, resolve } from 'node:path';
import { YAMLParseError, parse as parseYaml } from 'yaml';
import { z } from 'zod';
import { closest } from '../project/closest.ts';
import type { ThemeSettings } from '../project/settings.ts';
import { apart, contrast, longHex, spread } from './colour.ts';
import { lettersOf } from './font.ts';
import { STYLE_NAMES, TONES, type Look, type StyleName } from './look.ts';
import { SHIPPED_STYLES, surfaceOn, type ShippedFont } from './looks.ts';
import { tonesOfInks } from './materials/overprint.ts';
import { shippedFontFile } from './shipped.ts';
import type { Style } from './style.ts';

const colour = z.string().regex(/^#([0-9a-fA-F]{3}|[0-9a-fA-F]{6})$/, { error: 'expected a hex colour such as "#2457d6"' }).transform((given) => longHex(given.toLowerCase()));
const share = (error: string) => z.number({ error }).min(0.5, { error }).max(2, { error });

/** What a style file may say. Everything it leaves out comes from the Style it extends. */
const StyleFileSchema = z
  .object({
    extends: z.enum(STYLE_NAMES, { error: `name the Style it starts from: ${STYLE_NAMES.join(', ')}` }),
    paper: colour.optional(),
    ink: colour.optional(),
    accent: colour.optional(),
    surface: colour.optional(),
    warning: colour.optional(),
    caption: colour.optional(),
    tones: z.array(colour, { error: `give ${TONES} colours` }).length(TONES, { error: `give ${TONES} colours: what nodes and items number as tone 1 to ${TONES}` }).optional(),
    inks: z.array(colour, { error: 'give 3 colours' }).length(3, { error: 'give 3 colours: the tones are each alone, and two mixed' }).optional(),
    caps: z.boolean().optional(),
    fonts: z
      .object({
        /** A font file next to the style file, or the name of a Style whose font to take. */
        body: z.string().min(1).optional(),
        heading: z.string().min(1).optional(),
        size: share('must be between 0.5 and 2 (1 draws the font at its own size)').optional(),
        headingSize: share('must be between 0.5 and 2 (1 draws the font at its own size)').optional(),
      })
      .strict()
      .optional(),
  })
  .catchall(z.unknown());

/** A Style as loaded: what goes into the Scene but for its letters, which depend on what is written. */
export interface LoadedStyle {
  look: Look;
  products: Style['products'];
  /** The files of its two fonts. */
  fonts: { body: string; heading: string };
  /** The files of the project's own that it is made from: its style file and the fonts that names. */
  files: string[];
  /** What would make it easier to read. */
  advice: string[];
}

export interface StyleSource {
  root: string;
  /** The `theme` of the settings, and which of its fields the author wrote. */
  theme: ThemeSettings;
  given: ReadonlySet<string>;
  /** The font file that `theme.font` names. */
  fontFile: string | undefined;
  /** Of the project's Plugins, by name: how to check what a style file says to them. */
  plugins: ReadonlyMap<string, z.ZodType | undefined>;
  /** Font files that a style may name, by extension. */
  fontKinds: readonly string[];
}

const isShipped = (name: string): name is StyleName => (STYLE_NAMES as readonly string[]).includes(name);

/** The Style of a project, or undefined with the reasons in `problems`. Call it only when `theme.style` is set. */
export function loadStyle({ root, theme, given, fontFile, plugins, fontKinds }: StyleSource, problems: string[]): LoadedStyle | undefined {
  const name = theme.style!;
  const before = problems.length;
  let file: string | undefined;
  let look: Look;
  let fonts: LoadedStyle['fonts'];
  let ownFonts: string[] = [];
  const files = (style: StyleName, slot: 'body' | 'heading' = 'body') => shippedFontFile(SHIPPED_STYLES[style].fonts[slot]);
  if (isShipped(name)) {
    look = SHIPPED_STYLES[name].look;
    fonts = { body: files(name), heading: files(name, 'heading') };
  } else {
    if (!/\.ya?ml$/i.test(name)) {
      const near = closest(name.toLowerCase(), STYLE_NAMES);
      problems.push(`etoki.yaml: theme.style: there is no Style "${name}"; ${near !== undefined ? `did you mean "${near}"?` : `choose one of ${STYLE_NAMES.join(', ')}, or name a style file of your own, such as "styles/brand.yaml"`}`);
      return undefined;
    }
    file = resolve(root, name);
    if (!existsSync(file)) {
      problems.push(`etoki.yaml: theme.style: style file "${name}" not found (looked for ${relative(root, file)} in the project folder)`);
      return undefined;
    }
    const read = readStyleFile(file, relative(root, file), plugins, fontKinds, problems);
    if (read === undefined) return undefined;
    look = read.look;
    ownFonts = read.ownFonts;
    fonts = { body: read.fonts.body ?? files(look.base), heading: read.fonts.heading ?? files(look.base, 'heading') };
  }

  // What etoki.yaml says itself comes before the Style.
  const own = (key: 'background' | 'ink' | 'surface' | 'accent' | 'warning' | 'caption') => (given.has(key) ? longHex(theme[key].toLowerCase()) : undefined);
  look = withColours(look, { paper: own('background'), ink: own('ink'), surface: own('surface'), accent: own('accent'), warning: own('warning'), caption: own('caption') });
  if (given.has('font')) {
    const inter = (weight: number): ShippedFont => ['inter', weight];
    fonts = fontFile !== undefined ? { body: fontFile, heading: fontFile } : { body: shippedFontFile(inter(400)), heading: shippedFontFile(inter(700)) };
    look = { ...look, size: 1, headingSize: 1 };
  }
  for (const font of new Set(Object.values(fonts))) {
    try {
      lettersOf(readFileSync(font), 'a');
    } catch (error) {
      problems.push(`${relative(root, font)}: cannot read this font: ${error instanceof Error ? error.message : String(error)}`);
    }
  }
  if (problems.length > before) return undefined;
  const where = file !== undefined ? relative(root, file) : 'etoki.yaml: theme';
  return { look, products: theme.products ?? 'styled', fonts, files: file === undefined ? [] : [file, ...new Set(ownFonts)], advice: hardToRead(look).map((advice) => `${where}: ${advice}`) };
}

type Colours = Partial<Record<'paper' | 'ink' | 'surface' | 'accent' | 'warning' | 'caption', string | undefined>>;

/** A Look with some colours changed, and those that follow from them. */
function withColours(look: Look, { paper = look.paper, ink = look.ink, accent = look.accent, warning = look.warning, surface, caption }: Colours): Look {
  return {
    ...look,
    paper,
    ink,
    accent,
    warning,
    surface: surface ?? (paper === look.paper ? look.surface : surfaceOn(paper, look.base)),
    caption: caption ?? (ink === look.ink ? look.caption : ink),
  };
}

function readStyleFile(file: string, shown: string, plugins: StyleSource['plugins'], fontKinds: readonly string[], problems: string[]): { look: Look; fonts: { body?: string; heading?: string }; ownFonts: string[] } | undefined {
  const before = problems.length;
  let data: unknown;
  try {
    data = parseYaml(readFileSync(file, 'utf8'));
  } catch (error) {
    if (!(error instanceof YAMLParseError)) throw error;
    problems.push(`${shown}: YAML syntax: ${error.message}`);
    return undefined;
  }
  const parsed = StyleFileSchema.safeParse(data);
  const report = (issues: readonly z.core.$ZodIssue[], at: readonly string[] = []) => {
    for (const issue of issues) problems.push(`${shown}: ${[...at, ...issue.path.map(String)].join('.') || '(top level)'}: ${issue.message}`);
  };
  if (!parsed.success) {
    report(parsed.error.issues);
    return undefined;
  }
  const { extends: base, paper, ink, accent, surface, warning, caption, tones, inks, caps, fonts = {}, ...others } = parsed.data;
  const from = SHIPPED_STYLES[base].look;

  // What else is there is for a Plugin, or a mistake.
  const own = Object.keys(StyleFileSchema.shape);
  const said: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(others)) {
    const schema = plugins.get(key);
    if (schema !== undefined) {
      const block = schema.safeParse(value);
      if (block.success) said[key] = block.data;
      else report(block.error.issues, [key]);
      continue;
    }
    const near = closest(key, [...own, ...plugins.keys()]);
    problems.push(`${shown}: ${key}: ${plugins.has(key) ? `the Plugin "${key}" takes nothing from a Style` : `a style file has no such field; ${near !== undefined ? `did you mean "${near}"?` : `it may have ${own.join(', ')}, and a block for a Plugin under its name`}`}`);
  }
  if (from.inks === undefined && inks !== undefined) problems.push(`${shown}: inks: ${base} does not mix its tones from inks; give "tones" instead (${TONES} colours)`);
  if (from.inks !== undefined && tones !== undefined) problems.push(`${shown}: tones: ${base} mixes its tones from three inks; give "inks" instead`);

  const files: { body?: string; heading?: string } = {};
  const ownFonts: string[] = [];
  for (const slot of ['body', 'heading'] as const) {
    const wanted = fonts[slot];
    if (wanted === undefined) continue;
    if (isShipped(wanted)) {
      files[slot] = shippedFontFile(SHIPPED_STYLES[wanted].fonts[slot]);
      continue;
    }
    const font = resolve(dirname(file), wanted);
    if (!fontKinds.includes(extname(font).toLowerCase())) problems.push(`${shown}: fonts.${slot}: "${wanted}" is neither a font file (${fontKinds.join(', ')}) nor a Style whose font to take (${STYLE_NAMES.join(', ')})`);
    else if (!existsSync(font)) problems.push(`${shown}: fonts.${slot}: font file "${wanted}" not found (looked for it next to the style file)`);
    else ownFonts.push((files[slot] = font));
  }
  if (problems.length > before) return undefined;

  // A font drawn larger or smaller is so because of its own letters, so another one is drawn at its own size.
  const sizeOf = (slot: 'body' | 'heading', key: 'size' | 'headingSize') => fonts[key] ?? (fonts[slot] === undefined ? from[key] : isShipped(fonts[slot]) ? SHIPPED_STYLES[fonts[slot]].look[key] : 1);
  const { caps: capsBefore, ...rest } = withColours(from, { paper, ink, accent, surface, warning, caption });
  const look: Look = {
    ...rest,
    ...((caps ?? capsBefore) === true ? { caps: true } : {}),
    tones: tones ?? (inks !== undefined ? tonesOfInks(inks) : from.tones),
    ...(inks !== undefined ? { inks } : {}),
    size: sizeOf('body', 'size'),
    headingSize: sizeOf('heading', 'headingSize'),
    ...(Object.keys(said).length > 0 ? { plugins: said } : {}),
  };
  return { look, fonts: files, ownFonts };
}

/** Less than this between two tones, and some viewers take one for the other. */
const CLEAR_STEP = 0.05;

/** What is hard to see in the colours of a Style, with colours that are not. */
export function hardToRead(look: Look): string[] {
  const advice: string[] = [];
  const read = contrast(look.ink, look.paper);
  if (read < 4.5) advice.push(`ink ${look.ink} is hard to read on paper ${look.paper} (contrast ${read.toFixed(1)}, where 4.5 is the least for text); make one darker or the other lighter`);
  if (apart(look.tones) < CLEAR_STEP) {
    const pair = look.tones.flatMap((a, i) => look.tones.slice(i + 1).map((b, j) => ({ i: i + 1, j: i + j + 2, by: apart([a, b]) }))).reduce((a, b) => (b.by < a.by ? b : a));
    const fix = look.inks !== undefined ? 'choose inks that differ more in lightness' : `these are close to yours and can: tones: [${spread(look.tones, look.paper).map((tone) => `"${tone}"`).join(', ')}]`;
    advice.push(`tones ${pair.i} and ${pair.j} look alike to a colour-blind viewer (one in twelve men), so they cannot tell apart what they stand for; ${fix}`);
  }
  return advice;
}

/** The letters that texts are measured with: what is written in them, and plain English for what is computed, such as times. */
export function measureLetters({ body, heading }: LoadedStyle['fonts'], written: string): Style['letters'] {
  const all = new Set(`${Array.from({ length: 95 }, (_, i) => String.fromCharCode(32 + i)).join('')}·–—’“”…${written}${written.toUpperCase()}`);
  // Control characters have no width and are not text.
  const letters = [...all].filter((letter) => letter >= ' ').sort();
  return { body: lettersOf(readFileSync(body), letters), heading: lettersOf(readFileSync(heading), letters) };
}
