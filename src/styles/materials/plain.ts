/** Plain: a colour, a line, room to breathe. Nothing else. */
import { alpha, contrast, hex, lch, lit } from '../colour.ts';
import { toneOf, type Look } from '../look.ts';
import { blob, box, lame, n, open, piece, river } from '../shapes.ts';
import { alongAt, barbs, course, dot, fill, glyph, placed, stroke, tipOf, whole, type Material } from './material.ts';

const calm = (since: number) => 1 - (1 - Math.min(1, Math.max(0, since / 0.5))) ** 3;

/** So little of a colour that ink on it reads as well as on paper. */
export function pale(look: Pick<Look, 'paper'>, colour: string, share = 0.1): string {
  const [paper, { c, h }] = [lch(look.paper), lch(colour)];
  return hex({ l: paper.l + (paper.l > 0.5 ? -0.55 : 1.4) * share, c: Math.min(paper.l > 0.5 ? 0.045 : 0.07, c * share * 2.6), h });
}

/** Between ink and paper: for lines that should not speak first. */
const quiet = (look: Look) => hex({ ...lch(look.ink), l: lch(look.paper).l > 0.5 ? 0.72 : 0.6, c: 0.02 });

export const plain: Material = {
  reach: 0.55,
  arrival: 0.7,
  ground: (look, colour, toned) => (toned ? pale(look, colour, 0.14) : colour),
  backdrop: (look, w, h) => whole(w, h, look.paper),
  emblem(look, { cx, cy, size, icon, tone, highlight, since }) {
    const colour = toneOf(look, tone);
    const there = calm(since);
    const shape = blob(lame(cx, cy, size * 0.46, size * 0.46, 4.6, 44));
    const line = highlight > 0.5 ? (contrast('#ffffff', colour) > 2 ? '#ffffff' : look.ink) : lit(colour, lch(look.paper).l > 0.5 ? -0.07 : 0.07);
    return (
      `<g opacity="${n(there)}" transform="translate(0 ${n((1 - there) * 14)})">${fill(shape, pale(look, colour))}` +
      (highlight > 0 ? fill(shape, colour, ` opacity="${n(highlight)}"`) : '') +
      `${placed(glyph(icon, { stroke: line, width: 1.6, fillOpacity: 0.16 }), cx, cy, size * 0.56)}</g>`
    );
  },
  slab(look, { x, y, width, height, radius, tone, fill: given, highlight }) {
    const shape = box(x, y, width, height, Math.max(radius, Math.min(12, height * 0.2)));
    return fill(shape, tone !== undefined ? pale(look, toneOf(look, tone), 0.14) : (given ?? pale(look, look.ink))) + (highlight > 0.01 ? stroke(shape, alpha(look.accent, highlight), 5) : '');
  },
  link(look, link) {
    const { drawn, highlight, flow, tones, width } = link;
    const points = course(link, river);
    const part = piece(points, 0, drawn);
    const colour = highlight > 0.5 ? toneOf(look, tones[1]) : quiet(look);
    const w = width * (0.62 + 0.3 * highlight);
    return (
      stroke(open(part), colour, w) +
      (drawn > 0.1 ? stroke(open(barbs(tipOf(part), width * 3)), colour, w) : '') +
      (flow === undefined ? '' : dot(alongAt(points, flow), width * 1.7, toneOf(look, tones[1])))
    );
  },
};
