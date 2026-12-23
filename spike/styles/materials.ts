// @ts-nocheck: icons.ts needs packages installed only in this folder.
/**
 * Spike: materials. A material is how things are made in a style: what a figure stands on, how its
 * icon is lit, how lines run, how it arrives. It draws from one icon outline and one colour, so any
 * icon and any colour an author brings works in all of them.
 */
import { icon } from './icons.ts';
import { acrossBox, alpha, bell, blob, box, chance, contrast, hand, hex, lame, lch, lit, n, open, overprint, pen, piece, poly, river, rounded, scribble, seedOf, smooth, spring, type P } from './maths.ts';

export interface Look {
  title: string; use: string; material: string;
  paper: string; ink: string; accent: string;
  tones: string[];
  font: { body: [string, number]; heading: [string, number]; size?: number; headingSize?: number };
  caps?: boolean;
  /** How it draws in 3D; see `Solid`. */
  solid?: Solid;
  /** Anything else its material understands. */
  [option: string]: unknown;
}
/**
 * How Parts of an Assembly are drawn in a style, for solid/painter.ts. Every field has a default, so
 * a style names only what makes it itself. Widths are in pixels of a 1920 by 1080 frame.
 */
export interface Solid {
  /** Where the light comes from: right, up, towards the viewer. */
  light?: [number, number, number];
  /** How blurred shadows are. */
  soft?: number;
  /** Levels of light, as with cut paper or flat paint; 0 for all of them. */
  steps?: number;
  /** How far light and shade are apart. */
  contrast?: number;
  /** How far a tone goes lighter and darker in light and shade, as for `lit`. */
  range?: [number, number];
  /** How much of a piece's own lightness is left, so that black plastic stays darker than steel. */
  material?: number;
  /** How much of a Part its tone fills; the rest is paper. */
  fill?: number;
  /** Width of lines around Parts and along their edges. */
  line?: [number, number];
  ink?: string;
  /** How much of the Part's tone is in its lines. */
  lineTone?: number;
  /** How far a hand strays, and how strongly every line is drawn again. */
  wobble?: number; twice?: number;
  hatch?: number; dots?: number; dotInk?: string; wash?: number; glass?: number; grain?: number;
  /** How far the shadow of one sheet reaches onto the one below. */
  drop?: number;
  /** Edges that cannot be seen, dashed. */
  hidden?: number;
  /** Colour printed out of place. */
  offset?: [number, number];
  /** The shadow on the floor; share 0 for none. `plain` leaves out the style's hatching or dots, `hard` gives it an edge. */
  ground?: { colour: string; share: number; hard?: boolean; plain?: boolean };
  /** Seconds it takes to be drawn; 0 when it just fades in. */
  arrive?: number;
}
/** The colour of a Part that is not talked about: between paper and ink, so that the others stand out. */
export const neutral = (look: Look) => { const [p, q] = [lch(look.paper), lch(look.ink)]; const k = p.l > q.l ? 0.26 : 0.36; return hex({ l: p.l + (q.l - p.l) * k, c: Math.min(0.045, p.c + q.c * 0.35), h: q.h }); };
export const solidOf = (look: Look): Required<Solid> => ({ light: [-0.55, 0.85, 0.7], soft: 1.2, steps: 0, contrast: 1, range: [0.12, -0.2], material: 0.35, fill: 1, line: [0, 0], ink: look.ink, lineTone: 0, wobble: 0, twice: 0, hatch: 0, dots: 0, dotInk: look.ink, wash: 0, glass: 0, grain: 0, drop: 0, hidden: 0, offset: [0, 0], ground: { colour: lit(look.paper, -0.35), share: 0.3 }, arrive: 0, ...look.solid });
export interface Emblem { cx: number; cy: number; s: number; icon?: string; tone: number; hi: number; t: number; key: string; i: number }
export interface Slab { x: number; y: number; w: number; h: number; r: number; tone?: number; fill?: string; hi: number; t: number; key: string; big?: boolean }
export interface Link { from: P; to: P; tones: [number, number]; p: number; hi: number; flow?: number; key: string; w: number; routes?: { slot: number; tone: number }[]; slots?: number }
export interface Material {
  backdrop(look: Look, w: number, h: number): string;
  emblem(look: Look, e: Emblem): string;
  slab(look: Look, s: Slab): string;
  link(look: Look, l: Link): string;
  /** From an emblem's centre to where lines meet it, as a share of its size. */
  reach: number;
  /** Where lines meet it, below its centre, as a share of its size. */
  foot?: number;
  /** Whether infographic items stand on a slab. */
  panels: 'none' | 'slab';
  /** Big values on a slab are in their tone, not in ink. */
  tonedFigures?: boolean;
  slots?: boolean;
  /** Labels need no rim: the ground is not one colour. */
  bare?: boolean;
  /** Big values are printed in ink, over their colour a little out of place. */
  offset?: boolean;
  /** Something under a title; `t` is seconds since it came. */
  underline?(look: Look, x: number, y: number, w: number, t: number, key: string): string;
  /** Goes over everything on the stage, pictures too: the tooth of the paper, where a pencil leaves gaps. */
  over?(look: Look, w: number, h: number): string;
  /** Lines of text lie a little askew, by at most this many degrees. */
  askew?: number;
}

/** Text on a colour: ink, or nearly white where that reads better. */
export const on = (look: Look, c: string) => (contrast(look.ink, c) > contrast('#fffaf0', c) ? look.ink : '#fffaf0');
export const toneOf = (look: Look, tone = 1) => look.tones[(tone - 1) % look.tones.length]!;
const at = (cx: number, cy: number, scale: number, dy = 0) => `transform="translate(${n(cx - scale * cx)} ${n(cy - scale * cy + dy)}) scale(${n(scale * 1000) / 1000})"`;

