/** The Styles Etoki ships, as data: what a style file may say, with everything said. */
import { lit } from './colour.ts';
import type { Look, StyleName } from './look.ts';

/** A shipped font and one of its weights. */
export type ShippedFont = readonly [family: string, weight: number];

export interface ShippedStyle {
  title: string;
  /** What it is good for, in one line. */
  use: string;
  look: Look;
  fonts: { body: ShippedFont; heading: ShippedFont };
}

type Given = Pick<Look, 'paper' | 'ink' | 'accent' | 'tones'> & Partial<Look> & { title: string; use: string; body: ShippedFont; heading: ShippedFont };

/** The colour of boxes without a tone: a little off the paper. */
export const surfaceOn = (paper: string, base: StyleName) => lit(paper, base === 'aurora' || base === 'blueprint' ? 0.09 : paper === '#ffffff' ? -0.05 : 0.035);

function style(base: StyleName, { title, use, body, heading, ...given }: Given): ShippedStyle {
  const look: Look = { base, surface: surfaceOn(given.paper, base), warning: '#d1452c', caption: given.ink, size: 1, headingSize: given.size ?? 1, ...given };
  return { title, use, look, fonts: { body, heading } };
}

export const SHIPPED_STYLES: Record<StyleName, ShippedStyle> = {
  plain: style('plain', {
    title: 'Plain',
    use: 'Anything, when the content should speak alone.',
    paper: '#ffffff',
    ink: '#16181d',
    accent: '#2f5bea',
    tones: ['#2f5bea', '#02a37d', '#e07a00', '#d2035b', '#7453bb'],
    body: ['inter', 400],
    heading: ['inter', 700],
    size: 0.94,
  }),
  sketch: style('sketch', {
    title: 'Sketch',
    use: 'Thinking aloud, teaching, first drafts: drawn by hand.',
    paper: '#fdfcf8',
    ink: '#33363d',
    accent: '#d8402f',
    tones: ['#418bda', '#3f9d5d', '#f0a51e', '#fb5876', '#934bf2'],
    body: ['kalam', 400],
    heading: ['caveat', 700],
    headingSize: 1.22,
  }),
  diorama: style('diorama', {
    title: 'Diorama',
    use: 'Systems and products: every part becomes a solid object.',
    paper: '#eef0fc',
    ink: '#231c46',
    accent: '#ff5a5f',
    tones: ['#5879ff', '#12b886', '#ff9f1c', '#fb0455', '#7a46df'],
    body: ['outfit', 400],
    heading: ['outfit', 700],
  }),
  overprint: style('overprint', {
    title: 'Overprint',
    use: 'Ideas and stories, with the warmth of a printed poster.',
    paper: '#f6f0e2',
    ink: '#1d2a6b',
    accent: '#ff4f9a',
    inks: ['#ff5ca8', '#19b5d8', '#ffd21f'],
    tones: ['#ff5ca8', '#19b5d8', '#ffd21f', '#1a419a', '#19953f'],
    body: ['bricolage-grotesque', 500],
    heading: ['bricolage-grotesque', 800],
  }),
  aurora: style('aurora', {
    title: 'Aurora',
    use: 'Software and launches, on a dark stage.',
    paper: '#0a0b1e',
    ink: '#f5f6ff',
    accent: '#8be9ff',
    tones: ['#4cc9ff', '#3ee6a8', '#ffb454', '#ff6bb5', '#9d7bff'],
    body: ['plus-jakarta-sans', 500],
    heading: ['plus-jakarta-sans', 700],
  }),
  papercut: style('papercut', {
    title: 'Papercut',
    use: 'Warm introductions, nature, people, health.',
    paper: '#fbeedd',
    ink: '#3a2a35',
    accent: '#d9412b',
    tones: ['#2a9d8f', '#e76f51', '#e9a820', '#c8436f', '#5b6fc4'],
    body: ['figtree', 500],
    heading: ['fraunces', 700],
  }),
  transit: style('transit', {
    title: 'Transit',
    use: 'Flows with several ways through: follow one line.',
    paper: '#ffffff',
    ink: '#15171c',
    accent: '#e4002b',
    tones: ['#1b80de', '#0dae63', '#fd7b00', '#e4002b', '#9114cd'],
    body: ['overpass', 500],
    heading: ['overpass', 800],
  }),
  watercolour: style('watercolour', {
    title: 'Watercolour',
    use: 'Teaching and early ideas, in a sketchbook.',
    paper: '#fdfaf3',
    ink: '#2b2d42',
    accent: '#d62839',
    tones: ['#378bd8', '#4daf7b', '#f2a03d', '#e12462', '#9551ff'],
    body: ['shantell-sans', 400],
    heading: ['shantell-sans', 700],
  }),
  blueprint: style('blueprint', {
    title: 'Blueprint',
    use: 'Engineering: how it is built, to the millisecond.',
    paper: '#0e3a6b',
    ink: '#eaf4ff',
    accent: '#ffd23f',
    tones: ['#6fcbff', '#00fdbd', '#ffd23f', '#ff9db8', '#e2daff'],
    caps: true,
    body: ['jetbrains-mono', 400],
    heading: ['jetbrains-mono', 700],
    size: 0.86,
  }),
};
