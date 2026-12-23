/** Transit: the way through is the picture, as on the map of a metro. */
import { alpha, contrast, lit } from '../colour.ts';
import { toneOf, type Look } from '../look.ts';
import { box, n, open, piece, rounded, smooth, spring, type Point } from '../shapes.ts';
import { alongAt, course, dot, fill, glyph, placed, stroke, whole, type Link, type Material } from './material.ts';

/** How wide a line is, and how far apart two are that run side by side. */
const LINE = 20;
export const LINE_GAP = 26;

/** Text on a colour: ink, or nearly white where that reads better. */
const on = (look: Look, colour: string) => (contrast(look.ink, colour) > contrast('#fffaf0', colour) ? look.ink : '#fffaf0');

/** Level, then at 45 degrees, then level again. */
const diagonal = (off: number) => ([x0, y0]: Point, [x1, y1]: Point): Point[] => {
  const down = y1 - y0;
  if (Math.abs(down) < 0.5) return [[x0, y0], [x1, y1]];
  const run = Math.min(Math.abs(down), Math.abs(x1 - x0) * 0.5);
  // Side by side through a bend, every line turns a little earlier or later, or they would crowd together.
  const middle = (x0 + x1) / 2 - Math.sign(down) * off * Math.tan(Math.PI / 8);
  return rounded([[x0, y0], [middle - run / 2, y0], [middle + run / 2, y1], [x1, y1]], 60);
};

export const transit: Material = {
  reach: 0,
  network: true,
  arrival: 1,
  backdrop: (look, w, h) => whole(w, h, look.paper),
  emblem(look, { cx, cy, size, icon, tone, highlight, since, lines, down }) {
    const colour = toneOf(look, tone);
    const there = Math.max(0.01, spring(since - 0.05, { bounce: 0.5, speed: 11 }));
    const mark = (svg: string) => `<g opacity="${n(smooth(since * 5 - 0.6))}">${svg}</g>`;
    // Not a stop on a line: the round badge that names one.
    if (lines === undefined) {
      const halo = highlight > 0.01 ? dot([cx, cy], size * 0.55, alpha(colour, 0.28 * highlight)) : '';
      return halo + dot([cx, cy], size * 0.47 * there, colour) + mark(placed(glyph(icon, { stroke: on(look, colour) === look.ink ? look.ink : '#ffffff', width: 2.2, fillOpacity: 0.3 }), cx, cy, size * 0.54));
    }
    const r = size * 0.36 * there;
    const long = r + ((lines - 1) * LINE_GAP) / 2;
    const [halfWidth, halfHeight] = down === true ? [long, r] : [r, long];
    const shape = (grow: number) => box(cx - halfWidth - grow, cy - halfHeight - grow, 2 * (halfWidth + grow), 2 * (halfHeight + grow), r + grow);
    const lit = highlight > 0.5;
    return (
      (highlight > 0.01 ? fill(shape(22 * highlight), alpha(colour, 0.28)) : '') +
      fill(shape(0), lit ? colour : look.paper) +
      stroke(shape(0), look.ink, Math.min(15, size * 0.075)) +
      mark(placed(glyph(icon, { stroke: lit ? on(look, colour) : look.ink, fill: colour, width: 2.1, fillOpacity: 1 }), cx, cy, size * 0.44))
    );
  },
  slab(look, { x, y, width, height, tone, fill: given, highlight }) {
    const shape = box(x, y, width, height, Math.min(8, height / 4));
    return fill(shape, tone !== undefined ? toneOf(look, tone) : (given ?? lit(look.paper, -0.05))) + (highlight > 0.01 ? stroke(shape, alpha(look.ink, highlight), 6) : '');
  },
  leg: diagonal(0),
  link(look, link) {
    const { stops, over, down, drawn, highlight, flow, routes = [{ slot: 0, tone: link.tones[1] }], slots = 1 } = link;
    return routes
      .map(({ slot, tone }) => {
        const off = (slot - (slots - 1) / 2) * LINE_GAP;
        const moved: Link = { ...link, stops: over !== undefined ? stops : stops.map(([x, y]): Point => (down === true ? [x + off, y] : [x, y + off])) };
        const points = course(moved, diagonal(off));
        const part = open(piece(points, 0, drawn));
        return stroke(part, look.paper, LINE + 8) + stroke(part, toneOf(look, tone), LINE + 6 * highlight) + (flow === undefined ? '' : dot(alongAt(points, flow), LINE * 0.62, look.paper, ` stroke="${look.ink}" stroke-width="5"`));
      })
      .join('');
  },
};
