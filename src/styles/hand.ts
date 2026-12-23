/** Lines drawn by hand, as outlines to fill: with a pen, with a pencil, and colouring in. */
import { bell, chance } from './chance.ts';
import { closed, lengthOf, piece, type Point } from './shapes.ts';

/** A pen line: pressure swells and fades along it, and it ends in a point. */
export function pen(points: readonly Point[], width: number, key: string, wander = 1.4): string {
  const random = chance(key);
  const [f1, f2, f3] = [random() * 6.3, random() * 6.3, random() * 6.3];
  const total = lengthOf(points);
  const steps = Math.max(4, Math.min(60, Math.round(total / 14)));
  const even = Array.from({ length: steps + 1 }, (_, i) => piece(points, i / steps - 1e-6, 1)[0]!);
  const left: Point[] = [];
  const right: Point[] = [];
  even.forEach((p, i) => {
    const [a, b] = [even[Math.max(0, i - 1)]!, even[Math.min(steps, i + 1)]!];
    const length = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
    const [nx, ny] = [-(b[1] - a[1]) / length, (b[0] - a[0]) / length];
    const t = i / steps;
    const d = (total * t) / 60;
    const half = (width / 2) * (0.78 + 0.22 * Math.sin(d * 1.7 + f1) + 0.12 * Math.sin(d * 4.1 + f2)) * Math.min(1, 0.45 + 6 * t, 0.35 + 6 * (1 - t));
    const off = wander * (Math.sin(d * 0.9 + f3) + 0.5 * Math.sin(d * 2.3 + f1)) * Math.min(1, 8 * t, 8 * (1 - t));
    left.push([p[0] + nx * (half + off), p[1] + ny * (half + off)]);
    right.unshift([p[0] - nx * (half - off), p[1] - ny * (half - off)]);
  });
  return closed([...left, ...right]);
}

/** How far a hand has come at the share `u` of its time: the movement with the least jerk (Flash and Hogan, 1985). */
const reached = (u: number) => u * u * u * (10 - 15 * u + 6 * u * u);
/** How fast it goes then: 0 at both ends, 1 half way. */
const pace = (u: number) => 16 * u * u * (1 - u) * (1 - u);

/** Splits a line where it turns sharply: a hand stops there and starts again. */
function movements(points: readonly Point[], sharp = 0.75): Point[][] {
  const out: Point[][] = [[points[0]!]];
  for (let i = 1; i < points.length; i++) {
    out.at(-1)!.push(points[i]!);
    const [a, b, c] = [points[i - 1]!, points[i]!, points[i + 1]];
    if (c === undefined) break;
    const turn = Math.abs(((Math.atan2(c[1] - b[1], c[0] - b[0]) - Math.atan2(b[1] - a[1], b[0] - a[0]) + 3 * Math.PI) % (2 * Math.PI)) - Math.PI);
    if (turn > sharp) out.push([b]);
  }
  return out.filter((movement) => lengthOf(movement) > 0.5);
}

export interface HandOptions {
  /** How far it strays from the line; 1 is a steady hand. */
  wander?: number;
  /** Pixels by which it runs past corners and ends. */
  over?: number;
  /** 0..1: stops the hand part way, at its own speed. */
  until?: number;
}

/**
 * A pencil line, after Meraj, Wyvill, Isenberg, Gooch and Guy, "Mimicking Hand-Drawn Pencil Lines"
 * (2008). Each movement speeds up and slows down again; its control points lie closer together at its
 * ends, each a little off, joined by a Catmull-Rom curve. Beyond the paper: a fast pencil presses less,
 * so the middle is thinner, and corners are run past.
 */
