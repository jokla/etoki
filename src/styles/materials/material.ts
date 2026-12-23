/**
 * What a material is: a handful of functions that each give the SVG of one thing in a Style. They know
 * nothing of Scripts, Components or Cues, and are pure: a frame drawn again is the same to the byte.
 */
import { seedOf } from '../chance.ts';
import { GRID, LINE_WIDTH, type Icon } from '../icon.ts';
import type { Look } from '../look.ts';
import { n, open, piece, rounded, type Point } from '../shapes.ts';

/** What a thing depicts, standing by itself: an icon on whatever its Style puts it on. */
export interface Emblem {
  cx: number;
  cy: number;
  /** Its height and width. */
  size: number;
  icon?: Icon | undefined;
  tone: number;
  /** 0..1 */
  highlight: number;
  /** Seconds since it appeared: Styles let it arrive in their own way. */
  since: number;
  /** What tells it from all others in the frame. */
  key: string;
  /** Lines that call at it side by side, where the Style draws connections as lines of a network. */
  lines?: number;
  /** The lines come from above, not from the left. */
  down?: boolean;
}

/** A box. */
export interface Slab {
  x: number;
  y: number;
  width: number;
  height: number;
  radius: number;
  tone?: number | undefined;
  /** The colour its Component gave it, when it has no tone. */
  fill?: string | undefined;
  highlight: number;
  key: string;
}

/** A connection between two places. */
export interface Link {
  /** From, to, and what it must pass through on its way. */
  stops: readonly Point[];
  /** It goes back: up to here, across, and down again. */
  over?: number | undefined;
  /** It runs from top to bottom. */
  down?: boolean | undefined;
  /** Of what it leaves and what it reaches. */
  tones: readonly [number, number];
  /** 0..1: how much of it is there yet. */
  drawn: number;
  highlight: number;
  /** 0..1: where something is that travels along it. */
  flow?: number | undefined;
  width: number;
  key: string;
  /** The lines of a network it is part of, by their place side by side, and how many places there are. */
  routes?: readonly Route[] | undefined;
  slots?: number | undefined;
}

export interface Route {
  slot: number;
  tone: number;
}

/** A line that a Component drew itself. */
export interface Stroke {
  points: readonly Point[];
  colour: string;
  width: number;
  arrow?: 'end' | 'both' | undefined;
  key: string;
}

export interface Material {
  backdrop(look: Look, width: number, height: number): string;
  emblem(look: Look, emblem: Emblem): string;
  slab(look: Look, slab: Slab): string;
  link(look: Look, link: Link): string;
  /** One stretch of a connection, as `link` draws it, so that labels are put beside it; a river's bend (`river`) when absent. */
  leg?(from: Point, to: Point): Point[];
  /** Lines of Components, where a straight one would look foreign. */
  line?(look: Look, line: Stroke): string;
  /** Something under a title, `since` seconds after it came. */
  underline?(look: Look, x: number, y: number, width: number, since: number, key: string): string;
  /** Goes over the whole frame, such as the tooth of the paper, where a pencil leaves gaps. */
  over?(look: Look, width: number, height: number): string;
  /** The colour that text stands on in a box of this colour, where that is not the colour itself; `toned` when it is that of a tone. */
  ground?(look: Look, colour: string, toned: boolean): string;
  /** From the centre of an emblem to where connections meet it, as a share of its size. */
  reach: number;
  /** How far below its centre they meet it, as a share of its size. */
  foot?: number;
  /** Connections are lines of a network, which run side by side. */
  network?: true;
  /** Items of an infographic stand on boxes. */
  panels?: true;
  /** What is behind text is not one colour, so letters get no rim of paper. */
  bare?: true;
  /** Large figures are printed in ink over their tone, a little out of place. */
  offset?: true;
  /** Text lies askew, by at most this many degrees. */
  askew?: number;
  /** Seconds until something that appears has arrived. */
  arrival: number;
}

// What materials are written with.

export const fill = (d: string, colour: string, more = '') => `<path d="${d}" fill="${colour}"${more}/>`;
export const stroke = (d: string, colour: string, width: number, more = '') => `<path d="${d}" fill="none" stroke="${colour}" stroke-width="${n(width)}" stroke-linecap="round" stroke-linejoin="round"${more}/>`;
export const faded = (opacity: number) => (opacity >= 1 ? '' : ` opacity="${n(opacity)}"`);
export const dot = ([x, y]: Point, r: number, colour: string, more = '') => `<circle cx="${n(x)}" cy="${n(y)}" r="${n(r)}" fill="${colour}"${more}/>`;
export const whole = (width: number, height: number, colour: string) => `<rect width="${width}" height="${height}" fill="${colour}"/>`;

/** An id for definitions, which holds only what an id may. */
export const uid = (key: string) => `etoki-${seedOf(key).toString(36)}`;

