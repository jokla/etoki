/** Spike: the maths every material shares. All of it depends only on its input, so frames repeat exactly. */

// ---- Colour, in OKLCH: equal steps look equal, whatever the hue. ----
export interface Lch { l: number; c: number; h: number }
const toLinear = (v: number) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
const fromLinear = (v: number) => (v <= 0.0031308 ? 12.92 * v : 1.055 * v ** (1 / 2.4) - 0.055);
export const channels = (hex: string): [number, number, number] => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255) as [number, number, number];

export function lch(hex: string): Lch {
  const [r, g, b] = channels(hex).map(toLinear) as [number, number, number];
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
  const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
  const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
  const A = 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s;
  const B = 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s;
  return { l: 0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s, c: Math.hypot(A, B), h: ((Math.atan2(B, A) * 180) / Math.PI + 360) % 360 };
}
function linear({ l, c, h }: Lch): number[] {
  const [A, B] = [c * Math.cos((h * Math.PI) / 180), c * Math.sin((h * Math.PI) / 180)];
  const L = (l + 0.3963377774 * A + 0.2158037573 * B) ** 3;
  const M = (l - 0.1055613458 * A - 0.0638541728 * B) ** 3;
  const S = (l - 0.0894841775 * A - 1.291485548 * B) ** 3;
  return [4.0767416621 * L - 3.3077115913 * M + 0.2309699292 * S, -1.2684380046 * L + 2.6097574011 * M - 0.3413193965 * S, -0.0041960863 * L - 0.7034186147 * M + 1.707614701 * S];
}
/** To hex. A colour no screen can show gives up saturation, never lightness or hue. */
export function hex(colour: Lch): string {
  const shown = (c: number) => linear({ ...colour, c }).every((v) => v > -0.0005 && v < 1.0005);
  let c = colour.c;
  if (!shown(c)) { let lo = 0; for (let i = 0; i < 18; i++) { const mid = (lo + c) / 2; if (shown(mid)) lo = mid; else c = mid; } c = lo; }
  return `#${linear({ ...colour, c }).map((v) => Math.round(255 * fromLinear(Math.min(1, Math.max(0, v)))).toString(16).padStart(2, '0')).join('')}`;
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
export const alpha = (colour: string, a: number) => `${colour}${Math.round(Math.min(1, Math.max(0, a)) * 255).toString(16).padStart(2, '0')}`;

const luminance = (c: string) => { const [r, g, b] = channels(c).map(toLinear) as [number, number, number]; return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
export const contrast = (a: string, b: string) => { const [x, y] = [luminance(a), luminance(b)]; return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); };
/** `colour` moved in lightness, and only that, until it can be read on `ground`. */
export function readable(colour: string, ground: string, wanted: number): string {
  if (contrast(colour, ground) >= wanted) return colour;
  const from = lch(colour);
  const dir = luminance(ground) > 0.3 ? -1 : 1;
  for (let l = from.l; l > 0 && l < 1; l += dir * 0.01) { const c = hex({ ...from, l }); if (contrast(c, ground) >= wanted) return c; }
  return dir < 0 ? '#000000' : '#ffffff';
}
/** What two printed inks make where they overlap: each takes its share of the light away. */
export const overprint = (a: string, b: string) => { const y = channels(b); return `#${channels(a).map((v, i) => Math.round(255 * v * y[i]!).toString(16).padStart(2, '0')).join('')}`; };

// ---- Chance that is the same every time. ----
export function seedOf(text: string): number { let h = 0x811c9dc5; for (const c of text) h = Math.imul(h ^ c.charCodeAt(0), 0x01000193); return h >>> 0; }
export function chance(text: string): () => number {
  let a = seedOf(text);
  return () => { a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
/** Bell-curved around 0. */
export const bell = (r: () => number) => (r() + r() + r() + r() - 2) * 0.87;

// ---- Movement: a weight on a spring, solved, not simulated: any moment can be asked for on its own. ----
export function spring(t: number, { bounce = 0.6, speed = 9 } = {}): number {
  if (t <= 0) return 0;
  if (t > 2.5) return 1;
  const w = speed * Math.sqrt(1 - bounce * bounce);
  return 1 - Math.exp(-bounce * speed * t) * (Math.cos(w * t) + ((bounce * speed) / w) * Math.sin(w * t));
}
export const smooth = (x: number) => { const t = Math.min(1, Math.max(0, x)); return t * t * (3 - 2 * t); };

// ---- Shapes. ----
export type P = [number, number];
export const n = (v: number) => (Math.abs(v) < 0.005 ? '0' : String(Math.round(v * 100) / 100));
export const poly = (points: readonly P[]) => `M${points.map(([x, y]) => `${n(x)} ${n(y)}`).join('L')}Z`;
/** A closed curve through points (Catmull-Rom). */
export function blob(points: readonly P[]): string {
  const at = (i: number) => points[(i + points.length) % points.length]!;
  return `M${n(at(0)[0])} ${n(at(0)[1])}${points.map((p, i) => { const [a, b, c] = [at(i - 1), at(i + 1), at(i + 2)]; return `C${n(p[0] + (b[0] - a[0]) / 6)} ${n(p[1] + (b[1] - a[1]) / 6)} ${n(b[0] - (c[0] - p[0]) / 6)} ${n(b[1] - (c[1] - p[1]) / 6)} ${n(b[0])} ${n(b[1])}`; }).join('')}Z`;
}
/** Lamé's curve: between a circle (2) and a square (infinite). Around 4 to 5 a corner has no point where it visibly starts. */
export function lame(cx: number, cy: number, rx: number, ry: number, power = 4.5, steps = 40): P[] {
  return Array.from({ length: steps }, (_, i) => { const a = (i / steps) * 2 * Math.PI; const [c, s] = [Math.cos(a), Math.sin(a)]; return [cx + rx * Math.sign(c) * Math.abs(c) ** (2 / power), cy + ry * Math.sign(s) * Math.abs(s) ** (2 / power)]; });
}
/** A box whose corners ease in and out of their curve. */
export function box(x: number, y: number, w: number, h: number, r: number): string {
  const k = Math.min(r * 1.5, w / 2, h / 2);
  const q = k * 0.2;
  if (r <= 0) return `M${n(x)} ${n(y)}H${n(x + w)}V${n(y + h)}H${n(x)}Z`;
  return `M${n(x + k)} ${n(y)}H${n(x + w - k)}C${n(x + w - q)} ${n(y)} ${n(x + w)} ${n(y + q)} ${n(x + w)} ${n(y + k)}V${n(y + h - k)}C${n(x + w)} ${n(y + h - q)} ${n(x + w - q)} ${n(y + h)} ${n(x + w - k)} ${n(y + h)}H${n(x + k)}C${n(x + q)} ${n(y + h)} ${n(x)} ${n(y + h - q)} ${n(x)} ${n(y + h - k)}V${n(y + k)}C${n(x)} ${n(y + q)} ${n(x + q)} ${n(y)} ${n(x + k)} ${n(y)}Z`;
}
/** A polyline with round corners, as points, so it can also be cut, followed and thickened. */
export function rounded(points: readonly P[], r: number): P[] {
  const out: P[] = [points[0]!];
  for (let i = 1; i < points.length - 1; i++) {
    const [a, b, c] = [points[i - 1]!, points[i]!, points[i + 1]!];
    const [la, lc] = [Math.hypot(a[0] - b[0], a[1] - b[1]), Math.hypot(c[0] - b[0], c[1] - b[1])];
    const k = Math.min(r, la / 2, lc / 2);
    const s: P = [b[0] + ((a[0] - b[0]) * k) / (la || 1), b[1] + ((a[1] - b[1]) * k) / (la || 1)];
    const e: P = [b[0] + ((c[0] - b[0]) * k) / (lc || 1), b[1] + ((c[1] - b[1]) * k) / (lc || 1)];
    for (let j = 0; j <= 10; j++) { const t = j / 10; out.push([(1 - t) ** 2 * s[0] + 2 * t * (1 - t) * b[0] + t * t * e[0], (1 - t) ** 2 * s[1] + 2 * t * (1 - t) * b[1] + t * t * e[1]]); }
  }
  return [...out, points.at(-1)!];
}
/** The curve water would take between two points: level at both ends. */
export function river([x0, y0]: P, [x1, y1]: P): P[] {
  const m = Math.max(40, Math.abs(x1 - x0) * 0.55);
  return Array.from({ length: 41 }, (_, i) => { const t = i / 40, u = 1 - t; return [u ** 3 * x0 + 3 * u * u * t * (x0 + m) + 3 * u * t * t * (x1 - m) + t ** 3 * x1, u ** 3 * y0 + 3 * u * u * t * y0 + 3 * u * t * t * y1 + t ** 3 * y1]; });
}
export const open = (points: readonly P[]) => `M${points.map(([x, y]) => `${n(x)} ${n(y)}`).join('L')}`;
export const lengthOf = (points: readonly P[]) => points.slice(1).reduce((s, p, i) => s + Math.hypot(p[0] - points[i]![0], p[1] - points[i]![1]), 0);
/** The piece of a line between two shares (0..1) of its length. */
export function piece(points: readonly P[], from: number, to: number): P[] {
  const total = lengthOf(points); const [a, b] = [Math.max(0, from) * total, Math.min(1, to) * total];
  const out: P[] = []; let run = 0;
  for (let i = 1; i < points.length; i++) {
    const [p, q] = [points[i - 1]!, points[i]!]; const len = Math.hypot(q[0] - p[0], q[1] - p[1]);
    const at = (d: number): P => [p[0] + ((q[0] - p[0]) * d) / (len || 1), p[1] + ((q[1] - p[1]) * d) / (len || 1)];
    if (run + len >= a && run <= b) { if (out.length === 0) out.push(at(Math.max(0, a - run))); out.push(run + len > b ? at(b - run) : q); }
    run += len;
  }
  return out.length > 1 ? out : [points[0]!, points[0]!];
}
/** A pen line: pressure swells and fades along it, and it ends in a point. As an outline to fill. */
export function pen(points: readonly P[], width: number, key: string, wander = 1.4): string {
  const r = chance(key); const [f1, f2, f3] = [r() * 6.3, r() * 6.3, r() * 6.3];
  const even: P[] = []; const total = lengthOf(points); const steps = Math.max(4, Math.min(60, Math.round(total / 14)));
  for (let i = 0; i <= steps; i++) even.push(piece(points, i / steps - 1e-6, 1)[0]!);
  const [left, right]: [P[], P[]] = [[], []];
  even.forEach((p, i) => {
    const [a, b] = [even[Math.max(0, i - 1)]!, even[Math.min(steps, i + 1)]!]; const len = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1; const [nx, ny] = [-(b[1] - a[1]) / len, (b[0] - a[0]) / len];
    const t = i / steps; const d = (total * t) / 60;
    const w = (width / 2) * (0.78 + 0.22 * Math.sin(d * 1.7 + f1) + 0.12 * Math.sin(d * 4.1 + f2)) * Math.min(1, 0.45 + 6 * t, 0.35 + 6 * (1 - t));
    const off = wander * (Math.sin(d * 0.9 + f3) + 0.5 * Math.sin(d * 2.3 + f1)) * Math.min(1, 8 * t, 8 * (1 - t));
    left.push([p[0] + nx * (w + off), p[1] + ny * (w + off)]); right.unshift([p[0] - nx * (w - off), p[1] - ny * (w - off)]);
  });
  return poly([...left, ...right]);
}

// ---- A hand. After Meraj, Wyvill, Isenberg, Gooch and Guy, "Mimicking Hand-Drawn Pencil Lines" (2008). ----
/** How far a hand has come at the share `u` of its time: the movement with the least jerk (Flash and Hogan, 1985). */
export const reached = (u: number) => u * u * u * (10 - 15 * u + 6 * u * u);
/** How fast it goes then: 0 at both ends, 1 half way. */
const pace = (u: number) => 16 * u * u * (1 - u) * (1 - u);
/** Splits a line where it turns sharply: a hand stops there and starts again. */
function movements(points: readonly P[], sharp = 0.75): P[][] {
  const out: P[][] = [[points[0]!]];
  for (let i = 1; i < points.length; i++) {
    out.at(-1)!.push(points[i]!); const [a, b, c] = [points[i - 1]!, points[i]!, points[i + 1]]; if (c === undefined) break;
    const turn = Math.abs(((Math.atan2(c[1] - b[1], c[0] - b[0]) - Math.atan2(b[1] - a[1], b[0] - a[0]) + 3 * Math.PI) % (2 * Math.PI)) - Math.PI);
    if (turn > sharp) out.push([b]);
  }
  return out.filter((m) => lengthOf(m) > 0.5);
}
/**
 * A line as a hand draws it, as an outline to fill. Each movement speeds up and slows down again; the
 * paper's points along it lie closer together at its ends, and each is a little off, joined by a
 * Catmull-Rom curve. Beyond the paper: a fast pencil presses less, so the middle is thinner; corners are
 * run past by `over`; and `until` (0..1) stops the hand part way, at its own speed.
 */
export function hand(points: readonly P[], width: number, key: string, { wander = 1, over = 0, until = 1 } = {}): string {
  const r = chance(key); const parts = movements(points);
  // Long strokes are drawn faster, so they take only a little longer.
  const times = parts.map((m) => Math.sqrt(lengthOf(m))); const all = times.reduce((a, b) => a + b, 0); let clock = 0; let d = '';
  parts.forEach((line, k) => {
    const from = clock / all, share = times[k]! / all; clock += times[k]!; const total = lengthOf(line);
    // Always the same amount of chance, so what is drawn does not change while it is being drawn.
    const steps = total <= 200 ? 4 : total <= 400 ? 7 : 10; const most = Math.min(5, 0.5 + total * 0.014) * wander;
    const off = Array.from({ length: steps + 3 }, (_, i) => (r() * 2 - 1) * most * (i === 1 || i === steps + 1 ? 0.45 : 1)); const [lead, tail, wave] = [r(), r(), r() * 6.3];
    const end = Math.min(1, (until - from) / share); if (end <= 0) return;
    const n2 = Math.max(6, Math.min(48, Math.round(total / 7))); const [left, right]: [P[], P[]] = [[], []];
    const at = (s: number): [P, P] => { const [a, b] = [piece(line, Math.max(0, s - 0.012), 1)[0]!, piece(line, 0, Math.min(1, s + 0.012)).at(-1)!]; const l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1; return [piece(line, s, 1)[0]!, [(b[0] - a[0]) / l, (b[1] - a[1]) / l]]; };
    for (let i = 0; i <= n2; i++) {
      const u = (i / n2) * end; const s = reached(u); const [p, t] = at(Math.min(0.9999, s)); const v = u * steps, j = Math.min(steps - 1, Math.floor(v)), f = v - j; const [q0, q1, q2, q3] = [off[j]!, off[j + 1]!, off[j + 2]!, off[j + 3] ?? 0];
      const o = 0.5 * (2 * q1 + (q2 - q0) * f + (2 * q0 - 5 * q1 + 4 * q2 - q3) * f * f + (3 * q1 - q0 - 3 * q2 + q3) * f * f * f);
      const w = (width / 2) * (1.12 - 0.34 * pace(u) + 0.09 * Math.sin(s * total * 0.09 + wave)) * Math.min(1, 0.5 + 9 * u, i === n2 ? 0.55 : 1);
      const past = i === 0 ? -over * (0.4 + lead) : i === n2 && end === 1 ? over * (0.4 + tail) : 0; const [x, y] = [p[0] + t[0] * past - t[1] * o, p[1] + t[1] * past + t[0] * o];
      left.push([x - t[1] * w, y + t[0] * w]); right.unshift([x + t[1] * w, y - t[0] * w]);
    }
    d += poly([...left, ...right]);
  });
  return d;
}
/** Colouring in: one stroke back and forth across an ellipse without lifting the pencil, never quite reaching its edge or going a little past it. */
export function scribble(cx: number, cy: number, rx: number, ry: number, gap: number, angle: number, key: string, inside?: (across: number) => [number, number] | undefined): P[] {
  const r = chance(key); const [c, s] = [Math.cos(angle), Math.sin(angle)]; const reachAcross = inside === undefined ? Math.max(rx, ry) : Math.hypot(rx, ry); const out: P[] = []; let flip = false;
  for (let v = -reachAcross + gap * 0.6; v < reachAcross; v += gap * (0.82 + 0.36 * r())) {
    let span: [number, number] | undefined;
    if (inside !== undefined) span = inside(v); else { const q = 1 - (v / reachAcross) ** 2; if (q > 0.02) span = [-reachAcross * Math.sqrt(q), reachAcross * Math.sqrt(q)]; }
    const [j, k, tilt] = [bell(r) * gap * 0.9, bell(r) * gap * 0.9, bell(r) * gap * 0.35]; if (span === undefined) continue;
    const ends: P[] = [[span[0] + j, v - tilt], [span[1] + k, v + tilt]]; if (flip) ends.reverse(); flip = !flip;
    for (const [u, w] of ends) { const [x, y] = [u * c - w * s, u * s + w * c]; out.push(inside === undefined ? [cx + (x * rx) / reachAcross, cy + (y * ry) / reachAcross] : [cx + x, cy + y]); }
  }
  return out;
}
/** Where a slanted line crosses a box, for `scribble`. */
export function acrossBox(w: number, h: number, angle: number): (v: number) => [number, number] | undefined {
  const [c, s] = [Math.cos(angle), Math.sin(angle)];
  return (v) => { let [lo, hi] = [-1e9, 1e9]; for (const [o, d, half] of [[-v * s, c, w / 2], [v * c, s, h / 2]] as const) { if (Math.abs(d) < 1e-6) { if (Math.abs(o) > half) return undefined; continue; } const [a, b] = [(-half - o) / d, (half - o) / d]; lo = Math.max(lo, Math.min(a, b)); hi = Math.min(hi, Math.max(a, b)); } return hi - lo > 2 ? [lo, hi] : undefined; };
}

// ---- Colours everybody can tell apart. ----
/** What the two common kinds of colour blindness make of a colour (Machado, Oliveira and Fernandes, 2009). */
const EYES = [[[1, 0, 0], [0, 1, 0], [0, 0, 1]], [[0.152286, 1.052583, -0.204868], [0.114503, 0.786281, 0.099216], [-0.003882, -0.048116, 1.051998]], [[0.367322, 0.860646, -0.227968], [0.280085, 0.672501, 0.047413], [-0.01182, 0.04294, 0.968881]]];
function seen(colour: string, eye: number[][]): string { const v = channels(colour).map(toLinear); return `#${eye.map((row) => Math.round(255 * fromLinear(Math.min(1, Math.max(0, row.reduce((s, k, i) => s + k * v[i]!, 0))))).toString(16).padStart(2, '0')).join('')}`; }
const far = (a: string, b: string) => { const [p, q] = [lch(a), lch(b)]; return Math.hypot(p.l - q.l, p.c * Math.cos((p.h * Math.PI) / 180) - q.c * Math.cos((q.h * Math.PI) / 180), p.c * Math.sin((p.h * Math.PI) / 180) - q.c * Math.sin((q.h * Math.PI) / 180)); };
/** The two tones that are hardest to tell apart, for the eyes that find it hardest. 0.05 is a clear step, 0.02 is just visible. */
export function apart(tones: readonly string[]): number {
  return Math.min(...EYES.map((eye) => { const c = tones.map((t) => seen(t, eye)); return Math.min(...c.flatMap((a, i) => c.slice(i + 1).map((b) => far(a, b)))); }));
}
/** Moves tones apart, each as little as it takes: mostly in lightness, which every eye sees. */
export function spread(tones: readonly string[], paper: string, wanted = 0.075): string[] {
  const start = tones.map(lch); const r = chance(tones.join()); const ground = Math.min(...tones.map((t) => contrast(t, paper)));
  const cost = (now: string[]) => Math.max(0, wanted - apart(now)) * 60 + now.reduce((s, t, i) => { const c = lch(t); const turn = (((c.h - start[i]!.h + 540) % 360) - 180) / 14; return s + ((c.l - start[i]!.l) / 0.07) ** 2 * 0.1 + turn ** 2 * 0.1 + Math.max(0, start[i]!.c - c.c) * 2 + Math.max(0, ground - contrast(t, paper)); }, 0);
  let best = [...tones], price = cost(best);
  for (let i = 0; i < 6000; i++) { const heat = 1 - i / 6000; const k = Math.floor(r() * tones.length); const c = lch(best[k]!); const next = [...best]; next[k] = hex({ l: c.l + bell(r) * 0.08 * heat, c: Math.max(0, c.c + bell(r) * 0.03 * heat), h: c.h + bell(r) * 16 * heat }); const p = cost(next); if (p < price) [best, price] = [next, p]; }
  return best;
}
