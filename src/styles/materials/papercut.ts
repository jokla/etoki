/** Papercut: sheets of paper with windows cut into them, lit from above. */
import { chance } from '../chance.ts';
import { alpha, hex, lch, lit } from '../colour.ts';
import { toneOf } from '../look.ts';
import { blob, box, closed, n, open, piece, river, spring, type Point } from '../shapes.ts';
import { barbs, comet, course, fill, glyph, placed, sameAs, scaled, shadow, stroke, tipOf, uid, whole, type Material } from './material.ts';

const SHEET = '#fffdf8';
const SHEETS = 4;

export const papercut: Material = {
  reach: 0.55,
  arrival: 1,
  backdrop(look, w, h) {
    const shade = lit(look.paper, -0.42);
    const hill = (level: number, height: number, key: string): Point[] => {
      const random = chance(key);
      const [a, b] = [random() * 6, random() * 6];
      return Array.from({ length: 49 }, (_, i) => {
        const x = (i / 48) * (w + 80) - 40;
        return [x, level + height * (Math.sin(x / 260 + a) * 0.6 + Math.sin(x / 117 + b) * 0.25)];
      });
    };
    const sheet = (edge: Point[], colour: string) => {
      const cut = (points: Point[]) => closed([[-60, h + 60], ...points, [w + 60, h + 60]]);
      return shadow((grow) => cut(edge.map(([x, y]) => [x, y - grow - 2])), shade, 20, 0.035) + fill(cut(edge), colour);
    };
    const tinted = (tone: number, by: number) => hex({ ...lch(toneOf(look, tone)), l: lch(look.paper).l - by, c: 0.035 + by * 0.35 });
    return whole(w, h, look.paper) + sheet(hill(h * 0.828, h * 0.037, 'a'), tinted(3, 0.025)) + sheet(hill(h * 0.993, h * 0.0083, 'c'), tinted(2, 0.09));
  },
  emblem(look, emblem) {
    const { cx, cy, size, icon, tone, highlight, since, key } = emblem;
    const [base, id] = [toneOf(look, tone), uid(key)];
    const random = chance(sameAs(emblem));
    const turn = random() * 6.3;
    const petals = 6 + Math.floor(random() * 3);
    const flower = (share: number, wave: number, grow = 0, down = 0) =>
      blob(
        Array.from({ length: petals * 6 }, (_, i): Point => {
          const angle = (i / (petals * 6)) * 2 * Math.PI;
          const r = size * 0.48 * share * (1 + wave * Math.cos(petals * angle + turn)) + grow;
          return [cx + r * Math.cos(angle), cy + down + r * Math.sin(angle)];
        }),
      );
    let svg = shadow((grow, down) => flower(0.98, 0.04, grow, down), lit(look.paper, -0.45), size * (0.1 + 0.06 * highlight)) + fill(flower(1, 0.04), SHEET);
    // Windows cut one into the next, each deeper sheet darker and in the shadow of the one above.
    for (let i = 0; i < SHEETS; i++) {
      const window = flower((0.87 - i * 0.125) * (0.55 + 0.45 * spring(since - 0.06 * i, { bounce: 0.6, speed: 10 })), 0.045 + 0.012 * i, 0);
      const edge = [14, 10, 6, 3].map((w) => stroke(window, lit(base, -0.4), w * (size / 170), ' opacity=".11" transform="translate(0 2)"')).join('');
      svg += `<clipPath id="${id}${i}"><path d="${window}"/></clipPath>${fill(window, lit(base, 0.13 - i * 0.09))}<g clip-path="url(#${id}${i})">${edge}</g>`;
    }
    if (icon !== undefined) {
      const shade = lit(base, -0.42);
      const cast = (opacity: number, down: number, width: number) => `<g opacity="${opacity}">${placed(glyph(icon, { stroke: shade, width, fillOpacity: 1 }), cx, cy + down, size * 0.46)}</g>`;
      const { c, h } = lch(base);
      svg +=
        `<g ${scaled(cx, cy, Math.max(0.01, spring(since - 0.2, { bounce: 0.5, speed: 11 })))}>${cast(0.16, size * 0.045, 3.4)}${cast(0.2, size * 0.028, 2.8)}` +
        `${placed(glyph(icon, { stroke: SHEET, fill: hex({ l: 0.83, c: Math.min(0.12, c), h }), width: 2.1, fillOpacity: 1 }), cx, cy, size * 0.46)}</g>`;
    }
    return svg + (highlight > 0.01 ? stroke(flower(1.09, 0.04), alpha(look.accent, highlight), size * 0.035) : '');
  },
  slab(look, { x, y, width, height, radius, tone, fill: given, highlight }) {
    const shape = (grow = 0, down = 0) => box(x - grow, y - grow + down, width + 2 * grow, height + 2 * grow, radius + grow);
    return shadow(shape, lit(look.paper, -0.45), Math.min(16, height * 0.15)) + fill(shape(), tone !== undefined ? toneOf(look, tone) : (given ?? SHEET)) + (highlight > 0.01 ? stroke(shape(), alpha(look.accent, highlight), 6) : '');
  },
  link(look, link) {
    const { tones, drawn, highlight, flow, width } = link;
    const points = course(link, river);
    const part = piece(points, 0, drawn);
    const ribbon = (down: number, colour: string, opacity: number, grow = 0) => {
      const draw = (line: readonly Point[]) => stroke(open(line.map(([x, y]) => [x, y + down])), colour, width * 2 + grow, opacity === 1 ? '' : ` opacity="${opacity}"`);
      return draw(part) + (drawn > 0.1 ? draw(barbs(tipOf(part), width * 4.4)) : '');
    };
    const shade = lit(look.paper, -0.45);
    return ribbon(9, shade, 0.06, 7) + ribbon(6, shade, 0.1, 2) + ribbon(0, lit(toneOf(look, tones[1]), highlight > 0 ? 0 : 0.02), 1) + comet(points, flow, '#ffffff', width * 1.4);
  },
};
