/** Watercolour: washes that pooled and dried, then a pen. */
import { mixColour } from '../../display/list.ts';
import { bell, chance } from '../chance.ts';
import { contrast, lit } from '../colour.ts';
import { pen } from '../hand.ts';
import type { Icon } from '../icon.ts';
import { toneOf } from '../look.ts';
import { blob, box, lame, n, piece, river, smooth, type Point } from '../shapes.ts';
import { alongAt, barbs, course, dot, fill, once, placed, sameAs, scaled, stroke, tipOf, whole, type Material } from './material.ts';

/** A corner of a wash, and how far the edge next to it may wander. */
type Edge = [x: number, y: number, loose: number];

/** After Tyler Hobbs' "How to Hack a Painting": one rough outline, and many faint sheets that each wander further from it. */
function wash(cx: number, cy: number, rx: number, ry: number, key: string, colour: string): string {
  const random = chance(key);
  const deform = (points: Edge[], times: number): Edge[] => {
    for (let i = 0; i < times; i++) {
      points = points.flatMap((p, j): Edge[] => {
        const q = points[(j + 1) % points.length]!;
        const [length, loose, t] = [Math.hypot(q[0] - p[0], q[1] - p[1]), (p[2] + q[2]) / 2, 0.5 + 0.12 * bell(random)];
        return [p, [p[0] + (q[0] - p[0]) * t + bell(random) * length * loose, p[1] + (q[1] - p[1]) * t + bell(random) * length * loose, loose * (0.6 + 0.6 * random())]];
      });
    }
    return points;
  };
  const shape = (points: Edge[]) => blob(points.map(([x, y]) => [x, y]));
  const outline = deform(lame(cx, cy, rx, ry, 2.2, 10).map(([x, y]): Edge => [x + bell(random) * rx * 0.05, y + bell(random) * ry * 0.05, 0.22 + 0.4 * random()]), 2);
  const deep = lit(colour, -0.1);
  const sheets = Array.from({ length: 11 }, (_, i) => fill(shape(deform(outline, 1)), i % 3 === 2 ? deep : colour, ' opacity=".115"'));
  // Pigment gathers where a wash dries: a darker rim, and a pool to one side.
  const rim = stroke(shape(outline), deep, 2.6, ' opacity=".42"');
  const pool = Array.from({ length: 4 }, () => fill(shape(deform(lame(cx + rx * 0.24, cy + ry * 0.3, rx * 0.56, ry * 0.5, 2, 8).map(([x, y]): Edge => [x, y, 0.45]), 2)), deep, ' opacity=".09"'));
  const drops = Array.from({ length: 3 }, () => {
    const [angle, far] = [random() * 6.3, 1.08 + random() * 0.2];
    return dot([cx + rx * far * Math.cos(angle), cy + ry * far * Math.sin(angle)], 2 + random() * 5, colour, ' opacity=".45"');
  });
  return [...sheets, rim, ...pool, ...drops].join('');
}

/** An icon gone over with a pen: its own lines, a little off, in uneven ink. Drawn ten times its size, so that rounding does not show. */
const inked = (icon: Icon, colour: string) =>
  once(['pen', colour, ...icon.paths.map((p) => p.d)].join(), () => {
    const lines = icon.paths.flatMap((p, i) => p.points.map((line, j) => fill(pen(line.map(([x, y]): Point => [x * 10, y * 10]), 21, `${icon.name}${i}${j}`, 1.8), colour)));
    return `<g transform="scale(.1)">${lines.join('')}</g>`;
  });

