/** Aurora: glass in front of coloured light, on a dark stage. */
import { alpha, lit } from '../colour.ts';
import { toneOf } from '../look.ts';
import { blob, box, lame, n, open, piece, river, smooth, spring } from '../shapes.ts';
import { comet, course, dot, fill, glyph, linear, placed, radial, stroke, uid, whole, type Material } from './material.ts';

/** Lights behind everything: where, how large (shares of the frame) and in which tone. */
const LIGHTS: readonly (readonly [x: number, y: number, r: number, tone: number])[] = [[0.1, 0.05, 0.62, 1], [0.92, 0.12, 0.55, 4], [0.62, 1.05, 0.6, 5], [0.05, 1, 0.42, 2]];

export const aurora: Material = {
  reach: 0.56,
  bare: true,
  panels: true,
  arrival: 1,
  ground: (look, colour, toned) => (toned ? look.surface : colour),
  backdrop(look, w, h) {
    const light = ([x, y, r, tone]: (typeof LIGHTS)[number], i: number) => {
      const [id, colour] = [`etoki-light${i}`, toneOf(look, tone)];
      return `<defs>${radial(id, [[0, alpha(colour, 0.42)], [0.35, alpha(colour, 0.2)], [0.7, alpha(colour, 0.05)], [1, alpha(colour, 0)]])}</defs><ellipse cx="${n(x * w)}" cy="${n(y * h)}" rx="${n(r * w)}" ry="${n(r * w * 0.72)}" fill="url(#${id})"/>`;
    };
    return whole(w, h, look.paper) + LIGHTS.map(light).join('');
  },
  emblem(look, { cx, cy, size, icon, tone, highlight, since, key }) {
    const [colour, id] = [toneOf(look, tone), uid(key)];
    const lift = (1 - spring(since, { bounce: 0.62, speed: 9 })) * 34;
    const shape = blob(lame(cx, cy, size * 0.46, size * 0.46, 4.4, 44));
    return (
      '<defs>' +
      radial(`${id}g`, [[0, alpha(colour, 0.5 + 0.4 * highlight)], [0.5, alpha(colour, 0.16 + 0.2 * highlight)], [1, alpha(colour, 0)]]) +
      linear(`${id}f`, [[0, alpha('#ffffff', 0.3)], [0.45, alpha('#ffffff', 0.09)], [1, alpha('#ffffff', 0.05)]], 'x1="0" y1="0" x2=".7" y2="1"') +
      linear(`${id}e`, [[0, alpha('#ffffff', 0.95)], [0.4, alpha('#ffffff', 0.18)], [0.75, alpha(colour, 0.35)], [1, colour]], 'x1="0" y1="0" x2="1" y2="1"') +
      `</defs><g transform="translate(0 ${n(lift)})">` +
      dot([cx, cy + size * 0.08], size * (0.86 + 0.14 * highlight), `url(#${id}g)`) +
      fill(shape, alpha(lit(colour, -0.28), 0.5)) +
      fill(shape, `url(#${id}f)`) +
      stroke(shape, `url(#${id}e)`, 2.2 + 3 * highlight) +
      `${placed(glyph(icon, { stroke: '#ffffff', fill: colour, width: 1.7, fillOpacity: 0.55 }), cx, cy, size * 0.52)}</g>`
    );
  },
  slab(look, { x, y, width, height, radius, tone, fill: given, highlight, key }) {
    const shape = box(x, y, width, height, Math.max(radius, Math.min(10, height / 4)));
    if (given !== undefined && given !== look.surface && tone === undefined) return fill(shape, given) + (highlight > 0 ? stroke(shape, '#ffffff', 3 * highlight) : '');
    const [colour, id] = [tone !== undefined ? toneOf(look, tone) : look.accent, uid(key)];
    return (
      '<defs>' +
      linear(`${id}s`, [[0, alpha('#ffffff', 0.15)], [0.5, alpha('#ffffff', 0.05)], [1, alpha('#ffffff', 0.035)]], 'x1="0" y1="0" x2=".5" y2="1"') +
      linear(`${id}t`, [[0, alpha('#ffffff', 0.6)], [0.35, alpha('#ffffff', 0.1)], [0.8, alpha(colour, 0.12)], [1, alpha(colour, 0.75)]], 'x1="0" y1="0" x2="1" y2="1"') +
      '</defs>' +
      fill(shape, alpha(look.paper, 0.35)) +
      fill(shape, `url(#${id}s)`) +
      stroke(shape, highlight > 0.5 ? look.accent : `url(#${id}t)`, 2 + 3 * highlight)
    );
  },
  link(look, link) {
    const { tones, drawn, highlight, flow, key, width, stops } = link;
    const points = course(link, river);
    const part = piece(points, 0, drawn);
    const [d, id] = [open(part), uid(key)];
    const paint = `url(#${id})`;
    const [from, to] = [stops[0]!, stops.at(-1)!];
    // In frame coordinates: a level line has no height for a gradient to be a share of.
    const ends = `gradientUnits="userSpaceOnUse" x1="${n(from[0])}" y1="${n(from[1])}" x2="${n(to[0])}" y2="${n(to[1])}"`;
    return (
      `<defs>${linear(id, [[0, toneOf(look, tones[0])], [1, toneOf(look, tones[1])]], ends)}</defs>` +
      stroke(d, paint, width * 5, ` opacity="${n(0.1 + 0.15 * highlight)}"`) +
      stroke(d, paint, width * 2.6, ' opacity=".2"') +
      stroke(d, paint, width * 0.85) +
      dot(part.at(-1)!, width * 1.25, '#ffffff', ` opacity="${n(smooth(drawn * 4))}"`) +
      comet(points, flow, '#ffffff', width * 1.8)
    );
  },
};