/** An icon's lines and closed shapes, on its 24 grid. */
function drawn(name: string | undefined, set: 'outline' | 'duotone', { stroke, fill, width = 2, fillOpacity }: { stroke: string; fill?: string; width?: number; fillOpacity?: number }): string {
  if (name === undefined) return '';
  return icon(name, set).paths.map((p) => p.stroke
    ? `<path d="${p.d}" fill="none" stroke="${stroke}" stroke-width="${width}" stroke-linecap="round" stroke-linejoin="round"/>`
    : `<path d="${p.d}" fill="${set === 'duotone' ? (fill ?? stroke) : stroke}"${p.opacity !== 1 ? ` opacity="${fillOpacity ?? p.opacity}"` : ''}/>`).join('');
}
const placed = (svg: string, cx: number, cy: number, size: number) => `<g transform="translate(${n(cx - size / 2)} ${n(cy - size / 2)}) scale(${n(size / 24 * 100) / 100})">${svg}</g>`;
const stroke = (d: string, colour: string, w: number, more = '') => `<path d="${d}" fill="none" stroke="${colour}" stroke-width="${n(w)}" stroke-linecap="round" stroke-linejoin="round"${more}/>`;
const fill = (d: string, colour: string, more = '') => `<path d="${d}" fill="${colour}"${more}/>`;
const gradient = (id: string, stops: [number, string][], dir = 'x1="0" y1="0" x2="0" y2="1"') => `<linearGradient id="${id}" ${dir}>${stops.map(([o, c]) => `<stop offset="${o}" stop-color="${c.slice(0, 7)}"${c.length > 7 ? ` stop-opacity="${n(parseInt(c.slice(7), 16) / 255)}"` : ''}/>`).join('')}</linearGradient>`;
const glow = (id: string, stops: [number, string][]) => gradient(id, stops, '').replace(/linearGradient/g, 'radialGradient');
/** What an emblem's chance depends on: its icon and tone and nothing else, so it is the same picture in every explainer. */
const same = (name: string | undefined, tone: number) => `${name}/${tone}`;
const uid = (key: string) => `m${seedOf(key).toString(36)}`;
/** A soft shadow without a filter: a few faint copies, each a little larger. */
const soft = (shape: (grow: number, dy: number) => string, colour: string, depth: number, strength = 0.05) => [1, 0.72, 0.46, 0.24, 0.08].map((k) => fill(shape(depth * 0.7 * k, depth * (0.45 + 0.55 * k)), colour, ` opacity="${strength}"`)).join('');
const head = ([x, y]: P, [px, py]: P, size: number): P[] => { const a = Math.atan2(y - py, x - px); return [[x - size * Math.cos(a - 0.6), y - size * Math.sin(a - 0.6)], [x, y], [x - size * Math.cos(a + 0.6), y - size * Math.sin(a + 0.6)]]; };
const comet = (pts: P[], flow: number | undefined, colour: string, w: number) => flow === undefined ? '' : [0.16, 0.1, 0.05].map((tail, i) => stroke(open(piece(pts, flow - tail, flow + 0.005)), colour, w * (0.7 + 0.25 * i), ` opacity="${0.3 + 0.3 * i}"`)).join('');

// ---------------------------------------------------------------- Diorama: small solid objects on a floor, in one light.
const [ISO_X, ISO_Y] = [0.866, 0.5];
function plinth(cx: number, cy: number, a: number, h: number, colours: [string, string, string], more = ''): string {
  const top: P[] = [[cx, cy - a / 2], [cx + a, cy], [cx, cy + a / 2], [cx - a, cy]];
  const side = (p: P, q: P, c: string) => `<path d="${poly([p, q, [q[0], q[1] + h], [p[0], p[1] + h]])}" fill="${c}" stroke="${c}" stroke-width="10" stroke-linejoin="round"/>`;
  return side(top[3]!, top[2]!, colours[1]) + side(top[2]!, top[1]!, colours[2]) + `<path d="${poly(top)}" fill="${colours[0]}" stroke="${colours[0]}" stroke-width="10" stroke-linejoin="round"${more}/>`;
}
const diorama: Material = {
  reach: 0.56, foot: 0.21, bare: true, panels: 'none',
  backdrop: (look, w, h) => `<defs>${glow('floor', [[0, lit(look.paper, 0.05)], [1, lit(look.paper, -0.035)]])}</defs><rect width="${w}" height="${h}" fill="url(#floor)"/>`,
  emblem(look, { cx, cy, s, icon: name, tone, hi, t, key }) {
    const base = toneOf(look, tone);
    const rise = spring(t, { bounce: 0.55, speed: 10 });
    const stand = spring(t - 0.14, { bounce: 0.5, speed: 11 });
    const a = s * 0.53, h = s * 0.12 * rise + 12 * hi;
    const y = cy + s * 0.15 - 12 * hi, floor = cy + s * 0.27;
    const shade = lit(look.paper, -0.3);
    // The light comes from the upper left, so every shadow falls to the lower right.
    const shadow = [1, 0.8, 0.6].map((k) => fill(poly([[cx - a * 0.9, floor], [cx, floor + a / 2], [cx + a * 0.55 * k, floor + a / 2 + a * 0.2 * k], [cx + a * (1 + 0.36 * k), floor + a * 0.16 * k], [cx + a, floor]]), shade, ` opacity="${n(0.09 * rise)}"`)).join('');
    const k = (s * 0.7) / 24, depth = s * 0.08, id = uid(key);
    const X = cx - (depth / 2) * ISO_X, Y = y + (depth / 2) * ISO_Y - (1 - stand) * s * 0.35;
    const face = (off: number) => `matrix(${n(k * ISO_X)} ${n(k * ISO_Y)} 0 ${n(k)} ${n(X - 12 * k * ISO_X + off * ISO_X)} ${n(Y - 12 * k * ISO_Y - 21.5 * k - off * ISO_Y)})`;
    const layers = 12, edge = lit(base, -0.24);
    // A solid sign: the icon's outline grown a little and pushed back in depth, with the icon itself on its face.
    const object = name === undefined ? '' : `<defs><g id="${id}">${icon(name, 'duotone').paths.map((p) => p.stroke ? `<path d="${p.d}" fill="none" stroke-width="4.4" stroke-linecap="round" stroke-linejoin="round" stroke="currentColor"/>` : `<path d="${p.d}" fill="currentColor"/>`).join('')}</g></defs><g opacity="${n(smooth(stand * 1.4))}">${Array.from({ length: layers }, (_, i) => `<use href="#${id}" transform="${face(depth * (1 - i / layers))}" color="${i === 0 ? lit(edge, -0.05) : edge}"/>`).join('')}<use href="#${id}" transform="${face(0)}" color="#ffffff"/><g transform="${face(0)}">${drawn(name, 'duotone', { stroke: lit(base, -0.2), fill: lit(base, 0.04), width: 1.9, fillOpacity: 0.42 })}</g></g>`;
    return shadow + plinth(cx, y + (1 - rise) * s * 0.12, a, h, [lit(base, 0.05 + 0.05 * hi), lit(base, -0.1), lit(base, -0.2)]) + stroke(poly([[cx, y - a * 0.42], [cx + a * 0.84, y], [cx, y + a * 0.42], [cx - a * 0.84, y]]), alpha('#ffffff', (0.4 + 0.6 * hi) * rise), 2.5 + 4 * hi) + object;
  },
  slab: (look, { x, y, w, h, r, tone, fill: f, hi, key }) => {
    const c = tone !== undefined ? toneOf(look, tone) : f ?? lit(look.paper, 0.06); const d = Math.min(12, h * 0.12);
    return fill(box(x + d * 1.3, y + d * 1.6, w, h, r), lit(look.paper, -0.3), ' opacity=".14"') + fill(box(x, y + d, w, h, r), lit(c, -0.16)) + fill(box(x, y, w, h, r), c) + (hi > 0.01 ? stroke(box(x, y, w, h, r), alpha(look.accent, hi), 6) : '');
  },
  link(look, { from, to, p, hi, flow, tones, w }) {
    const pts = river(from, to), part = piece(pts, 0, p);
    const track = lit(look.paper, -0.13);
    return stroke(open(part.map(([x, y]) => [x, y + 5])), lit(track, -0.1), w * 2.5) + stroke(open(part), track, w * 2.5) + stroke(open(part), '#ffffff', w * 0.7, ` stroke-dasharray="${n(w * 1.6)} ${n(w * 2.2)}"`) + (hi > 0 ? stroke(open(part), alpha(toneOf(look, tones[1]), hi), w * 1.3) : '') + comet(pts, flow, toneOf(look, tones[1]), w * 1.8);
  },
};

