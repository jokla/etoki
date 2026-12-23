/** Sketch: a pencil and five coloured ones. Every line is a movement of a hand (hand.ts). */
import { mixColour } from '../../display/list.ts';
import { bell, chance } from '../chance.ts';
import { contrast, lit } from '../colour.ts';
import { acrossBox, hand, ring, scribble } from '../hand.ts';
import { GRID } from '../icon.ts';
import { toneOf } from '../look.ts';
import { closed, n, open, piece, river, type Point } from '../shapes.ts';
import { alongAt, barbs, course, fill, once, sameAs, stroke, tipOf, whole, type Material } from './material.ts';

/** The way the hand slants when it colours in. */
const SLANT = -0.72;
/** Seconds to draw an emblem. */
const TIME = 0.95;

/** One coloured stroke back and forth, `until` a share of the way. */
const crayon = (points: readonly Point[], colour: string, width: number, until: number, opacity: number) =>
  until <= 0 ? '' : stroke(open(until < 1 ? piece(points, 0, until) : points), colour, width, ` opacity="${opacity}"`);

/** Of what is drawn from `from` to `to`, how much is there at `at`. */
const part = (at: number, from: number, to: number) => Math.min(1, Math.max(0, (at - from) / (to - from)));

export const sketch: Material = {
  reach: 0.58,
  askew: 0.7,
  arrival: 1.5,
  ground: (look, colour) => mixColour(look.paper, colour, 0.62),
  backdrop: (look, w, h) => whole(w, h, look.paper),
  over(look, w, h) {
    // Paper is rough and a pencil only touches its hills. In the colour of the paper, so it is seen only where something is drawn.
    const random = chance('tooth');
    const side = 240;
    let d = '';
    for (let i = 0; i < 1500; i++) {
      const [x, y, angle, length] = [random() * side, random() * side, random() * 6.3, 0.5 + random() * 2];
      d += `M${n(x)} ${n(y)}l${n(Math.cos(angle) * length)} ${n(Math.sin(angle) * length)}`;
    }
    return (
      `<defs><pattern id="etoki-tooth" width="${side}" height="${side}" patternUnits="userSpaceOnUse" patternTransform="rotate(11)">${stroke(d, look.paper, 1.15)}</pattern></defs>` +
      `<rect width="${w}" height="${h}" fill="url(#etoki-tooth)" opacity=".8"/>`
    );
  },
  emblem(look, emblem) {
    const { cx, cy, size, icon, tone, highlight, since, key } = emblem;
    const [colour, id] = [toneOf(look, tone), sameAs(emblem)];
    const at = Math.min(1, since / TIME);
    const k = size / 190;
    const draw = () => {
      const random = chance(id);
      const [dx, dy, lean] = [bell(random) * size * 0.03, bell(random) * size * 0.03 + size * 0.02, SLANT + bell(random) * 0.1];
      const r = size * 0.45;
      const patch = scribble(cx + dx, cy + dy, r * 1.02, r * 0.93, 9.5 * k, lean, `${id}a`);
      const shade = scribble(cx + dx + r * 0.2, cy + dy + r * 0.28, r * 0.66, r * 0.55, 10.5 * k, lean + 0.5, `${id}b`);
      // First the thing itself, then colour over it, as people do.
      const lines = icon?.paths.flatMap((p) => p.points) ?? [];
      const grid = (size * 0.66) / GRID;
      const inked = part(at, 0, 0.62) * lines.length;
      const mark = lines
        .map((line, i) => {
          const until = part(inked, i, i + 1);
          if (until <= 0) return '';
          const points = line.map(([x, y]): Point => [cx + (x - GRID / 2) * grid, cy + (y - GRID / 2) * grid]);
          return fill(hand(points, 7.4 * k, `${id}${i}`, { wander: 0.75, over: 1.6 * k, until }), look.ink) + fill(hand(points, 3.1 * k, `${id}${i}again`, { wander: 1.7, over: 4 * k, until }), look.ink, ' opacity=".55"');
        })
        .join('');
      const rings = highlight <= 0.01 ? '' : [0, 1].map((i) => fill(hand(ring(cx, cy, size * (0.6 + 0.02 * i), size * (0.57 - 0.012 * i), `${key}${i}`), 6 * k, `${key}ring${i}`, { wander: 1.3, until: Math.min(1, highlight * 2 - i) }), look.accent)).join('');
      return crayon(patch, colour, 8.2 * k, part(at, 0.3, 0.8), 0.72) + crayon(shade, lit(colour, -0.08), 7 * k, part(at, 0.72, 1), 0.6) + mark + rings;
    };
    return at === 1 && (highlight === 0 || highlight === 1) ? once(['sketch emblem', id, cx, cy, size, highlight, highlight > 0 ? key : '', colour, look.ink, look.accent, icon?.paths.map((p) => p.d)].join(), draw) : draw();
  },
  slab(look, { x, y, width, height, tone, fill: given, highlight, key }) {
    const draw = () => {
      const colour = tone !== undefined ? toneOf(look, tone) : given;
      const plain = colour === undefined || contrast(colour, look.paper) < 1.12;
      const k = Math.min(1, height / 90);
      const corners: Point[] = [[x, y], [x + width, y], [x + width, y + height], [x, y + height]];
      const outline = [...corners, corners[0]!];
      const ink = highlight > 0.5 ? look.accent : look.ink;
      const pencil = Math.max(0.6, k);
      return (
        fill(closed(corners), look.paper) +
        (plain ? '' : crayon(scribble(x + width / 2, y + height / 2, width / 2, height / 2, 9 * pencil, SLANT, key, acrossBox(width - 4, height - 4, SLANT)), colour, 7.5 * pencil, 1, 0.62)) +
        fill(hand(outline, 4.2 + 3 * highlight, key, { wander: 0.8, over: 6 * k }), ink) +
        fill(hand(outline, 2.2, `${key}again`, { wander: 1.5, over: 11 * k }), ink, ' opacity=".5"')
      );
    };
    return highlight === 0 || highlight === 1 ? once(['sketch slab', x, y, width, height, tone, given, highlight, key, look.ink, look.paper, look.accent, look.tones].join(), draw) : draw();
  },
  link(look, link) {
    const { drawn, highlight, flow, key, width, tones } = link;
    const points = course(link, river);
    const colour = highlight > 0.5 ? look.accent : look.ink;
    const [a, tip, b] = barbs(tipOf(points), width * 4.8);
    const until = part(drawn, 0, 0.8);
    const barb = (points: Point[], from: number, name: string) => {
      const share = part(drawn, from, from + 0.1);
      return share <= 0 ? '' : fill(hand(points, width * 0.95, key + name, { over: 2, until: share }), colour);
    };
    return (
      fill(hand(points, width * 0.95, key, { wander: 1.4, until }), colour) +
      fill(hand(points, width * 0.4, `${key}again`, { wander: 2.2, over: 5, until }), colour, ' opacity=".5"') +
      barb([a, tip], 0.8, '1') +
      barb([tip, b], 0.9, '2') +
      (flow === undefined ? '' : crayon(scribble(...alongAt(points, flow), width * 2.6, width * 2.6, width * 0.8, SLANT, key), toneOf(look, tones[1]), width * 0.9, 1, 1))
    );
  },
  line(_look, { points, colour, width, arrow, key }) {
    const head = (points: readonly Point[], name: string) => {
      const [a, tip, b] = barbs(tipOf(points), 7 + width * 3);
      return fill(hand([a, tip, b], width, key + name, { over: 1 }), colour);
    };
    return fill(hand(points, width, key, { wander: 0.9 }), colour) + (arrow === undefined ? '' : head(points, 'end')) + (arrow === 'both' ? head([...points].reverse(), 'start') : '');
  },
  underline: (look, x, y, width, since, key) => fill(hand([[x, y], [x + width * 0.5, y - 5], [x + width, y - 2]], 7, key, { wander: 1.2, until: Math.min(1, since / 0.5) }), look.accent),
};
