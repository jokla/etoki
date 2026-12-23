/** Reads the `d` of an SVG path as points: for its bounding box, for formats without curves, and for materials that draw it again by hand. */

type Point = [number, number];

/** What a `d` may hold, so one from a file cannot carry anything else into an SVG. */
export const PATH_DATA = /^[\d\s,.eE+\-MmLlHhVvCcSsQqTtAaZz]+$/;

const ARGUMENTS: Record<string, number> = { m: 2, l: 2, h: 1, v: 1, c: 6, s: 4, q: 4, t: 2, a: 7, z: 0 };
/** Steps along one curve, and radians of an arc between two points. */
const CURVE_STEPS = 16;
const ARC_STEP = Math.PI / 12;

const kept = new Map<string, Point[][]>();
/** A frame draws the same few paths over and over; a Component that moves one makes a new one each time. */
const KEEP = 500;

/** Each line of a path, as points along it. */
export function pathPoints(d: string): readonly (readonly Point[])[] {
  let points = kept.get(d);
  if (points === undefined) {
    if (kept.size >= KEEP) kept.clear();
    kept.set(d, (points = read(d)));
  }
  return points;
}

function read(d: string): Point[][] {
  const lines: Point[][] = [];
  let [x, y] = [0, 0];
  let [startX, startY] = [0, 0];
  // The last control point, which a smooth curve mirrors.
  let control: { of: 'c' | 'q'; at: Point } | undefined;
  const line = () => {
    if (lines.length === 0 || lines.at(-1)!.length === 0) lines.push([[x, y]]);
    return lines.at(-1)!;
  };
  const curve = (at: (t: number) => Point) => {
    for (let i = 1; i <= CURVE_STEPS; i++) line().push(at(i / CURVE_STEPS));
  };
  for (const [command, args] of commands(d)) {
    const kind = command.toLowerCase();
    const [dx, dy] = command === kind ? [x, y] : [0, 0];
    const point = (i: number): Point => [args[i]! + dx, args[i + 1]! + dy];
    let next: typeof control;
    switch (kind) {
      case 'm':
        [x, y] = point(0);
        [startX, startY] = [x, y];
        lines.push([[x, y]]);
        break;
      case 'l':
      case 'h':
      case 'v': {
        const from = line();
        [x, y] = kind === 'l' ? point(0) : kind === 'h' ? [args[0]! + dx, y] : [x, args[0]! + dy];
        from.push([x, y]);
        break;
      }
      case 'c':
      case 's': {
        const [p, end] = [[x, y] as Point, point(kind === 'c' ? 4 : 2)];
        const b = kind === 'c' ? point(0) : control?.of === 'c' ? mirror(control.at, p) : p;
        const c = point(kind === 'c' ? 2 : 0);
        curve((t) => mix4(p, b, c, end, t));
        next = { of: 'c', at: c };
        [x, y] = end;
        break;
      }
      case 'q':
      case 't': {
        const [p, end] = [[x, y] as Point, point(kind === 'q' ? 2 : 0)];
        const b = kind === 'q' ? point(0) : control?.of === 'q' ? mirror(control.at, p) : p;
        curve((t) => [(1 - t) ** 2 * p[0] + 2 * t * (1 - t) * b[0] + t * t * end[0], (1 - t) ** 2 * p[1] + 2 * t * (1 - t) * b[1] + t * t * end[1]]);
        next = { of: 'q', at: b };
        [x, y] = end;
        break;
      }
      case 'a': {
        const end = point(5);
        line().push(...arc([x, y], end, args as [number, number, number, number, number]));
        [x, y] = end;
        break;
      }
      case 'z':
        line().push([startX, startY]);
        [x, y] = [startX, startY];
        // What follows without a move starts a line of its own there.
        lines.push([]);
        break;
    }
    control = next;
  }
  return lines.filter((points) => points.length > 1);
}