type Stops = readonly (readonly [offset: number, colour: string])[];
/** Colours may end in two digits for how opaque they are, which not every program that opens an SVG reads. */
const stops = (of: Stops) => of.map(([offset, c]) => `<stop offset="${offset}" stop-color="${c.slice(0, 7)}"${c.length > 7 ? ` stop-opacity="${n(parseInt(c.slice(7), 16) / 255)}"` : ''}/>`).join('');
export const linear = (id: string, of: Stops, direction = 'x1="0" y1="0" x2="0" y2="1"') => `<linearGradient id="${id}" ${direction}>${stops(of)}</linearGradient>`;
export const radial = (id: string, of: Stops) => `<radialGradient id="${id}">${stops(of)}</radialGradient>`;

export interface Glyph {
  stroke: string;
  /** Closed shapes are filled with this, under their lines: two tones from one drawing. */
  fill?: string;
  fillOpacity?: number;
  width?: number;
}

/** An icon's lines and closed shapes, on its own grid. */
export function glyph(icon: Icon | undefined, { stroke: colour, fill: inside = colour, fillOpacity = 0.22, width = LINE_WIDTH }: Glyph): string {
  if (icon === undefined) return '';
  const filled = fillOpacity === 0 ? '' : icon.paths.filter((p) => p.closed).map((p) => fill(p.d, inside, faded(fillOpacity))).join('');
  return filled + icon.paths.map((p) => stroke(p.d, colour, width)).join('');
}

/** Something on the grid of icons, put in a square around a point. */
export const placed = (svg: string, cx: number, cy: number, size: number) => (svg === '' ? '' : `<g transform="translate(${n(cx - size / 2)} ${n(cy - size / 2)}) scale(${n(size / GRID)})">${svg}</g>`);

/** Drawn larger or smaller about a point. */
export const scaled = (cx: number, cy: number, scale: number) => `transform="translate(${n(cx - scale * cx)} ${n(cy - scale * cy)}) scale(${Math.round(scale * 1000) / 1000})"`;

/** A soft shadow without a filter: a few faint copies, each a little larger. */
export const shadow = (shape: (grow: number, down: number) => string, colour: string, depth: number, strength = 0.05) =>
  [1, 0.72, 0.46, 0.24, 0.08].map((k) => fill(shape(depth * 0.7 * k, depth * (0.45 + 0.55 * k)), colour, ` opacity="${strength}"`)).join('');

/** What the chance in an emblem depends on: its icon and tone and nothing else, so it is the same picture in every explainer. */
export const sameAs = ({ icon, tone }: Emblem) => `${icon?.name}/${tone}`;

/** Turns x and y about, for what runs down instead of to the right. */
const flip = ([x, y]: Point): Point => [y, x];

/** The way a connection takes. `leg` draws one stretch as if it ran to the right; it must be level at both ends. */
export function course({ stops, over, down }: Pick<Link, 'stops' | 'over' | 'down'>, leg: (from: Point, to: Point) => Point[]): Point[] {
  const upright = down === true ? stops.map(flip) : stops;
  const [from, to] = [upright[0]!, upright.at(-1)!];
  const points = over !== undefined ? rounded([from, [from[0], over], [to[0], over], to], 40) : upright.slice(1).flatMap((stop, i) => leg(upright[i]!, stop));
  return down === true ? points.map(flip) : points;
}

/** The point a line ends in, and one a little before it, which say where an arrowhead goes. */
export const tipOf = (points: readonly Point[]): [tip: Point, before: Point] => [points.at(-1)!, points.at(-3) ?? points[0]!];

/** An arrowhead: from one barb over the tip to the other. */
export function barbs([[x, y], [px, py]]: readonly [Point, Point], size: number, spread = 0.6): [Point, Point, Point] {
  const angle = Math.atan2(y - py, x - px);
  return [[x - size * Math.cos(angle - spread), y - size * Math.sin(angle - spread)], [x, y], [x - size * Math.cos(angle + spread), y - size * Math.sin(angle + spread)]];
}

/** Where something is that travels along a line. */
export const alongAt = (points: readonly Point[], flow: number): Point => piece(points, 0, Math.max(0.01, flow)).at(-1)!;

/** A light with a tail, travelling along a line. */
export const comet = (points: readonly Point[], flow: number | undefined, colour: string, width: number) =>
  flow === undefined ? '' : [0.16, 0.1, 0.05].map((tail, i) => stroke(open(piece(points, flow - tail, flow + 0.005)), colour, width * (0.7 + 0.25 * i), ` opacity="${0.3 + 0.3 * i}"`)).join('');

const kept = new Map<string, string>();
const KEEP = 600;
/** What takes long to work out and does not change any more is worked out once. */
export function once(key: string, make: () => string): string {
  let svg = kept.get(key);
  if (svg === undefined) {
    if (kept.size >= KEEP) kept.clear();
    kept.set(key, (svg = make()));
  }
  return svg;
}