// ---------------------------------------------------------------- Overprint: a few inks, printed one after another, never quite in register.
/** Five tones from two or three inks: each ink alone, then their overlaps. */
const plates = (look: Look, tone: number): string[] => { const [a, b, c] = look.inks as string[]; return [[a], [b], [c], [a, b], [b, c], [a, c]][(tone - 1) % 6] as string[]; };
/** Dots that shrink across a shape: how one ink makes a gradient. */
function halftone(cx: number, cy: number, r: number, angle: number, pitch: number, from: number, to: number): string {
  let d = ''; const [c, s] = [Math.cos(0.26), Math.sin(0.26)]; const steps = Math.ceil((r * 1.1) / pitch);
  for (let i = -steps; i <= steps; i++) for (let j = -steps; j <= steps; j++) {
    const [u, v] = [(i + (j % 2) / 2) * pitch, j * pitch * 0.866]; const [x, y] = [u * c - v * s, u * s + v * c];
        const g = (x * Math.cos(angle) + y * Math.sin(angle)) / r / 2 + 0.5; const q = pitch * (from + (to - from) * g);
    if (q > 0.6 && Math.hypot(x, y) + q < r) d += `M${n(cx + x - q)} ${n(cy + y)}a${n(q)} ${n(q)} 0 1 0 ${n(2 * q)} 0a${n(q)} ${n(q)} 0 1 0 ${n(-2 * q)} 0`;
  }
  return d;
}
const print: Material = {
  reach: 0.56, offset: true, panels: 'none',
  backdrop: (look, w, h) => { const r = chance('grain'); let d = ''; for (let i = 0; i < 500; i++) d += `M${n(r() * w)} ${n(r() * h)}h${n(1 + r() * 2.4)}`; return `<rect width="${w}" height="${h}" fill="${look.paper}"/><path d="${d}" stroke="${look.ink}" stroke-width="1.6" opacity=".16"/>`; },
  emblem(look, { cx, cy, s, icon: name, tone, hi, t, key }) {
    const inks = plates(look, tone); const r = chance(same(name, tone)); const R = s * 0.47; const angle = -2.2 + r();
    // Each ink slides in from its own side and settles a few pixels out of place.
    const pass = inks.map((ink, i) => { const a = r() * 6.3; const p = spring(t - i * 0.13, { bounce: 0.72, speed: 9 }); const far = (1 - p) * 90 + s * 0.02; return `<g style="mix-blend-mode:multiply" transform="translate(${n(Math.cos(a) * far)} ${n(Math.sin(a) * far)})" opacity="${n(smooth(p * 1.6))}">${i === 0 ? fill(blob(lame(cx, cy, R, R, 2, 24)), ink) : fill(halftone(cx, cy, R, angle, s * 0.056, 0.12, 0.66), ink)}</g>`; }).join('');
    const extra = inks.length === 1 ? `<g style="mix-blend-mode:multiply">${fill(halftone(cx + s * 0.02, cy + s * 0.02, R, angle + 0.6, s * 0.05, -0.12, 0.4), ink2(look, tone), ` opacity="${n(smooth(t * 4 - 0.6))}"`)}</g>` : '';
    const key2 = look.ink; const p = smooth(t * 4 - 1);
    const mark = name === undefined ? '' : `<g opacity="${n(p)}">${placed(drawn(name, 'duotone', { stroke: look.paper, fill: look.paper, width: 4.6, fillOpacity: 1 }), cx, cy, s * 0.54)}${placed(drawn(name, 'duotone', { stroke: key2, fill: look.paper, width: 1.9, fillOpacity: 0 }), cx + s * 0.012, cy + s * 0.012, s * 0.54)}</g>`;
    return pass + extra + mark + (hi > 0.01 ? stroke(blob(lame(cx, cy, R + s * 0.085, R + s * 0.085, 2, 24)), alpha(look.ink, hi), s * 0.035) : '');
  },
  slab(look, { x, y, w, h, tone, fill: f, hi }) { const c = tone !== undefined ? plates(look, tone).reduce(overprint) : f ?? look.paper; const near = contrast(c, look.paper) < 1.25; const d = Math.min(5, w * 0.03);
    // A sheet of paper first: inks mix with each other, never with what a box covers.
    return fill(box(x, y, w, h, 0), look.paper) + (near ? fill(box(x, y, w, h, 0), c) : fill(box(x + d, y + d, w - d / 2, h - d / 2, 0), c)) + stroke(box(x, y, w, h, 0), hi > 0.5 ? look.accent : look.ink, 3 + 4 * hi); },
  link(look, { from, to, p, hi, flow, w }) {
    const pts = river(from, to), part = piece(pts, 0, p); const tip = part.at(-1)!;
    return stroke(open(part.map(([x, y]) => [x + 4, y + 5])), (look.inks as string[])[0]!, w * 1.1, ` style="mix-blend-mode:multiply" opacity="${hi > 0 ? 1 : 0.85}"`) + stroke(open(part), look.ink, w * 0.75) + (p > 0.1 ? stroke(open(head(tip, part.at(-3) ?? part[0]!, w * 4)), look.ink, w * 0.75) : '') + comet(pts, flow, (look.inks as string[])[0]!, w * 2.4);
  },
};
const ink2 = (look: Look, tone: number) => (look.inks as string[])[tone % 3 === 0 ? 0 : (tone % 3)]!;