export const watercolour: Material = {
  reach: 0.6,
  arrival: 1,
  ground: (look, colour) => mixColour(look.paper, colour, 0.8),
  backdrop(look, w, h) {
    const random = chance('paper');
    let d = '';
    for (let i = 0; i < 420; i++) {
      const [x, y, angle, length] = [random() * w, random() * h, random() * 6.3, 3 + random() * 9];
      d += `M${n(x)} ${n(y)}l${n(Math.cos(angle) * length)} ${n(Math.sin(angle) * length)}`;
    }
    return whole(w, h, look.paper) + stroke(d, lit(look.paper, -0.2), 1.3, ' opacity=".28"');
  },
  emblem(look, emblem) {
    const { cx, cy, size, icon, tone, highlight, since, key } = emblem;
    const [colour, id] = [toneOf(look, tone), sameAs(emblem)];
    const bloom = smooth(since * 1.7);
    const random = chance(`${id}w`);
    const [x, y] = [cx + bell(random) * size * 0.05, cy + bell(random) * size * 0.05];
    const patch = once(['wash', x, y, size, id, colour].join(), () => wash(x, y, size * 0.45, size * 0.43, id, colour));
    const ring = (i: number) => {
      const round = lame(cx, cy, size * (0.56 + 0.015 * i), size * (0.55 - 0.012 * i), 2, 40);
      return fill(pen([...round, ...lame(cx, cy, size * 0.57, size * 0.55, 2, 40).slice(0, 4 + i)], size * 0.026, key + i, 3), look.accent, ` opacity="${n(highlight)}"`);
    };
    return (
      `<g ${scaled(cx, cy, 0.5 + 0.5 * bloom)} opacity="${n(bloom)}">${patch}</g>` +
      (icon === undefined ? '' : `<g opacity="${n(smooth(since * 3 - 0.4))}">${placed(inked(icon, look.ink), cx, cy, size * 0.52)}</g>`) +
      (highlight > 0.01 ? ring(0) + ring(1) : '')
    );
  },
  slab(look, { x, y, width, height, tone, fill: given, highlight, key }) {
    const colour = tone !== undefined ? toneOf(look, tone) : given;
    const off = Math.min(3, height * 0.05);
    const [right, bottom] = [x + width, y + height];
    const edge = (from: Point, to: Point, name: string) => fill(pen([from, to], 4 + 3 * highlight, key + name, 1.6), highlight > 0.5 ? look.accent : look.ink);
    return (
      // A box as pale as the paper is a piece of it: what runs behind does not show through.
      (colour === undefined
        ? ''
        : contrast(colour, look.paper) < 1.12
        ? fill(box(x, y, width, height, 2), look.paper)
        : fill(box(x, y, width, height, 2), look.paper) + fill(box(x + off, y - off, width - off, height + off * 0.5, 5), colour, ' opacity=".55"') + fill(box(x - off, y + off, width + off, height, 7), colour, ' opacity=".55"')) +
      edge([x - 4, y], [right + 3, y + 1], 'a') +
      edge([right, y - 3], [right - 1, bottom + 4], 'b') +
      edge([right + 4, bottom], [x - 3, bottom - 1], 'c') +
      edge([x, bottom + 3], [x + 1, y - 4], 'd')
    );
  },
  link(look, link) {
    const { drawn, highlight, flow, key, width, tones } = link;
    const points = course(link, river);
    const part = piece(points, 0, drawn);
    const colour = highlight > 0.5 ? look.accent : look.ink;
    const [a, tip, b] = barbs(tipOf(part), width * 4.6);
    return (
      fill(pen(part, width * 1.15, key, 2.2), colour) +
      (drawn > 0.15 ? fill(pen([a, tip], width * 1.1, `${key}1`, 0.8), colour) + fill(pen([tip, b], width * 1.1, `${key}2`, 0.8), colour) : '') +
      (flow === undefined ? '' : dot(alongAt(points, flow), width * 3, toneOf(look, tones[1]), ' opacity=".85"'))
    );
  },
  line(_look, { points, colour, width, arrow, key }) {
    const head = (points: readonly Point[], name: string) => fill(pen(barbs(tipOf(points), 7 + width * 3), width * 1.1, key + name, 0.6), colour);
    return fill(pen(points, width * 1.15, key, 1.4), colour) + (arrow === undefined ? '' : head(points, 'end')) + (arrow === 'both' ? head([...points].reverse(), 'start') : '');
  },
};