export function hand(points: readonly Point[], width: number, key: string, { wander = 1, over = 0, until = 1 }: HandOptions = {}): string {
  const random = chance(key);
  const parts = movements(points);
  // Long strokes are drawn faster, so they take only a little longer.
  const times = parts.map((part) => Math.sqrt(lengthOf(part)));
  const all = times.reduce((a, b) => a + b, 0);
  let clock = 0;
  return parts
    .map((line, k) => {
      const [from, share] = [clock / all, times[k]! / all];
      clock += times[k]!;
      const total = lengthOf(line);
      // Always the same amount of chance, so what is drawn does not change while it is being drawn.
      const steps = total <= 200 ? 4 : total <= 400 ? 7 : 10;
      const most = Math.min(5, 0.5 + total * 0.014) * wander;
      const off = Array.from({ length: steps + 3 }, (_, i) => (random() * 2 - 1) * most * (i === 1 || i === steps + 1 ? 0.45 : 1));
      const [lead, tail, wave] = [random(), random(), random() * 6.3];
      const end = Math.min(1, (until - from) / share);
      if (end <= 0) return '';
      const at = (s: number): [Point, Point] => {
        const [a, b] = [piece(line, Math.max(0, s - 0.012), 1)[0]!, piece(line, 0, Math.min(1, s + 0.012)).at(-1)!];
        const length = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
        return [piece(line, s, 1)[0]!, [(b[0] - a[0]) / length, (b[1] - a[1]) / length]];
      };
      const count = Math.max(6, Math.min(48, Math.round(total / 7)));
      const left: Point[] = [];
      const right: Point[] = [];
      for (let i = 0; i <= count; i++) {
        const u = (i / count) * end;
        const s = reached(u);
        const [p, t] = at(Math.min(0.9999, s));
        const j = Math.min(steps - 1, Math.floor(u * steps));
        const f = u * steps - j;
        const [q0, q1, q2, q3] = [off[j]!, off[j + 1]!, off[j + 2]!, off[j + 3] ?? 0];
        const stray = 0.5 * (2 * q1 + (q2 - q0) * f + (2 * q0 - 5 * q1 + 4 * q2 - q3) * f * f + (3 * q1 - q0 - 3 * q2 + q3) * f * f * f);
        const half = (width / 2) * (1.12 - 0.34 * pace(u) + 0.09 * Math.sin(s * total * 0.09 + wave)) * Math.min(1, 0.5 + 9 * u, i === count ? 0.55 : 1);
        const past = i === 0 ? -over * (0.4 + lead) : i === count && end === 1 ? over * (0.4 + tail) : 0;
        const [x, y] = [p[0] + t[0] * past - t[1] * stray, p[1] + t[1] * past + t[0] * stray];
        left.push([x - t[1] * half, y + t[0] * half]);
        right.unshift([x + t[1] * half, y - t[0] * half]);
      }
      return closed([...left, ...right]);
    })
    .join('');
}

/** Where a slanted stroke starts and ends, by how far across the shape it is; undefined where it misses it. */
type Across = (v: number) => [number, number] | undefined;

/**
 * Colouring in: one stroke back and forth across an ellipse, or the shape that `inside` gives, without
 * lifting the pencil, never quite reaching its edge or going a little past it.
 */
export function scribble(cx: number, cy: number, rx: number, ry: number, gap: number, angle: number, key: string, inside?: Across): Point[] {
  const random = chance(key);
  const [c, s] = [Math.cos(angle), Math.sin(angle)];
  const reach = inside === undefined ? Math.max(rx, ry) : Math.hypot(rx, ry);
  const round: Across = (v) => {
    const q = 1 - (v / reach) ** 2;
    return q > 0.02 ? [-reach * Math.sqrt(q), reach * Math.sqrt(q)] : undefined;
  };
  const out: Point[] = [];
  let flip = false;
  for (let v = -reach + gap * 0.6; v < reach; v += gap * (0.82 + 0.36 * random())) {
    const span = (inside ?? round)(v);
    const [start, end, tilt] = [bell(random) * gap * 0.9, bell(random) * gap * 0.9, bell(random) * gap * 0.35];
    if (span === undefined) continue;
    const ends: Point[] = [[span[0] + start, v - tilt], [span[1] + end, v + tilt]];
    if (flip) ends.reverse();
    flip = !flip;
    for (const [u, w] of ends) {
      const [x, y] = [u * c - w * s, u * s + w * c];
      out.push(inside === undefined ? [cx + (x * rx) / reach, cy + (y * ry) / reach] : [cx + x, cy + y]);
    }
  }
  return out;
}

/** Where a slanted line crosses a box, for `scribble`. */
export function acrossBox(w: number, h: number, angle: number): Across {
  const [c, s] = [Math.cos(angle), Math.sin(angle)];
  return (v) => {
    let [low, high] = [-1e9, 1e9];
    for (const [offset, slope, half] of [[-v * s, c, w / 2], [v * c, s, h / 2]] as const) {
      if (Math.abs(slope) < 1e-6) {
        if (Math.abs(offset) > half) return undefined;
        continue;
      }
      const [a, b] = [(-half - offset) / slope, (half - offset) / slope];
      low = Math.max(low, Math.min(a, b));
      high = Math.min(high, Math.max(a, b));
    }
    return high - low > 2 ? [low, high] : undefined;
  };
}

/** A ring drawn by hand: it starts at the upper left, is a little flat, and its end misses its start. */
export function ring(cx: number, cy: number, rx: number, ry: number, key: string): Point[] {
  const random = chance(key);
  const [start, tilt] = [-2.3 + bell(random) * 0.3, bell(random) * 0.12];
  const drift = 0.025 + 0.03 * random();
  return Array.from({ length: 61 }, (_, i) => {
    const angle = start + (i / 60) * 6.75;
    const k = 1 + drift * (i / 60) * 1.6 - drift * 0.8;
    const [x, y] = [rx * k * Math.cos(angle), ry * k * Math.sin(angle)];
    return [cx + x * Math.cos(tilt) - y * Math.sin(tilt), cy + x * Math.sin(tilt) + y * Math.cos(tilt)];
  });
}
