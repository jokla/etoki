/** Colour for Styles, in OKLCH: equal steps look equal, whatever the hue. Colours come in and go out as "#rrggbb". */
import { chance, bell } from './chance.ts';

/** Lightness 0..1, chroma (0 is grey, about 0.3 the most a screen shows) and hue in degrees. */
export interface Lch {
  l: number;
  c: number;
  h: number;
}

const toLinear = (v: number) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
const fromLinear = (v: number) => (v <= 0.0031308 ? 12.92 * v : 1.055 * v ** (1 / 2.4) - 0.055);
const clamp = (v: number) => Math.min(1, Math.max(0, v));
const byte = (share: number) => Math.round(255 * clamp(share)).toString(16).padStart(2, '0');

/** "#abc" as "#aabbcc"; six digits stay as they are. */
export const longHex = (colour: string) => (colour.length === 4 ? `#${[...colour.slice(1)].map((c) => c + c).join('')}` : colour);
const channels = (colour: string) => [1, 3, 5].map((i) => parseInt(longHex(colour).slice(i, i + 2), 16) / 255) as [number, number, number];

export function lch(colour: string): Lch {
  const [r, g, b] = channels(colour).map(toLinear) as [number, number, number];
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
  const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
  const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
  const [x, y] = [1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s, 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s];
  return { l: 0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s, c: Math.hypot(x, y), h: ((Math.atan2(y, x) * 180) / Math.PI + 360) % 360 };
}

function linear({ l, c, h }: Lch): number[] {
  const [x, y] = [c * Math.cos((h * Math.PI) / 180), c * Math.sin((h * Math.PI) / 180)];
  const L = (l + 0.3963377774 * x + 0.2158037573 * y) ** 3;
  const M = (l - 0.1055613458 * x - 0.0638541728 * y) ** 3;
  const S = (l - 0.0894841775 * x - 1.291485548 * y) ** 3;
  return [4.0767416621 * L - 3.3077115913 * M + 0.2309699292 * S, -1.2684380046 * L + 2.6097574011 * M - 0.3413193965 * S, -0.0041960863 * L - 0.7034186147 * M + 1.707614701 * S];
}

/** A colour no screen can show gives up saturation, never lightness or hue. */
export function hex(colour: Lch): string {
  const shown = (c: number) => linear({ ...colour, c }).every((v) => v > -0.0005 && v < 1.0005);
  let c = colour.c;
  if (!shown(c)) {
    let low = 0;
    for (let i = 0; i < 18; i++) {
      const middle = (low + c) / 2;
      if (shown(middle)) low = middle;
      else c = middle;
    }
    c = low;
  }
  return `#${linear({ ...colour, c }).map((v) => byte(fromLinear(clamp(v)))).join('')}`;
}

/**
 * The same thing in more light (`by` > 0) or in shade (`by` < 0), as painters do it: light turns
 * towards yellow and shade towards blue, so shadows look like shadows and not like dirt.
 */
export function lit(colour: string, by: number): string {
  const { l, c, h } = lch(colour);
  const goal = by > 0 ? 90 : 275;
  const turn = ((goal - h + 540) % 360) - 180;
  return hex({ l: Math.min(0.985, Math.max(0.06, l + by)), c: c * (by > 0 ? 1 - by * 1.1 : 1 + by * 0.35), h: h + turn * Math.min(0.35, Math.abs(by) * 0.7) });
}

/** A colour that has faded by `share`, to a grey that still tells which colour it was: on white paper a pale one, on black a dark one. */
export function faded(colour: string, paper: string, share: number): string {
  if (share <= 0) return colour;
  const { l, c, h } = lch(colour);
  const ends = { l: l + ((lch(paper).l > 0.5 ? 0.72 : 0.5) - l) * 0.55, c: Math.min(0.022, c * 0.2) };
  return hex({ l: l + (ends.l - l) * share, c: c + (ends.c - c) * share, h });
}

/** The colour, seen through by 1 - `share`. */
export const alpha = (colour: string, share: number) => `${colour}${byte(share)}`;

