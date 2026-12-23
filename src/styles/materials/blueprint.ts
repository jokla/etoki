/** Blueprint: a working drawing, with the construction lines left in. */
import { alpha, contrast, lit } from '../colour.ts';
import { toneOf } from '../look.ts';
import { box, closed, n, open, piece, rounded, smooth, type Point } from '../shapes.ts';
import { barbs, comet, course, dot, fill, glyph, placed, radial, stroke, tipOf, type Material } from './material.ts';

const square = (from: Point, to: Point): Point[] => {
  if (Math.abs(from[1] - to[1]) < 0.5) return [from, to];
  const middle = (from[0] + to[0]) / 2;
  return rounded([from, [middle, from[1]], [middle, to[1]], to], 14);
};

export const blueprint: Material = {
  reach: 0.58,
  foot: 0.18,
  arrival: 1,
  ground: (look, colour, toned) => (toned ? look.surface : colour),
  backdrop(look, w, h) {
    // Isometric paper, and a ruler along the top.
    const slope = 1.732;
    let grid = '';
    for (let x = -h * 2; x < w + h; x += 96) grid += `M${n(x)} 0l${n(h * slope)} ${n(h)}M${n(x + h * slope)} 0l${n(-h * slope)} ${n(h)}`;
    let ticks = '';
    for (let x = 48; x < w; x += 48) ticks += `M${x} 0v${x % 240 === 0 ? 22 : 11}`;
    return (
      `<defs>${radial('etoki-sheet', [[0, lit(look.paper, 0.045)], [1, lit(look.paper, -0.05)]])}</defs><rect width="${w}" height="${h}" fill="url(#etoki-sheet)"/>` +
      `<path d="${grid}" stroke="${lit(look.paper, 0.18)}" stroke-width="1" opacity=".22" fill="none"/><path d="${ticks}" stroke="${look.ink}" stroke-width="1.5" opacity=".5"/>`
    );
  },
  emblem(look, { cx, cy, size, icon, tone, highlight, since }) {
    const colour = toneOf(look, tone);
    const there = smooth(since * 1.9);
    const [a, height, y] = [size * 0.54, size * 0.13, cy + size * 0.12];
    const [back, right, front, left]: Point[] = [[cx, y - a / 2], [cx + a, y], [cx, y + a / 2], [cx - a, y]] as Point[];
    const down = ([x, y]: Point): Point => [x, y + height];
    const dash = there < 1 ? ` pathLength="1" stroke-dasharray="${n(there)} 1"` : '';
    const line = (d: string) => stroke(d, colour, 2.6 + 2.4 * highlight, dash);
    // Hatching on the side away from the light; construction lines run past the corners.
    const hatching = Array.from({ length: 11 }, (_, i) => {
      const u = (i + 1) / 12;
      return `M${n(cx + a * u)} ${n(y + a / 2 - (a / 2) * u)}v${n(height * smooth(since * 2.4 - 0.6))}`;
    }).join('');
    const past = (p: Point, q: Point, by = 0.16) => open([[p[0] - (q[0] - p[0]) * by, p[1] - (q[1] - p[1]) * by], [q[0] + (q[0] - p[0]) * by, q[1] + (q[1] - p[1]) * by]]);
    const construction = past(back!, right!) + past(right!, front!) + past(front!, left!) + past(left!, back!);
    const top = closed([back!, right!, front!, left!]);
    const mark = glyph(icon, { stroke: lit(look.paper, -0.01), width: 5, fillOpacity: 1 }) + glyph(icon, { stroke: look.ink, fill: colour, width: 1.7, fillOpacity: 0.5 });
    return (
      fill(closed([left!, back!, right!, down(right!), down(front!), down(left!)]), lit(look.paper, -0.015 + 0.05 * highlight)) +
      `<path d="${construction}" stroke="${look.ink}" stroke-width="1.2" opacity="${n(0.4 * there)}" fill="none"/><path d="${hatching}" stroke="${colour}" stroke-width="1.6" opacity=".6" fill="none"/>` +
      line(top) +
      line(open([left!, down(left!), down(front!), down(right!), right!])) +
      line(open([front!, down(front!)])) +
      (highlight > 0.01 ? fill(top, alpha(colour, 0.22 * highlight)) : '') +
      (icon === undefined ? '' : `<g opacity="${n(smooth(since * 3 - 0.7))}">${placed(mark, cx, y - size * 0.27, size * 0.62)}</g>`)
    );
  },
  slab(look, { x, y, width, height, tone, fill: given, highlight }) {
    const colour = tone !== undefined ? toneOf(look, tone) : look.ink;
    const cross = Math.min(14, height * 0.2);
    const shape = box(x, y, width, height, 0);
    const marks = [[x, y], [x + width, y + height]].map(([cx, cy]) => `M${n(cx! - cross)} ${n(cy!)}h${n(cross * 2)}M${n(cx!)} ${n(cy! - cross)}v${n(cross * 2)}`).join('');
    return (
      fill(shape, tone === undefined && given !== undefined && contrast(given, look.paper) > 2.4 ? given : lit(look.paper, 0.035)) +
      stroke(shape, highlight > 0.5 ? look.accent : colour, 1.8 + 3 * highlight, ' opacity=".9"') +
      `<path d="${marks}" stroke="${look.ink}" stroke-width="1.4" opacity=".7"/>`
    );
  },
  leg: square,
  link(look, link) {
    const { stops, drawn, highlight, flow, width } = link;
    const points = course(link, square);
    const part = piece(points, 0, drawn);
    const colour = highlight > 0.5 ? look.accent : look.ink;
    return (
      stroke(open(part), colour, width * 0.6 + 2 * highlight) +
      dot(stops[0]!, width, look.paper, ` stroke="${colour}" stroke-width="2.4"`) +
      (drawn > 0.1 ? fill(closed(barbs(tipOf(part), width * 4.6, 0.24)), colour) : '') +
      comet(points, flow, look.accent, width * 1.6)
    );
  },
};