/** The commands with their numbers; one that is given several sets of numbers comes once for each. */
function commands(d: string): [string, number[]][] {
  return [...d.matchAll(/([a-z])([^a-df-z]*)/gi)].flatMap(([, letter, rest]): [string, number[]][] => {
    const count = ARGUMENTS[letter!.toLowerCase()];
    if (count === undefined) return [];
    if (count === 0) return [[letter!, []]];
    // The two flags of an arc may stand without a space between them: "a2 2 0 012 2".
    const numbers = letter!.toLowerCase() === 'a' ? arcNumbers(rest!) : (rest!.match(/[+-]?(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?/gi) ?? []).map(Number);
    return Array.from({ length: Math.floor(numbers.length / count) }, (_, i): [string, number[]] => {
      // After a move, more points are lines.
      const again = i > 0 && letter!.toLowerCase() === 'm' ? (letter === 'm' ? 'l' : 'L') : letter!;
      return [again, numbers.slice(i * count, (i + 1) * count)];
    });
  });
}

function arcNumbers(text: string): number[] {
  const number = '([+-]?(?:\\d+\\.?\\d*|\\.\\d+)(?:e[+-]?\\d+)?)[\\s,]*';
  return [...text.matchAll(new RegExp(`${number.repeat(3)}([01])[\\s,]*([01])[\\s,]*${number.repeat(2)}`, 'gi'))].flatMap((match) => match.slice(1).map(Number));
}

const mirror = (control: Point, about: Point): Point => [2 * about[0] - control[0], 2 * about[1] - control[1]];

function mix4(a: Point, b: Point, c: Point, d: Point, t: number): Point {
  const u = 1 - t;
  const at = (i: 0 | 1) => u ** 3 * a[i] + 3 * u * u * t * b[i] + 3 * u * t * t * c[i] + t ** 3 * d[i];
  return [at(0), at(1)];
}

/** Points along an elliptic arc, without its first (SVG 2, appendix B.2.4). */
function arc(from: Point, to: Point, [givenX, givenY, tilt, large, sweep]: [number, number, number, number, number]): Point[] {
  let [rx, ry] = [Math.abs(givenX), Math.abs(givenY)];
  if (rx === 0 || ry === 0 || (from[0] === to[0] && from[1] === to[1])) return [to];
  const [cos, sin] = [Math.cos((tilt * Math.PI) / 180), Math.sin((tilt * Math.PI) / 180)];
  const [hx, hy] = [(from[0] - to[0]) / 2, (from[1] - to[1]) / 2];
  const [px, py] = [cos * hx + sin * hy, -sin * hx + cos * hy];
  const grow = Math.sqrt((px / rx) ** 2 + (py / ry) ** 2);
  if (grow > 1) [rx, ry] = [rx * grow, ry * grow];
  const k = (large === sweep ? -1 : 1) * Math.sqrt(Math.max(0, (rx * rx * ry * ry - rx * rx * py * py - ry * ry * px * px) / (rx * rx * py * py + ry * ry * px * px)));
  const [cx, cy] = [(k * rx * py) / ry, (-k * ry * px) / rx];
  const [mx, my] = [cos * cx - sin * cy + (from[0] + to[0]) / 2, sin * cx + cos * cy + (from[1] + to[1]) / 2];
  const start = Math.atan2((py - cy) / ry, (px - cx) / rx);
  let turn = Math.atan2((-py - cy) / ry, (-px - cx) / rx) - start;
  if (sweep === 0 && turn > 0) turn -= 2 * Math.PI;
  if (sweep === 1 && turn < 0) turn += 2 * Math.PI;
  const steps = Math.max(2, Math.ceil(Math.abs(turn) / ARC_STEP));
  return Array.from({ length: steps }, (_, i): Point => {
    if (i === steps - 1) return to;
    const angle = start + (turn * (i + 1)) / steps;
    const [x, y] = [rx * Math.cos(angle), ry * Math.sin(angle)];
    return [mx + cos * x - sin * y, my + sin * x + cos * y];
  });
}
