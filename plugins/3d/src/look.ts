/** What Cues do to how a Part looks: the core's appear, hide, highlight and dim, and the Plugin's `colour` and `xray`. */
import { closest, seenOpacity, type DrawContext, type Theme } from 'etoki';
import { changeTo, mixNumbers, valueAt } from './change.ts';

export interface Look {
  /** 0..1, from appear, hide and dim. */
  opacity: number;
  /** 0..1, how far it is highlighted. */
  highlight: number;
  /** 0..1, how far it is see-through, showing what is inside and behind it. */
  xray: number;
  /**
   * The colour that covers the Part's own: red, green and blue (sRGB, 0..1), each times how far it
   * covers them, which is the fourth number. So a mix of two of these is what lies between them.
   */
  tint: Tint;
}

export type Tint = [number, number, number, number];

const OWN: Tint = [0, 0, 0, 0];

/** The colours a Cue can name: `own` (the Part's), those of the theme, and some that go well together. */
const THEME_COLOURS = ['accent', 'warning', 'ink', 'surface'] as const satisfies readonly (keyof Theme)[];
const COLOURS: Record<string, string> = {
  red: '#d93a2f',
  orange: '#ee7d1a',
  yellow: '#f2c21b',
  green: '#2e9e4f',
  teal: '#149a94',
  blue: '#2767d8',
  purple: '#7e4cc9',
  pink: '#e05a94',
  brown: '#8a5a34',
  white: '#ffffff',
  grey: '#8b929c',
  black: '#1b1d21',
};
const COLOUR_NAMES = ['own', ...THEME_COLOURS, ...Object.keys(COLOURS)];

export function lookOf({ state, cues, theme, time }: DrawContext<unknown>, part: string): Look {
  const core = state(part);
  const aimed = cues(part);
  const colours = aimed.filter((cue) => cue.action === 'colour').map((cue) => changeTo(cue, tintOf(cue.args[0]!, theme)));
  const xrays = aimed.filter((cue) => cue.action === 'xray').map((cue) => changeTo(cue, cue.args.includes('off') ? 0 : 1));
  return {
    opacity: seenOpacity(core),
    highlight: core.highlight,
    xray: valueAt(0, xrays, time, mixNumbers),
    tint: valueAt(OWN, colours, time, (a, b, p) => a.map((x, i) => mixNumbers(x, b[i]!, p)) as Tint),
  };
}

function tintOf(name: string, theme: Theme): Tint {
  if (name === 'own') return OWN;
  const hex = COLOURS[name] ?? theme[name as (typeof THEME_COLOURS)[number]];
  const long = hex.length === 4 ? hex.replace(/[^#]/g, '$&$&') : hex;
  return [...[1, 3, 5].map((at) => parseInt(long.slice(at, at + 2), 16) / 255), 1] as Tint;
}

/** The actions on a Part that are carried out here, beyond the core's. */
export const LOOK_ACTIONS = ['colour', 'xray'];

const isDuration = (arg: string) => /^\d+(\.\d+)?(ms|s)$/.test(arg);

/** What is wrong with the words of a Cue on a Part, by its action. */
export const LOOK_CHECKS: Record<string, (part: string, args: readonly string[]) => string | undefined> = {
  colour(part, [name, ...rest]) {
    const known = `(colours: ${COLOUR_NAMES.join(', ')})`;
    if (name === undefined || isDuration(name)) return `it needs a colour, e.g. {${part} colour accent} ${known}`;
    if (!COLOUR_NAMES.includes(name)) {
      const near = closest(name, COLOUR_NAMES);
      return `unknown colour "${name}"${near !== undefined ? `; did you mean "${near}"?` : ` ${known}`}`;
    }
    const extra = rest.find((arg, i) => i > 0 || !isDuration(arg));
    return extra === undefined ? undefined : `"${extra}" is one word too many; after the colour comes only how long it takes, e.g. {${part} colour ${name} 1s}`;
  },
  xray(part, args) {
    const words = args[0] === 'on' || args[0] === 'off' ? args.slice(1) : args;
    const extra = words.find((arg, i) => i > 0 || !isDuration(arg));
    return extra === undefined ? undefined : `"${extra}" is not something xray takes; write {${part} xray}, or {${part} xray off}, and after it how long it takes, if you like (1s)`;
  },
};