function luminance(colour: string): number {
  const [r, g, b] = channels(colour).map(toLinear) as [number, number, number];
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

/** How well one colour is read on another, as WCAG measures it: 1 not at all, 21 black on white. */
export function contrast(a: string, b: string): number {
  const [x, y] = [luminance(a), luminance(b)];
  return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05);
}

/** `colour` moved in lightness, and only that, until it can be read on `ground`. */
export function readable(colour: string, ground: string, wanted: number): string {
  if (contrast(colour, ground) >= wanted) return colour;
  const from = lch(colour);
  const step = luminance(ground) > 0.3 ? -0.01 : 0.01;
  for (let l = from.l; l > 0 && l < 1; l += step) {
    const moved = hex({ ...from, l });
    if (contrast(moved, ground) >= wanted) return moved;
  }
  return step < 0 ? '#000000' : '#ffffff';
}

/** What two printed inks make where they overlap: each takes its share of the light away. */
export function overprint(a: string, b: string): string {
  const over = channels(b);
  return `#${channels(a).map((v, i) => byte(v * over[i]!)).join('')}`;
}

// Colours everybody can tell apart.

/** Seen by most people, and by those with the two common kinds of colour blindness (Machado, Oliveira and Fernandes, 2009). */
const EYES = [
  [[1, 0, 0], [0, 1, 0], [0, 0, 1]],
  [[0.152286, 1.052583, -0.204868], [0.114503, 0.786281, 0.099216], [-0.003882, -0.048116, 1.051998]],
  [[0.367322, 0.860646, -0.227968], [0.280085, 0.672501, 0.047413], [-0.01182, 0.04294, 0.968881]],
];

function seenBy(eye: number[][], colour: string): Lch {
  const from = channels(colour).map(toLinear);
  return lch(`#${eye.map((row) => byte(fromLinear(clamp(row.reduce((sum, k, i) => sum + k * from[i]!, 0))))).join('')}`);
}

function distance(a: Lch, b: Lch): number {
  const at = ({ c, h }: Lch) => [c * Math.cos((h * Math.PI) / 180), c * Math.sin((h * Math.PI) / 180)] as const;
  const [p, q] = [at(a), at(b)];
  return Math.hypot(a.l - b.l, p[0] - q[0], p[1] - q[1]);
}

/** How far apart the two tones are that are hardest to tell apart, for the eyes that find it hardest. 0.05 is a clear step, 0.02 just visible. */
export function apart(tones: readonly string[]): number {
  return Math.min(
    ...EYES.map((eye) => {
      const seen = tones.map((tone) => seenBy(eye, tone));
      return Math.min(...seen.flatMap((a, i) => seen.slice(i + 1).map((b) => distance(a, b))));
    }),
  );
}

/** Moves tones apart, each as little as it takes: mostly in lightness, which every eye sees. */
export function spread(tones: readonly string[], paper: string, wanted = 0.075): string[] {
  const start = tones.map(lch);
  const random = chance(tones.join());
  const ground = Math.min(...tones.map((tone) => contrast(tone, paper)));
  const cost = (now: readonly string[]) =>
    Math.max(0, wanted - apart(now)) * 60 +
    now.reduce((sum, tone, i) => {
      const [is, was] = [lch(tone), start[i]!];
      const turn = (((is.h - was.h + 540) % 360) - 180) / 14;
      return sum + ((is.l - was.l) / 0.07) ** 2 * 0.1 + turn ** 2 * 0.1 + Math.max(0, was.c - is.c) * 2 + Math.max(0, ground - contrast(tone, paper));
    }, 0);
  let best = [...tones];
  let price = cost(best);
  const tries = 6000;
  for (let i = 0; i < tries; i++) {
    const heat = 1 - i / tries;
    const which = Math.floor(random() * tones.length);
    const { l, c, h } = lch(best[which]!);
    const next = [...best];
    next[which] = hex({ l: l + bell(random) * 0.08 * heat, c: Math.max(0, c + bell(random) * 0.03 * heat), h: h + bell(random) * 16 * heat });
    const now = cost(next);
    if (now < price) [best, price] = [next, now];
  }
  return best;
}
