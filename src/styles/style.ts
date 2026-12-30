/** A Style as it travels in the Scene, and what Components lay out with. Runs in Node and in the browser. */
import { mixColour, textWidth, type LinkNode } from '../display/list.ts';
import type { Theme } from '../project/settings.ts';
import { contrast, lch, lit, longHex, readable } from './colour.ts';
import type { Look } from './look.ts';
import { SHIPPED_STYLES } from './looks.ts';
import { MATERIALS } from './materials/index.ts';
import { course, type Material } from './materials/material.ts';
import { river, type Point } from './shapes.ts';

/** Letter widths of a font, as shares of its size, read from its file (src/styles/font.ts). */
export type Letters = Readonly<Record<string, number>>;

export interface Style {
  look: Look;
  /** Of its two fonts: text, and what is written in weight 600. */
  letters: { body: Letters; heading: Letters };
  /** Whether Plugins draw products in the Style, or as their files have them; a Model may say otherwise. */
  products: 'styled' | 'original';
}

/** The family that frames name for a Style's two fonts, by weight. */
export const styleFamily = (look: Pick<Look, 'base'>) => `etoki-${look.base}`;

/** The colours of a Style, for Components and Plugins that only know a theme. */
export function themeOf(look: Look): Theme {
  const { paper: background, ink, surface, accent, warning, caption } = look;
  return { background, ink, surface, accent, warning, caption, font: styleFamily(look) };
}

/** Colours for things with tones where the project has no Style: the ones of Plain, on its own background. */
function lookOf(theme: Theme): Look {
  const paper = longHex(theme.background);
  return { ...SHIPPED_STYLES.plain.look, paper, ink: longHex(theme.ink), accent: longHex(theme.accent), surface: longHex(theme.surface), warning: theme.warning, caption: theme.caption, tones: SHIPPED_STYLES.plain.look.tones.map((tone) => readable(tone, paper, 2.4)), size: 1, headingSize: 1 };
}

/** What to lay out with: how wide text gets, where links meet emblems, and colours. */
export interface Kit {
  look: Look;
  material: Material;
  /** Whether the project has a Style; without one, tones and icons are drawn plainly. */
  styled: boolean;
  /** For text that should not speak first. */
  quiet: string;
  /** How wide a line of text gets, given the font size as if the font were Inter. */
  width(text: string, fontSize: number, weight?: 400 | 600): number;
  /** Breaks text into lines no wider than `room`, at spaces. */
  wrap(text: string, room: number, fontSize: number, weight?: 400 | 600): string[];
}

const kits = new WeakMap<object, Kit>();

export function kitOf({ theme, style }: { theme: Theme; style?: Style | undefined }): Kit {
  const known = kits.get(style ?? theme);
  if (known !== undefined) return known;
  const kit = style === undefined ? plainKit(theme) : styledKit(style);
  kits.set(style ?? theme, kit);
  return kit;
}

function plainKit(theme: Theme): Kit {
  const look = lookOf(theme);
  return { look, material: MATERIALS.plain, styled: false, quiet: mixColour(look.ink, look.paper, 0.25), width: textWidth, wrap: wrapper(textWidth) };
}

/** A letter that a font does not have: it comes from another. */
const UNKNOWN = 0.6;

function styledKit({ look, letters }: Style): Kit {
  const width: Kit['width'] = (text, fontSize, weight = 400) => {
    const [of, size] = weight === 600 ? [letters.heading, look.headingSize] : [letters.body, look.size];
    let sum = 0;
    for (const letter of cased(look, text)) sum += of[letter] ?? UNKNOWN;
    return sum * fontSize * size;
  };
  const light = lch(look.ink).l > lch(look.paper).l;
  return { look, material: MATERIALS[look.base], styled: true, quiet: readable(lit(look.ink, light ? -0.14 : 0.16), look.paper, 4.6), width, wrap: wrapper(width) };
}

export const cased = (look: Pick<Look, 'caps'>, text: string) => (look.caps === true ? text.toUpperCase() : text);

const wrapper =
  (width: Kit['width']): Kit['wrap'] =>
  (text, room, fontSize, weight = 400) => {
    const lines: string[] = [];
    for (const word of text.split(/\s+/).filter((word) => word !== '')) {
      const longer = `${lines.at(-1)} ${word}`;
      if (lines.length > 0 && width(longer, fontSize, weight) <= room) lines[lines.length - 1] = longer;
      else lines.push(word);
    }
    // No word is left alone on the last line where the line before can spare one.
    const before = lines.at(-2)?.split(' ') ?? [];
    if (before.length > 2 && !lines.at(-1)!.includes(' ') && width(`${before.at(-1)} ${lines.at(-1)}`, fontSize, weight) <= room) {
      lines[lines.length - 1] = `${before.pop()} ${lines.at(-1)}`;
      lines[lines.length - 2] = before.join(' ');
    }
    return lines;
  };

/** The points a `link` passes through in the project's Style, for what a Component moves along it. */
export const linkCourse = (kit: Kit, link: Pick<LinkNode, 'stops' | 'over' | 'down'>): Point[] => course(link, kit.material.leg ?? river);

/** Dark or light letters, whichever reads better on a colour. */
export const lettersOn = (look: Pick<Look, 'ink' | 'paper'>, ground: string) => ([look.ink, look.paper, '#fffaf0'] as const).reduce((best, colour) => (contrast(colour, ground) > contrast(best, ground) ? colour : best));
