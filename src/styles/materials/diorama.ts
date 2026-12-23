/** Diorama: small solid objects on a floor, all in one light from the upper left. */
import { alpha, lit } from '../colour.ts';
import { toneOf } from '../look.ts';
import { box, closed, n, open, piece, river, smooth, spring, type Point } from '../shapes.ts';
import { comet, course, fill, glyph, radial, stroke, uid, type Material } from './material.ts';

/** How far a step to the right goes across and down, seen from a corner at 30 degrees. */
const [ACROSS, DOWN] = [0.866, 0.5];
/** Slices that make up the thickness of a sign. */
const SLICES = 12;

const face = (points: Point[], colour: string) => fill(closed(points), colour, ` stroke="${colour}" stroke-width="10" stroke-linejoin="round"`);

/** A block with a square top, whose half diagonal is `a`. */
function plinth(cx: number, cy: number, a: number, height: number, [top, left, right]: readonly [string, string, string]): string {
  const corners: Point[] = [[cx, cy - a / 2], [cx + a, cy], [cx, cy + a / 2], [cx - a, cy]];
  const side = (p: Point, q: Point, colour: string) => face([p, q, [q[0], q[1] + height], [p[0], p[1] + height]], colour);
  return side(corners[3]!, corners[2]!, left) + side(corners[2]!, corners[1]!, right) + face(corners, top);
}

export const diorama: Material = {
  reach: 0.56,
  foot: 0.21,
  bare: true,
  arrival: 1,
  backdrop: (look, w, h) => `<defs>${radial('etoki-floor', [[0, lit(look.paper, 0.05)], [1, lit(look.paper, -0.035)]])}</defs><rect width="${w}" height="${h}" fill="url(#etoki-floor)"/>`,
  emblem(look, { cx, cy, size, icon, tone, highlight, since, key }) {
    const base = toneOf(look, tone);
    const rise = spring(since, { bounce: 0.55, speed: 10 });
    const stand = spring(since - 0.14, { bounce: 0.5, speed: 11 });
    const [a, height] = [size * 0.53, size * 0.12 * rise + 12 * highlight];
    const [top, floor] = [cy + size * 0.15 - 12 * highlight, cy + size * 0.27];
    // The light comes from the upper left, so every shadow falls to the lower right.
    const shade = [1, 0.8, 0.6]
      .map((k) => fill(closed([[cx - a * 0.9, floor], [cx, floor + a / 2], [cx + a * 0.55 * k, floor + a / 2 + a * 0.2 * k], [cx + a * (1 + 0.36 * k), floor + a * 0.16 * k], [cx + a, floor]]), lit(look.paper, -0.3), ` opacity="${n(0.09 * rise)}"`))
      .join('');
    // A solid sign: the icon's outline grown a little and pushed back in depth, with the icon itself on its face.
    const [k, depth, id] = [(size * 0.7) / 24, size * 0.08, uid(key)];
    const [x, y] = [cx - (depth / 2) * ACROSS, top + (depth / 2) * DOWN - (1 - stand) * size * 0.35];
    const at = (back: number) => `matrix(${n(k * ACROSS)} ${n(k * DOWN)} 0 ${n(k)} ${n(x - 12 * k * ACROSS + back * ACROSS)} ${n(y - 12 * k * DOWN - 21.5 * k - back * DOWN)})`;
    const edge = lit(base, -0.24);
    const body = icon?.paths.map((p) => (p.closed ? fill(p.d, 'currentColor') : '') + stroke(p.d, 'currentColor', 4.4)).join('');
    const sign =
      icon === undefined
        ? ''
        : `<defs><g id="${id}">${body}</g></defs><g opacity="${n(smooth(stand * 1.4))}">` +
          Array.from({ length: SLICES }, (_, i) => `<use href="#${id}" transform="${at(depth * (1 - i / SLICES))}" color="${i === 0 ? lit(edge, -0.05) : edge}"/>`).join('') +
          `<use href="#${id}" transform="${at(0)}" color="#ffffff"/><g transform="${at(0)}">${glyph(icon, { stroke: lit(base, -0.2), fill: lit(base, 0.04), width: 1.9, fillOpacity: 0.42 })}</g></g>`;
    return (
      shade +
      plinth(cx, top + (1 - rise) * size * 0.12, a, height, [lit(base, 0.05 + 0.05 * highlight), lit(base, -0.1), lit(base, -0.2)]) +
      stroke(closed([[cx, top - a * 0.42], [cx + a * 0.84, top], [cx, top + a * 0.42], [cx - a * 0.84, top]]), alpha('#ffffff', (0.4 + 0.6 * highlight) * Math.min(1, rise)), 2.5 + 4 * highlight) +
      sign
    );
  },
  slab(look, { x, y, width, height, radius, tone, fill: given, highlight }) {
    const colour = tone !== undefined ? toneOf(look, tone) : (given ?? lit(look.paper, 0.06));
    const depth = Math.min(12, height * 0.12);
    const shape = box(x, y, width, height, radius);
    return (
      fill(box(x + depth * 1.3, y + depth * 1.6, width, height, radius), lit(look.paper, -0.3), ' opacity=".14"') +
      fill(box(x, y + depth, width, height, radius), lit(colour, -0.16)) +
      fill(shape, colour) +
      (highlight > 0.01 ? stroke(shape, alpha(look.accent, highlight), 6) : '')
    );
  },
  link(look, link) {
    const { drawn, highlight, flow, tones, width } = link;
    const points = course(link, river);
    const part = piece(points, 0, drawn);
    const [track, colour] = [lit(look.paper, -0.13), toneOf(look, tones[1])];
    return (
      stroke(open(part.map(([x, y]) => [x, y + 5])), lit(track, -0.1), width * 2.5) +
      stroke(open(part), track, width * 2.5) +
      stroke(open(part), '#ffffff', width * 0.7, ` stroke-dasharray="${n(width * 1.6)} ${n(width * 2.2)}"`) +
      (highlight > 0 ? stroke(open(part), alpha(colour, highlight), width * 1.3) : '') +
      comet(points, flow, colour, width * 1.8)
    );
  },
};
