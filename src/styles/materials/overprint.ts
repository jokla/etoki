/** Overprint: a few inks, printed one after another and never quite in register. */
import { chance } from '../chance.ts';
import { alpha, contrast, overprint as mix } from '../colour.ts';
import { toneOf, TONES, type Look } from '../look.ts';
import { blob, box, lame, n, open, piece, river, smooth, spring } from '../shapes.ts';
import { barbs, comet, course, fill, glyph, placed, sameAs, stroke, tipOf, whole, type Material } from './material.ts';

const MULTIPLY = 'style="mix-blend-mode:multiply"';

/** Five tones from three inks: each ink alone, then two of their overlaps. */
const platesOf = ([a, b, c]: readonly string[]) => [[a!], [b!], [c!], [a!, b!], [b!, c!]];
const plates = (look: Look, tone: number) => platesOf(look.inks!)[(tone - 1) % TONES]!;
/** The tones that three inks make. */
export const tonesOfInks = (inks: readonly string[]) => platesOf(inks).map((plate) => plate.reduce(mix));

/** Dots that shrink across a shape: how one ink makes a gradient. */
function halftone(cx: number, cy: number, r: number, angle: number, pitch: number, from: number, to: number): string {
  const [c, s] = [Math.cos(0.26), Math.sin(0.26)];
  const steps = Math.ceil((r * 1.1) / pitch);
  let d = '';
  for (let i = -steps; i <= steps; i++) {
    for (let j = -steps; j <= steps; j++) {
      const [u, v] = [(i + (j % 2) / 2) * pitch, j * pitch * 0.866];
      const [x, y] = [u * c - v * s, u * s + v * c];
      const across = (x * Math.cos(angle) + y * Math.sin(angle)) / r / 2 + 0.5;
      const q = pitch * (from + (to - from) * across);
      if (q > 0.6 && Math.hypot(x, y) + q < r) d += `M${n(cx + x - q)} ${n(cy + y)}a${n(q)} ${n(q)} 0 1 0 ${n(2 * q)} 0a${n(q)} ${n(q)} 0 1 0 ${n(-2 * q)} 0`;
    }
  }
  return d;
}

export const overprint: Material = {
  reach: 0.56,
  offset: true,
  arrival: 1,
  backdrop(look, w, h) {
    const random = chance('grain');
    let d = '';
    for (let i = 0; i < 500; i++) d += `M${n(random() * w)} ${n(random() * h)}h${n(1 + random() * 2.4)}`;
    return `${whole(w, h, look.paper)}<path d="${d}" stroke="${look.ink}" stroke-width="1.6" opacity=".16"/>`;
  },
  emblem(look, emblem) {
    const { cx, cy, size, icon, tone, highlight, since } = emblem;
    const inks = plates(look, tone);
    const random = chance(sameAs(emblem));
    const [r, slope] = [size * 0.47, -2.2 + random()];
    const disc = (r: number) => blob(lame(cx, cy, r, r, 2, 24));
    // Each ink slides in from its own side and settles a few pixels out of place.
    const passes = inks.map((ink, i) => {
      const from = random() * 6.3;
      const there = spring(since - i * 0.13, { bounce: 0.72, speed: 9 });
      const off = (1 - there) * 90 + size * 0.02;
      return `<g ${MULTIPLY} transform="translate(${n(Math.cos(from) * off)} ${n(Math.sin(from) * off)})" opacity="${n(smooth(there * 1.6))}">${fill(i === 0 ? disc(r) : halftone(cx, cy, r, slope, size * 0.056, 0.12, 0.66), ink)}</g>`;
    });
    // One ink alone gets a second in small dots, for a side in shade.
    const second = look.inks![tone % look.inks!.length]!;
    const dots = inks.length > 1 ? '' : `<g ${MULTIPLY}>${fill(halftone(cx + size * 0.02, cy + size * 0.02, r, slope + 0.6, size * 0.05, -0.12, 0.4), second, ` opacity="${n(smooth(since * 4 - 0.6))}"`)}</g>`;
    const mark =
      icon === undefined
        ? ''
        : `<g opacity="${n(smooth(since * 4 - 1))}">` +
          placed(glyph(icon, { stroke: look.paper, width: 4.6, fillOpacity: 1 }), cx, cy, size * 0.54) +
          placed(glyph(icon, { stroke: look.ink, width: 1.9, fillOpacity: 0 }), cx + size * 0.012, cy + size * 0.012, size * 0.54) +
          '</g>';
    return passes.join('') + dots + mark + (highlight > 0.01 ? stroke(disc(r + size * 0.085), alpha(look.ink, highlight), size * 0.035) : '');
  },
  slab(look, { x, y, width, height, tone, fill: given, highlight }) {
    const colour = tone !== undefined ? toneOf(look, tone) : (given ?? look.paper);
    const off = contrast(colour, look.paper) < 1.25 ? 0 : Math.min(5, width * 0.03);
    // A sheet of paper first: inks mix with each other, never with what a box covers.
    return (
      fill(box(x, y, width, height, 0), look.paper) +
      fill(box(x + off, y + off, width - off / 2, height - off / 2, 0), colour) +
      stroke(box(x, y, width, height, 0), highlight > 0.5 ? look.accent : look.ink, 3 + 4 * highlight)
    );
  },
  link(look, link) {
    const { drawn, highlight, flow, width } = link;
    const points = course(link, river);
    const part = piece(points, 0, drawn);
    const first = look.inks![0]!;
    return (
      stroke(open(part.map(([x, y]) => [x + 4, y + 5])), first, width * 1.1, ` ${MULTIPLY} opacity="${highlight > 0 ? 1 : 0.85}"`) +
      stroke(open(part), look.ink, width * 0.75) +
      (drawn > 0.1 ? stroke(open(barbs(tipOf(part), width * 4)), look.ink, width * 0.75) : '') +
      comet(points, flow, first, width * 2.4)
    );
  },
};
