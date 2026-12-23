/** Shapes and movement for materials, as points and as the `d` of an SVG path. Pure: the same input gives the same text. */

export type Point = [number, number];

/** Two decimals, which is finer than anyone sees and keeps frames small. */
export const n = (v: number) => (Math.abs(v) < 0.005 ? '0' : String(Math.round(v * 100) / 100));

// Movement: solved, not simulated, so any moment can be asked for on its own.

/** A weight on a spring, `t` seconds after it was let go: from 0 past 1 and back to it. */
export function spring(t: number, { bounce = 0.6, speed = 9 } = {}): number {
  if (t <= 0) return 0;
  if (t > 2.5) return 1;
  const w = speed * Math.sqrt(1 - bounce * bounce);
  return 1 - Math.exp(-bounce * speed * t) * (Math.cos(w * t) + ((bounce * speed) / w) * Math.sin(w * t));
}

/** 0 to 1, slow at both ends. */
export function smooth(x: number): number {
  const t = Math.min(1, Math.max(0, x));
  return t * t * (3 - 2 * t);
}

// Paths.

export const open = (points: readonly Point[]) => `M${points.map(([x, y]) => `${n(x)} ${n(y)}`).join('L')}`;
export const closed = (points: readonly Point[]) => `${open(points)}Z`;

/** A closed curve through points (Catmull-Rom). */
export function blob(points: readonly Point[]): string {
  const at = (i: number) => points[(i + points.length) % points.length]!;
  const curves = points.map((p, i) => {
    const [before, next, after] = [at(i - 1), at(i + 1), at(i + 2)];
    return `C${n(p[0] + (next[0] - before[0]) / 6)} ${n(p[1] + (next[1] - before[1]) / 6)} ${n(next[0] - (after[0] - p[0]) / 6)} ${n(next[1] - (after[1] - p[1]) / 6)} ${n(next[0])} ${n(next[1])}`;
  });
  return `M${n(at(0)[0])} ${n(at(0)[1])}${curves.join('')}Z`;
}

/** Lamé's curve: between a circle (power 2) and a square. Around 4 to 5 a corner has no point where it visibly starts. */
export function lame(cx: number, cy: number, rx: number, ry: number, power = 4.5, steps = 40): Point[] {
  return Array.from({ length: steps }, (_, i) => {
    const angle = (i / steps) * 2 * Math.PI;
    const [c, s] = [Math.cos(angle), Math.sin(angle)];
    return [cx + rx * Math.sign(c) * Math.abs(c) ** (2 / power), cy + ry * Math.sign(s) * Math.abs(s) ** (2 / power)];
  });
}

/** A box whose corners ease in and out of their curve. */
export function box(x: number, y: number, w: number, h: number, r: number): string {
  if (r <= 0) return `M${n(x)} ${n(y)}H${n(x + w)}V${n(y + h)}H${n(x)}Z`;
  const k = Math.min(r * 1.5, w / 2, h / 2);
  const q = k * 0.2;
  const [right, bottom] = [x + w, y + h];
  return (
    `M${n(x + k)} ${n(y)}H${n(right - k)}C${n(right - q)} ${n(y)} ${n(right)} ${n(y + q)} ${n(right)} ${n(y + k)}` +
    `V${n(bottom - k)}C${n(right)} ${n(bottom - q)} ${n(right - q)} ${n(bottom)} ${n(right - k)} ${n(bottom)}` +
    `H${n(x + k)}C${n(x + q)} ${n(bottom)} ${n(x)} ${n(bottom - q)} ${n(x)} ${n(bottom - k)}` +
    `V${n(y + k)}C${n(x)} ${n(y + q)} ${n(x + q)} ${n(y)} ${n(x + k)} ${n(y)}Z`
  );
}

// Lines, as points, so they can also be cut, followed and thickened.

export const lengthOf = (points: readonly Point[]) => points.slice(1).reduce((sum, p, i) => sum + Math.hypot(p[0] - points[i]![0], p[1] - points[i]![1]), 0);

/** The piece of a line between two shares (0..1) of its length. */
export function piece(points: readonly Point[], from: number, to: number): Point[] {
  const total = lengthOf(points);
  const [start, end] = [Math.max(0, from) * total, Math.min(1, to) * total];
  const out: Point[] = [];
  let run = 0;
  for (let i = 1; i < points.length; i++) {
    const [p, q] = [points[i - 1]!, points[i]!];
    const length = Math.hypot(q[0] - p[0], q[1] - p[1]);
    const at = (d: number): Point => [p[0] + ((q[0] - p[0]) * d) / (length || 1), p[1] + ((q[1] - p[1]) * d) / (length || 1)];
    if (run + length >= start && run <= end) {
      if (out.length === 0) out.push(at(Math.max(0, start - run)));
      out.push(run + length > end ? at(end - run) : q);
    }
    run += length;
  }
  return out.length > 1 ? out : [points[0]!, points[0]!];
}

/** A polyline with round corners. */
export function rounded(points: readonly Point[], r: number): Point[] {
  const out: Point[] = [points[0]!];
  for (let i = 1; i < points.length - 1; i++) {
    const [a, b, c] = [points[i - 1]!, points[i]!, points[i + 1]!];
    const [la, lc] = [Math.hypot(a[0] - b[0], a[1] - b[1]), Math.hypot(c[0] - b[0], c[1] - b[1])];
    const k = Math.min(r, la / 2, lc / 2);
    const from: Point = [b[0] + ((a[0] - b[0]) * k) / (la || 1), b[1] + ((a[1] - b[1]) * k) / (la || 1)];
    const to: Point = [b[0] + ((c[0] - b[0]) * k) / (lc || 1), b[1] + ((c[1] - b[1]) * k) / (lc || 1)];
    for (let j = 0; j <= 10; j++) {
      const [t, u] = [j / 10, 1 - j / 10];
      out.push([u * u * from[0] + 2 * t * u * b[0] + t * t * to[0], u * u * from[1] + 2 * t * u * b[1] + t * t * to[1]]);
    }
  }
  return [...out, points.at(-1)!];
}

/** Points along a cubic Bézier curve. */
export function bezier([x0, y0]: Point, [x1, y1]: Point, [x2, y2]: Point, [x3, y3]: Point, steps = 40): Point[] {
  return Array.from({ length: steps + 1 }, (_, i) => {
    const [t, u] = [i / steps, 1 - i / steps];
    return [u ** 3 * x0 + 3 * u * u * t * x1 + 3 * u * t * t * x2 + t ** 3 * x3, u ** 3 * y0 + 3 * u * u * t * y1 + 3 * u * t * t * y2 + t ** 3 * y3];
  });
}

/** The curve water would take between two points: level at both ends. */
export function river(from: Point, to: Point): Point[] {
  const reach = Math.max(40, Math.abs(to[0] - from[0]) * 0.55);
  return bezier(from, [from[0] + reach, from[1]], [to[0] - reach, to[1]], to);
}