// ---------------------------------------------------------------- Aurora: glass in front of coloured light.
const aurora: Material = {
  reach: 0.56, bare: true, panels: 'slab',
  tonedFigures: true,
  backdrop: (look, w, h) => { const spots: [number, number, number, number][] = [[0.1, 0.05, 0.62, 0], [0.92, 0.12, 0.55, 3], [0.62, 1.05, 0.6, 4], [0.05, 1.0, 0.42, 1]]; return `<rect width="${w}" height="${h}" fill="${look.paper}"/>${spots.map(([x, y, r, tone], i) => { const c = look.tones[tone % look.tones.length]!; return `<defs>${glow(`au${i}`, [[0, alpha(c, 0.42)], [0.35, alpha(c, 0.2)], [0.7, alpha(c, 0.05)], [1, alpha(c, 0)]])}</defs><ellipse cx="${n(x * w)}" cy="${n(y * h)}" rx="${n(r * w)}" ry="${n(r * w * 0.72)}" fill="url(#au${i})"/>`; }).join('')}`; },
  emblem(look, { cx, cy, s, icon: name, tone, hi, t, key }) {
    const c = toneOf(look, tone), id = uid(key); const p = spring(t, { bounce: 0.62, speed: 9 }); const R = s * 0.46; const shape = blob(lame(cx, cy, R, R, 4.4, 44)); const lift = (1 - p) * 34;
    return `<defs>${glow(`${id}g`, [[0, alpha(c, 0.5 + 0.4 * hi)], [0.5, alpha(c, 0.16 + 0.2 * hi)], [1, alpha(c, 0)]])}${gradient(`${id}f`, [[0, alpha('#ffffff', 0.3)], [0.45, alpha('#ffffff', 0.09)], [1, alpha('#ffffff', 0.05)]], 'x1="0" y1="0" x2=".7" y2="1"')}${gradient(`${id}e`, [[0, alpha('#ffffff', 0.95)], [0.4, alpha('#ffffff', 0.18)], [0.75, alpha(c, 0.35)], [1, alpha(c, 1)]], 'x1="0" y1="0" x2="1" y2="1"')}</defs><g transform="translate(0 ${n(lift)})"><circle cx="${n(cx)}" cy="${n(cy + s * 0.08)}" r="${n(s * (0.86 + 0.14 * hi))}" fill="url(#${id}g)"/>${fill(shape, alpha(lit(c, -0.28), 0.5))}${fill(shape, `url(#${id}f)`)}${stroke(shape, `url(#${id}e)`, 2.2 + 3 * hi)}${placed(drawn(name, 'duotone', { stroke: '#ffffff', fill: c, width: 1.7, fillOpacity: 0.55 }), cx, cy, s * 0.52)}</g>`;
  },
  slab(look, { x, y, w, h, r, tone, fill: f, hi, t, key }) {
    const c = tone !== undefined ? toneOf(look, tone) : look.accent, id = uid(key); const d = box(x, y, w, h, Math.max(r, 10));
    if (f !== undefined && f !== look.surface) return fill(d, f) + (hi > 0 ? stroke(d, '#ffffff', 3 * hi) : '');
    return `<defs>${gradient(`${id}s`, [[0, alpha('#ffffff', 0.15)], [0.5, alpha('#ffffff', 0.05)], [1, alpha('#ffffff', 0.035)]], 'x1="0" y1="0" x2=".5" y2="1"')}${gradient(`${id}t`, [[0, alpha('#ffffff', 0.6)], [0.35, alpha('#ffffff', 0.1)], [0.8, alpha(c, 0.12)], [1, alpha(c, 0.75)]], 'x1="0" y1="0" x2="1" y2="1"')}</defs>${fill(d, alpha(look.paper, 0.35))}${fill(d, `url(#${id}s)`)}${stroke(d, hi > 0.5 ? look.accent : `url(#${id}t)`, 2 + 3 * hi)}`;
  },
  link(look, { from, to, tones, p, hi, flow, key, w }) {
    const pts = river(from, to), part = piece(pts, 0, p), id = uid(key); const [a, b] = tones.map((x) => toneOf(look, x)) as [string, string]; const d = open(part); const paint = `url(#${id})`;
    return `<defs><linearGradient id="${id}" gradientUnits="userSpaceOnUse" x1="${n(from[0])}" y1="0" x2="${n(to[0])}" y2="0"><stop offset="0" stop-color="${a}"/><stop offset="1" stop-color="${b}"/></linearGradient></defs>${stroke(d, paint, w * 5, ` opacity="${0.1 + 0.15 * hi}"`)}${stroke(d, paint, w * 2.6, ' opacity=".2"')}${stroke(d, paint, w * 0.85)}<circle cx="${n(part.at(-1)![0])}" cy="${n(part.at(-1)![1])}" r="${n(w * 1.25)}" fill="#fff" opacity="${n(smooth(p * 4))}"/>${comet(pts, flow, '#ffffff', w * 1.8)}`;
  },
};

// ---------------------------------------------------------------- Papercut: sheets of paper with windows cut in them, lit from above.
const papercut: Material = {
  reach: 0.55, panels: 'none',
  backdrop(look, w, h) {
    const hill = (level: number, height: number, key: string, up: number): P[] => { const r = chance(key); const f = [r() * 6, r() * 6]; return Array.from({ length: 49 }, (_, i) => { const x = (i / 48) * (w + 80) - 40; return [x, level + up * height * (Math.sin(x / 260 + f[0]!) * 0.6 + Math.sin(x / 117 + f[1]!) * 0.25)]; }); };
    const sheet = (points: P[], edge: number, c: string) => soft((g, dy) => poly([[-60, edge], ...points.map(([x, y]): P => [x, edge > 0 ? y - g - 2 : y + dy + g]), [w + 60, edge]]), lit(look.paper, -0.42), 20, 0.035) + fill(poly([[-60, edge], ...points, [w + 60, edge]]), c);
    const c = look.tones; const mix = (tone: string, k: number) => hex({ ...lch(tone), l: lch(look.paper).l - k, c: 0.035 + k * 0.35 });
    return `<rect width="${w}" height="${h}" fill="${look.paper}"/>${sheet(hill(h - 186, 40, 'a', 1), h + 60, mix(c[2]!, 0.025))}${sheet(hill(h - 8, 9, 'c', 1), h + 60, mix(c[1]!, 0.09))}`;
  },
  emblem(look, { cx, cy, s, icon: name, tone, hi, t, key }) {
    const base = toneOf(look, tone); const R = s * 0.48; const r = chance(same(name, tone)); const turn = r() * 6.3; const id = uid(key);
    const petals = 6 + Math.floor(r() * 3); const sheets = 4;
    // Windows cut one into the next, each deeper sheet darker and in the shadow of the one above.
    const ring = (k: number, wob: number, grow = 0, dy = 0): string => blob(Array.from({ length: petals * 6 }, (_, j): P => { const a = (j / (petals * 6)) * 2 * Math.PI; const q = R * k * (1 + wob * Math.cos(petals * a + turn)) + grow; return [cx + q * Math.cos(a), cy + dy + q * Math.sin(a)]; }));
    let out = soft((g, dy) => ring(0.98, 0.04, g, dy), lit(look.paper, -0.45), s * (0.1 + 0.06 * hi), 0.05) + fill(ring(1, 0.04), hi > 0.01 ? lit('#ffffff', 0) : '#fffdf8');
    for (let q = 0; q < sheets; q++) {
      const p = spring(t - 0.06 * q, { bounce: 0.6, speed: 10 }); const k = (0.87 - q * 0.125) * (0.55 + 0.45 * p); const c = lit(base, 0.13 - q * 0.09); const wob = 0.045 + 0.012 * q;
      out += `<clipPath id="${id}${q}"><path d="${ring(k, wob)}"/></clipPath>${fill(ring(k, wob), c)}<g clip-path="url(#${id}${q})">${[14, 10, 6, 3].map((w2) => stroke(ring(k, wob, 0, 2), lit(base, -0.4), w2 * (s / 170), ' opacity=".11"')).join('')}</g>`;
    }
    const p = spring(t - 0.2, { bounce: 0.5, speed: 11 });
    const glyph = (c: string, o: number, dy: number, w: number) => `<g opacity="${o}">${placed(drawn(name, 'duotone', { stroke: c, fill: c, width: w, fillOpacity: 1 }), cx, cy + dy, s * 0.46)}</g>`;
    const mark = name === undefined ? '' : `<g ${at(cx, cy, Math.max(0.01, p))}>${glyph(lit(base, -0.42), 0.16, s * 0.045, 3.4)}${glyph(lit(base, -0.42), 0.2, s * 0.028, 2.8)}${placed(drawn(name, 'duotone', { stroke: '#fffdf8', fill: hex({ ...lch(base), l: 0.83, c: Math.min(0.12, lch(base).c) }), width: 2.1, fillOpacity: 1 }), cx, cy, s * 0.46)}</g>`;
    return out + mark + (hi > 0.01 ? stroke(ring(1.09, 0.04), alpha(look.accent, hi), s * 0.035) : '');
  },
  slab: (look, { x, y, w, h, r, tone, fill: f, hi }) => { const c = tone !== undefined ? toneOf(look, tone) : f ?? '#fffdf8'; return soft((g, dy) => box(x - g, y - g + dy, w + 2 * g, h + 2 * g, r + g), lit(look.paper, -0.45), Math.min(16, h * 0.15), 0.05) + fill(box(x, y, w, h, r), c) + (hi > 0.01 ? stroke(box(x, y, w, h, r), alpha(look.accent, hi), 6) : ''); },
  link(look, { from, to, tones, p, hi, flow, w }) {
    const pts = river(from, to), part = piece(pts, 0, p); const tip = part.at(-1)!; const c = lit(toneOf(look, tones[1]), hi > 0 ? 0 : 0.02);
    const ribbon = (dy: number, colour: string, o: number, grow = 0) => stroke(open(part.map(([x, y]) => [x, y + dy])), colour, w * 2 + grow, ` opacity="${o}"`) + (p > 0.1 ? stroke(open(head([tip[0], tip[1] + dy], [(part.at(-3) ?? part[0]!)[0], (part.at(-3) ?? part[0]!)[1] + dy], w * 4.4)), colour, w * 2 + grow, ` opacity="${o}"`) : '');
    return ribbon(9, lit(look.paper, -0.45), 0.06, 7) + ribbon(6, lit(look.paper, -0.45), 0.1, 2) + ribbon(0, c, 1) + comet(pts, flow, '#ffffff', w * 1.4);
  },
};

// ---------------------------------------------------------------- Transit: the way through is the picture.
export const LINE = 20;
const transit: Material = {
  reach: 0, panels: 'none', slots: true,
  backdrop: (look, w, h) => `<rect width="${w}" height="${h}" fill="${look.paper}"/>`,
  emblem(look, { cx, cy, s, icon: name, tone, hi, t, key, ...e }) {
    const own = (e as { lines?: number }).lines; const lines = Math.max(1, (e as { lines?: number }).lines ?? 1); const p = spring(t - 0.05, { bounce: 0.5, speed: 11 }); const r = s * 0.36 * Math.max(0.01, p); const tall = r + ((lines - 1) * LINE * 1.3) / 2; const w = Math.min(15, s * 0.075);
    const c = toneOf(look, tone);
    // Not a stop on a line: the round badge that names one.
    if (own === undefined) return (hi > 0.01 ? `<circle cx="${n(cx)}" cy="${n(cy)}" r="${n(s * 0.55)}" fill="${alpha(c, 0.28 * hi)}"/>` : '') + `<circle cx="${n(cx)}" cy="${n(cy)}" r="${n(s * 0.47 * Math.max(0.01, p))}" fill="${c}"/><g opacity="${n(smooth(t * 5 - 0.6))}">${placed(drawn(name, 'duotone', { stroke: '#ffffff', width: 2.2, fillOpacity: 0.3 }), cx, cy, s * 0.54)}</g>`; const shape = box(cx - r, cy - tall, 2 * r, 2 * tall, r);
    return (hi > 0.01 ? fill(box(cx - r - 22 * hi, cy - tall - 22 * hi, 2 * r + 44 * hi, 2 * tall + 44 * hi, r + 22), alpha(c, 0.28)) : '') + fill(shape, hi > 0.5 ? c : look.paper) + stroke(shape, look.ink, w) + `<g opacity="${n(smooth(t * 5 - 0.6))}">${placed(drawn(name, 'duotone', { stroke: hi > 0.5 ? on(look, c) : look.ink, fill: c, width: 2.1, fillOpacity: 1 }), cx, cy, s * 0.44)}</g>`;
  },
  slab: (look, { x, y, w, h, tone, fill: f, hi }) => fill(box(x, y, w, h, 8), tone !== undefined ? toneOf(look, tone) : f ?? lit(look.paper, -0.05)) + (hi > 0.01 ? stroke(box(x, y, w, h, 8), alpha(look.ink, hi), 6) : ''),
  link(look, { from, to, p, hi, flow, routes = [{ slot: 0, tone: 1 }], slots = 1 }) {
    return routes.map(({ slot, tone }) => {
      const off = (slot - (slots - 1) / 2) * LINE * 1.3; const [x0, y0] = [from[0], from[1] + off]; const [x1, y1] = [to[0], to[1] + off]; const dy = y1 - y0; const run = Math.min(Math.abs(dy), (x1 - x0) * 0.5);
      // Side by side through a bend, every line turns a little earlier or later, or they would crowd together.
      const mid = (x0 + x1) / 2 - Math.sign(dy) * off * Math.tan(Math.PI / 8); const pts = rounded(dy === 0 ? [[x0, y0], [x1, y1]] : [[x0, y0], [mid - run / 2, y0], [mid + run / 2, y1], [x1, y1]], 60); const c = toneOf(look, tone);
      const part = piece(pts, 0, p); return stroke(open(part), look.paper, LINE + 8) + stroke(open(part), c, LINE + 6 * hi) + (flow === undefined ? '' : (([x, y]) => `<circle cx="${n(x)}" cy="${n(y)}" r="${LINE * 0.62}" fill="${look.paper}" stroke="${look.ink}" stroke-width="5"/>`)(piece(pts, 0, Math.max(0.01, flow)).at(-1)!));
    }).join('');
  },
};

// ---------------------------------------------------------------- Watercolour: washes that pooled and dried, then a pen.
const washes = new Map<string, string>();
/** After Tyler Hobbs: one rough outline, and many faint sheets that each wander further from it. */
function wash(cx: number, cy: number, rx: number, ry: number, key: string, colour: string, power = 2.2): string {
  const id = [cx, cy, rx, ry, key, colour].join(); const known = washes.get(id); if (known !== undefined) return known;
  const r = chance(key); type V = [number, number, number];
  const deform = (pts: V[], times: number): V[] => { for (let q = 0; q < times; q++) pts = pts.flatMap((p, i) => { const b = pts[(i + 1) % pts.length]!; const len = Math.hypot(b[0] - p[0], b[1] - p[1]); const v = (p[2] + b[2]) / 2; const t = 0.5 + 0.12 * bell(r); return [p, [p[0] + (b[0] - p[0]) * t + bell(r) * len * v, p[1] + (b[1] - p[1]) * t + bell(r) * len * v, v * (0.6 + 0.6 * r())] as V]; }); return pts; };
  const base = deform(lame(cx, cy, rx, ry, power, 10).map(([x, y]) => [x + bell(r) * rx * 0.05, y + bell(r) * ry * 0.05, 0.22 + 0.4 * r()] as V), 2);
  const layer = () => blob(deform(base, 1).map(([x, y]) => [x, y] as P));
  const deep = lit(colour, -0.1);
  let out = Array.from({ length: 11 }, (_, i) => fill(layer(), i % 3 === 2 ? deep : colour, ' opacity=".115"')).join('');
  // Pigment gathers where a wash dries: a darker rim, and a pool to one side.
  out += stroke(blob(base.map(([x, y]) => [x, y] as P)), deep, 2.6, ' opacity=".42"') + Array.from({ length: 4 }, () => fill(blob(deform(lame(cx + rx * 0.24, cy + ry * 0.3, rx * 0.56, ry * 0.5, 2, 8).map(([x, y]) => [x, y, 0.45] as V), 2).map(([x, y]) => [x, y] as P)), deep, ' opacity=".09"')).join('');
  const drops = Array.from({ length: 3 }, () => { const a = r() * 6.3, q = 1.08 + r() * 0.2; return `<circle cx="${n(cx + rx * q * Math.cos(a))}" cy="${n(cy + ry * q * Math.sin(a))}" r="${n(2 + r() * 5)}" fill="${colour}" opacity=".45"/>`; }).join('');
  washes.set(id, out + drops); return out + drops;
}
const watercolour: Material = {
  reach: 0.6, panels: 'none',
  backdrop(look, w, h) { const r = chance('paper'); let d = ''; for (let i = 0; i < 420; i++) { const x = r() * w, y = r() * h, a = r() * 6.3, l = 3 + r() * 9; d += `M${n(x)} ${n(y)}l${n(Math.cos(a) * l)} ${n(Math.sin(a) * l)}`; } return `<rect width="${w}" height="${h}" fill="${look.paper}"/><path d="${d}" stroke="${lit(look.paper, -0.2)}" stroke-width="1.3" opacity=".28" stroke-linecap="round"/>`; },
  emblem(look, { cx, cy, s, icon: name, tone, hi, t, key }) {
    const c = toneOf(look, tone); const bloom = smooth(t * 1.7); const r = chance(`${same(name, tone)}w`);
    const spread = `<g ${at(cx, cy, 0.5 + 0.5 * bloom)} opacity="${n(bloom)}">${wash(cx + bell(r) * s * 0.05, cy + bell(r) * s * 0.05, s * 0.45, s * 0.43, same(name, tone), c)}</g>`;
    const mark = name === undefined ? '' : `<g opacity="${n(smooth(t * 3 - 0.4))}">${placed(sketched(name, key, look.ink), cx, cy, s * 0.52)}</g>`;
    const ring = hi > 0.01 ? [0, 1].map((q) => fill(pen([...lame(cx, cy, s * (0.56 + 0.015 * q), s * (0.55 - 0.012 * q), 2, 40), ...lame(cx, cy, s * 0.57, s * 0.55, 2, 40).slice(0, 4 + q)], s * 0.026, key + q, 3), look.accent, ` opacity="${n(hi)}"`)).join('') : '';
    return spread + mark + ring;
  },
  slab(look, { x, y, w, h, tone, fill: f, hi, key }) {
    const edge = (a: P, b: P, q: string) => fill(pen([a, b], 4 + 3 * hi, key + q, 1.6), hi > 0.5 ? look.accent : look.ink);
    const c = tone !== undefined ? toneOf(look, tone) : f; const plain = c === undefined || contrast(c, look.paper) < 1.12; const o = Math.min(3, h * 0.05);
    return (plain ? '' : fill(box(x, y, w, h, 2), look.paper) + fill(box(x + o, y - o, w - o, h + o * 0.5, 5), c, ' opacity=".55"') + fill(box(x - o, y + o, w + o, h, 7), c, ' opacity=".55"')) + edge([x - 4, y], [x + w + 3, y + 1], 'a') + edge([x + w, y - 3], [x + w - 1, y + h + 4], 'b') + edge([x + w + 4, y + h], [x - 3, y + h - 1], 'c') + edge([x, y + h + 3], [x + 1, y - 4], 'd');
  },
  link(look, { from, to, p, hi, flow, key, w, tones }) {
    const pts = river(from, to), part = piece(pts, 0, p); const tip = part.at(-1)!; const c = hi > 0.5 ? look.accent : look.ink; const [a, m, b] = head(tip, part.at(-3) ?? part[0]!, w * 4.6);
    return fill(pen(part, w * 1.15, key, 2.2), c) + (p > 0.15 ? fill(pen([a!, m!], w * 1.1, `${key}1`, 0.8), c) + fill(pen([m!, b!], w * 1.1, `${key}2`, 0.8), c) : '') + (flow === undefined ? '' : (([x, y]) => `<circle cx="${n(x)}" cy="${n(y)}" r="${n(w * 3)}" fill="${toneOf(look, tones[1])}" opacity=".85"/>`)(piece(pts, 0, Math.max(0.01, flow)).at(-1)!));
  },
};
const sketches = new Map<string, string>();
/** An icon gone over with a pen: its own lines, a little off, in uneven ink. */
function sketched(name: string, key: string, colour: string): string {
  const id = name + colour; let out = sketches.get(id);
  if (out === undefined) sketches.set(id, (out = icon(name, 'lines').paths.map((p, i) => p.points!.map((q, j) => fill(pen(q.map(([x, y]): P => [x * 10, y * 10]), 21, `${name}${i}${j}`, 1.8), colour, ' transform="scale(.1)"')).join('')).join('')));
  return out;
}

// ---------------------------------------------------------------- Blueprint: a working drawing, with the construction lines left in.
const blueprint: Material = {
  reach: 0.58, foot: 0.18, panels: 'none',
  backdrop: (look, w, h) => { const l = lit(look.paper, 0.18); let d = ''; for (let x = -h * 2; x < w + h; x += 96) d += `M${n(x)} 0l${n(h * 1.732)} ${n(h)}M${n(x + h * 1.732)} 0l${n(-h * 1.732)} ${n(h)}`; let ticks = ''; for (let x = 48; x < w; x += 48) ticks += `M${x} 0v${x % 240 === 0 ? 22 : 11}`; return `<defs>${glow('bp', [[0, lit(look.paper, 0.045)], [1, lit(look.paper, -0.05)]])}</defs><rect width="${w}" height="${h}" fill="url(#bp)"/><path d="${d}" stroke="${l}" stroke-width="1" opacity=".22" fill="none"/><path d="${ticks}" stroke="${look.ink}" stroke-width="1.5" opacity=".5"/>`; },
  emblem(look, { cx, cy, s, icon: name, tone, hi, t, key }) {
    const c = toneOf(look, tone); const p = smooth(t * 1.9); const a = s * 0.54, h = s * 0.13; const y = cy + s * 0.12; const pt = (dx: number, dy: number): P => [cx + dx, y + dy];
    const top = [pt(0, -a / 2), pt(a, 0), pt(0, a / 2), pt(-a, 0)]; const down = ([x, yy]: P): P => [x, yy + h]; const w = 2.6 + 2.4 * hi; const dash = p < 1 ? ` pathLength="1" stroke-dasharray="${n(p)} 1"` : '';
    // Hatching on the side away from the light; hidden edges dashed; construction lines run past the corners.
    let hatch = ''; for (let q = 1; q < 12; q++) { const u = q / 12; const g = pt(a * u, a / 2 - (a / 2) * u); hatch += `M${n(g[0])} ${n(g[1])}v${n(h * smooth(t * 2.4 - 0.6))}`; }
    const past = (u: P, v: P, o = 0.16): string => { const [dx, dy] = [v[0] - u[0], v[1] - u[1]]; return `M${n(u[0] - dx * o)} ${n(u[1] - dy * o)}L${n(v[0] + dx * o)} ${n(v[1] + dy * o)}`; };
    const construction = [past(top[0]!, top[1]!), past(top[1]!, top[2]!), past(top[2]!, top[3]!), past(top[3]!, top[0]!)].join('');
    return fill(poly([top[3]!, top[0]!, top[1]!, down(top[1]!), down(top[2]!), down(top[3]!)]), lit(look.paper, -0.015 + 0.05 * hi)) + `<path d="${construction}" stroke="${look.ink}" stroke-width="1.2" opacity="${n(0.4 * p)}" fill="none"/>` + `<path d="${hatch}" stroke="${c}" stroke-width="1.6" opacity=".6" fill="none"/>` + stroke(poly(top), c, w, dash) + stroke(open([top[3]!, down(top[3]!), down(top[2]!), down(top[1]!), top[1]!]), c, w, dash) + stroke(open([top[2]!, down(top[2]!)]), c, w, dash) + (hi > 0.01 ? fill(poly(top), alpha(c, 0.22 * hi)) : '')
      + (name === undefined ? '' : `<g opacity="${n(smooth(t * 3 - 0.7))}">${placed(drawn(name, 'duotone', { stroke: lit(look.paper, -0.01), width: 5, fillOpacity: 1 }) + drawn(name, 'duotone', { stroke: look.ink, fill: c, width: 1.7, fillOpacity: 0.5 }), cx, y - s * 0.27, s * 0.62)}</g>`);
  },
  slab: (look, { x, y, w, h, tone, fill: f, hi, key }) => { const c = tone !== undefined ? toneOf(look, tone) : look.ink; const e = Math.min(14, h * 0.2); const solid = f !== undefined && contrast(f, look.paper) > 2.4; return fill(box(x, y, w, h, 0), solid ? f : lit(look.paper, 0.035)) + stroke(box(x, y, w, h, 0), hi > 0.5 ? look.accent : c, 1.8 + 3 * hi, ' opacity=".9"') + `<path d="M${n(x - e)} ${n(y)}h${n(e * 2)}M${n(x)} ${n(y - e)}v${n(e * 2)}M${n(x + w - e)} ${n(y + h)}h${n(e * 2)}M${n(x + w)} ${n(y + h - e)}v${n(e * 2)}" stroke="${look.ink}" stroke-width="1.4" opacity=".7"/>`; },
  link(look, { from, to, p, hi, flow, w }) { const m = (from[0] + to[0]) / 2; const pts = rounded(from[1] === to[1] ? [from, to] : [from, [m, from[1]], [m, to[1]], to], 14); const part = piece(pts, 0, p); const tip = part.at(-1)!; const c = hi > 0.5 ? look.accent : look.ink; return stroke(open(part), c, w * 0.6 + 2 * hi) + `<circle cx="${n(from[0])}" cy="${n(from[1])}" r="${n(w)}" fill="${look.paper}" stroke="${c}" stroke-width="2.4"/>` + (p > 0.1 ? fill(poly([[tip[0], tip[1]], ...[-1, 1].map((q): P => { const b = part.at(-3) ?? part[0]!; const a = Math.atan2(tip[1] - b[1], tip[0] - b[0]); return [tip[0] - w * 4.6 * Math.cos(a - q * 0.24), tip[1] - w * 4.6 * Math.sin(a - q * 0.24)]; })]), c) : '') + comet(pts, flow, look.accent, w * 1.6); },
};

// ---------------------------------------------------------------- Plain: a colour, a line, room to breathe. Nothing else.
const calm = (t: number) => { const p = Math.min(1, Math.max(0, t / 0.5)); return 1 - (1 - p) ** 3; };
const pale = (look: Look, c: string, k = 0.1) => { const [p, q] = [lch(look.paper), lch(c)]; return hex({ l: p.l - k * 0.55, c: Math.min(0.045, q.c * k * 2.6), h: q.h }); };
const plain: Material = {
  reach: 0.55, panels: 'none',
  backdrop: (look, w, h) => `<rect width="${w}" height="${h}" fill="${look.paper}"/>`,
  emblem(look, { cx, cy, s, icon: name, tone, hi, t }) {
    const c = toneOf(look, tone), p = calm(t); const shape = blob(lame(cx, cy, s * 0.46, s * 0.46, 4.6, 44)); const line = hi > 0.5 ? '#ffffff' : lit(c, -0.07);
    return `<g opacity="${n(p)}" transform="translate(0 ${n((1 - p) * 14)})">${fill(shape, pale(look, c))}${hi > 0 ? fill(shape, c, ` opacity="${n(hi)}"`) : ''}${placed(drawn(name, 'duotone', { stroke: line, fill: line, width: 1.6, fillOpacity: 0.16 }), cx, cy, s * 0.56)}</g>`;
  },
  slab: (look, { x, y, w, h, r, tone, fill: f, hi }) => fill(box(x, y, w, h, Math.max(r, Math.min(12, h * 0.2))), tone !== undefined ? pale(look, toneOf(look, tone)) : f ?? pale(look, look.ink)) + (hi > 0.01 ? stroke(box(x, y, w, h, Math.max(r, 12)), alpha(look.accent, hi), 5) : ''),
  link(look, { from, to, p, hi, flow, tones, w }) {
    const pts = river(from, to), part = piece(pts, 0, p); const tip = part.at(-1)!; const c = hi > 0.5 ? toneOf(look, tones[1]) : hex({ ...lch(look.ink), l: 0.72, c: 0.02 });
    return stroke(open(part), c, w * (0.62 + 0.3 * hi)) + (p > 0.1 ? stroke(open(head(tip, part.at(-3) ?? part[0]!, w * 3)), c, w * (0.62 + 0.3 * hi)) : '') + (flow === undefined ? '' : (([x, y]) => `<circle cx="${n(x)}" cy="${n(y)}" r="${n(w * 1.7)}" fill="${toneOf(look, tones[1])}"/>`)(piece(pts, 0, Math.max(0.01, flow)).at(-1)!));
  },
};

// ---------------------------------------------------------------- Sketch: a pencil and five coloured ones. Every line is a movement of a hand.
/** One coloured stroke back and forth, `until` a share of the way. */
const crayon = (points: P[], colour: string, w: number, until: number, o: number) => until <= 0 ? '' : stroke(open(until < 1 ? piece(points, 0, until) : points), colour, w, ` opacity="${o}"`);
const graphite = (look: Look) => look.ink;
const iconsByHand = new Map<string, P[][]>();
const linesOf = (name: string): P[][] => { let got = iconsByHand.get(name); if (got === undefined) iconsByHand.set(name, (got = icon(name, 'lines').paths.flatMap((p) => p.points as P[][]))); return got; };
const HATCH = -0.72;
const kept = new Map<string, string>();
/** What has been drawn to the end does not change, so it is kept. */
const once = (id: string, done: boolean, make: () => string) => { if (!done) return make(); let got = kept.get(id); if (got === undefined) kept.set(id, (got = make())); return got; };
const sketch: Material = {
  reach: 0.58, panels: 'none', askew: 0.7,
  backdrop(look, w, h) { return `<rect width="${w}" height="${h}" fill="${look.paper}"/>`; },
  over(look, w, h) {
    // Paper is rough and a pencil only touches its hills. Seen only where something is drawn, as it is the colour of the paper.
    const r = chance('tooth'), S = 240; let d = ''; for (let i = 0; i < 1500; i++) { const [x, y, a, l] = [r() * S, r() * S, r() * 6.3, 0.5 + r() * 2]; d += `M${n(x)} ${n(y)}l${n(Math.cos(a) * l)} ${n(Math.sin(a) * l)}`; }
    return `<defs><pattern id="tooth" width="${S}" height="${S}" patternUnits="userSpaceOnUse" patternTransform="rotate(11)"><path d="${d}" stroke="${look.paper}" stroke-width="1.15" stroke-linecap="round" fill="none"/></pattern></defs><rect width="${w}" height="${h}" fill="url(#tooth)" opacity=".8"/>`;
  },
  emblem(look, { cx, cy, s, icon: name, tone, hi, t, key }) {
    const c = toneOf(look, tone), id = same(name, tone); const R = s * 0.45; const total = 0.95; const u = Math.min(1, t / total); const k = s / 190;
    return once(['e', id, n(cx), n(cy), n(s), n(hi), hi > 0 ? key : '', c, look.ink].join(), u === 1 && (hi === 0 || hi === 1), () => {
      const r = chance(id); const [dx, dy] = [bell(r) * s * 0.03, bell(r) * s * 0.03 + s * 0.02]; const lean = HATCH + bell(r) * 0.1;
      const patch = scribble(cx + dx, cy + dy, R * 1.02, R * 0.93, 9.5 * k, lean, `${id}a`); const shade = scribble(cx + dx + R * 0.2, cy + dy + R * 0.28, R * 0.66, R * 0.55, 10.5 * k, lean + 0.5, `${id}b`);
      // First the thing itself, then colour over it, as people do.
      const lines = name === undefined ? [] : linesOf(name); const size = s * 0.66; const g = size / 24; const place = ([x, y]: P): P => [cx + (x - 12) * g, cy + (y - 12) * g]; const drawnFor = Math.min(1, u / 0.62);
      const mark = lines.map((line, i) => { const own = Math.min(1, Math.max(0, drawnFor * lines.length - i)); const w = 7.4 * k; const pts = line.map(place); return own <= 0 ? '' : fill(hand(pts, w, `${id}${i}`, { wander: 0.75, over: 1.6 * k, until: own }), graphite(look)) + fill(hand(pts, w * 0.42, `${id}${i}again`, { wander: 1.7, over: 4 * k, until: own }), graphite(look), ' opacity=".55"'); }).join('');
      const ring = hi > 0.01 ? [0, 1].map((q) => fill(hand(loop(cx, cy, s * (0.6 + 0.02 * q), s * (0.57 - 0.012 * q), `${key}${q}`), 6 * k, `${key}ring${q}`, { wander: 1.3, until: Math.min(1, hi * 2 - q) }), look.accent)).join('') : '';
      return crayon(patch, c, 8.2 * k, (u - 0.3) / 0.5, 0.72) + crayon(shade, lit(c, -0.08), 7 * k, (u - 0.72) / 0.28, 0.6) + mark + ring;
    });
  },
  slab(look, { x, y, w, h, tone, fill: f, hi, key }) {
    return once(['s', n(x), n(y), n(w), n(h), tone, f, n(hi), key, look.ink].join(), hi === 0 || hi === 1, () => {
      const c = tone !== undefined ? toneOf(look, tone) : f; const plainly = c === undefined || contrast(c, look.paper) < 1.12; const q = Math.min(1, h / 90); const pts: P[] = [[x, y], [x + w, y], [x + w, y + h], [x, y + h], [x, y]]; const ink = hi > 0.5 ? look.accent : graphite(look);
      return fill(poly(pts.slice(0, 4)), look.paper) + (plainly ? '' : crayon(scribble(x + w / 2, y + h / 2, w / 2, h / 2, 9 * Math.max(0.6, q), HATCH, key, acrossBox(w - 4, h - 4, HATCH)), c, 7.5 * Math.max(0.6, q), 1, 0.62)) + fill(hand(pts, 4.2 + 3 * hi, key, { wander: 0.8, over: 6 * q }), ink) + fill(hand(pts, 2.2, `${key}again`, { wander: 1.5, over: 11 * q }), ink, ' opacity=".5"');
    });
  },
  link(look, { from, to, p, hi, flow, key, w, tones }) {
    const pts = river(from, to); const tip = pts.at(-1)!; const c = hi > 0.5 ? look.accent : graphite(look); const [a, m, b] = head(tip, pts.at(-3)!, w * 4.8); const line = Math.min(1, p / 0.8); const barb = (q: number) => Math.min(1, Math.max(0, (p - 0.8) / 0.1 - q));
    return fill(hand(pts, w * 0.95, key, { wander: 1.4, until: line }), c) + fill(hand(pts, w * 0.4, `${key}again`, { wander: 2.2, over: 5, until: line }), c, ' opacity=".5"') + (barb(0) > 0 ? fill(hand([a!, m!], w * 0.95, `${key}1`, { over: 2, until: barb(0) }), c) : '') + (barb(1) > 0 ? fill(hand([m!, b!], w * 0.95, `${key}2`, { over: 2, until: barb(1) }), c) : '')
      + (flow === undefined ? '' : (([x, y]) => crayon(scribble(x, y, w * 2.6, w * 2.6, w * 0.8, HATCH, key), toneOf(look, tones[1]), w * 0.9, 1, 1))(piece(pts, 0, Math.max(0.01, flow)).at(-1)!));
  },
  underline: (look, x, y, w, t, key) => fill(hand([[x, y], [x + w * 0.5, y - 5], [x + w, y - 2]], 7, key, { wander: 1.2, until: Math.min(1, t / 0.5) }), look.accent) ,
};
/** A ring drawn by hand: it starts at the upper left, is a little flat, and its end misses its start. */
function loop(cx: number, cy: number, rx: number, ry: number, key: string): P[] {
  const r = chance(key); const [a0, tilt] = [-2.3 + bell(r) * 0.3, bell(r) * 0.12]; const drift = 0.025 + 0.03 * r();
  return Array.from({ length: 61 }, (_, i) => { const a = a0 + (i / 60) * 6.75; const k = 1 + drift * (i / 60) * 1.6 - drift * 0.8; const [x, y] = [rx * k * Math.cos(a), ry * k * Math.sin(a)]; return [cx + x * Math.cos(tilt) - y * Math.sin(tilt), cy + x * Math.sin(tilt) + y * Math.cos(tilt)]; });
}

export const MATERIALS: Record<string, Material> = { plain, sketch, diorama, print, aurora, papercut, transit, watercolour, blueprint };
