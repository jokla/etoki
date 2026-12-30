/** A Look: everything in a Style that is data. How it is drawn is its material's (materials/). */

export const STYLE_NAMES = ['plain', 'sketch', 'diorama', 'overprint', 'aurora', 'papercut', 'transit', 'watercolour', 'blueprint'] as const;
export type StyleName = (typeof STYLE_NAMES)[number];

/** How many tones a Style has. A number beyond them starts again at the first. */
export const TONES = 5;
/** The Tone of the thing at `i`: its own, or else they take turns. */
export const toneInTurn = (tone: number | undefined, i: number): number => tone ?? (i % TONES) + 1;

export interface Look {
  /** The shipped Style this is, or is made from. It says how things are drawn. */
  base: StyleName;
  /** What everything is drawn on. */
  paper: string;
  /** Text and lines. */
  ink: string;
  accent: string;
  /** Boxes that have no tone. */
  surface: string;
  warning: string;
  caption: string;
  /** Tone 1 to 5. */
  tones: readonly string[];
  /** The colours a printed Style mixes its tones from. */
  inks?: readonly string[];
  /** Labels in capitals. */
  caps?: true;
  /** How large its two fonts are drawn, since some look small at the same size. */
  size: number;
  headingSize: number;
  /** What a style file says to Plugins, by their names. */
  plugins?: Readonly<Record<string, unknown>>;
}

/** The colour of a tone, counted from 1. */
export const toneOf = (look: Pick<Look, 'tones'>, tone = 1) => look.tones[(((tone - 1) % look.tones.length) + look.tones.length) % look.tones.length]!;
