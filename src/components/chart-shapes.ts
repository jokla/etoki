/**
 * The named shapes of a chart's lines: curves for illustration, made from a few numbers. They are not
 * data, and a chart that has them carries no numbers (ADR 0015).
 */
import { bell, chance } from '../styles/chance.ts';
import { smooth } from '../styles/shapes.ts';

/** The numbers each shape is made from: what each is without one, and the least and most it can be. */
export const SHAPES = {
  wave: {
    level: { usual: 0, least: -Infinity, most: Infinity },
    height: { usual: 1, least: 0, most: Infinity },
    cycles: { usual: 5, least: 0, most: 20 },
    damping: { usual: 0, least: 0, most: 20 },
    noise: { usual: 0, least: 0, most: 1 },
  },
  rise: { from: { usual: 0, least: -Infinity, most: Infinity }, to: { usual: 1, least: -Infinity, most: Infinity }, steepness: { usual: 8, least: 0, most: 100 } },
  fall: { from: { usual: 1, least: -Infinity, most: Infinity }, to: { usual: 0, least: -Infinity, most: Infinity }, steepness: { usual: 8, least: 0, most: 100 } },
} as const;

export type ShapeName = keyof typeof SHAPES;
export type ShapeNumber = { [S in ShapeName]: keyof (typeof SHAPES)[S] }[ShapeName];
export const SHAPE_NAMES = Object.keys(SHAPES) as ShapeName[];
export const numbersOf = (shape: ShapeName) => Object.keys(SHAPES[shape]) as ShapeNumber[];

type Numbers = Partial<Record<ShapeNumber, number>>;

/** The height of a shape by how far along it is, 0 to 1. Its noise depends on `id` alone, so it stays in place while the numbers change. */
export function shapeAt(shape: ShapeName, numbers: Numbers, id: string): (along: number) => number {
  if (shape === 'wave') {
    const { level, height, cycles, damping, noise } = numbers as Record<ShapeNumber, number>;
    const uneven = noise > 0 ? noiseOf(id) : () => 0;
    return (t) => level + height * Math.exp(-damping * t) * (Math.sin(2 * Math.PI * cycles * t) + noise * uneven(t));
  }
  const { from, to, steepness } = numbers as Record<ShapeNumber, number>;
  return (t) => from + (to - from) * turn(t, steepness);
}

/** From 0 to 1 with a bend like an S, which is straight at a `steepness` of 0 and nearly upright at 100. */
function turn(t: number, steepness: number): number {
  if (steepness < 1e-6) return t;
  const bend = (x: number) => 1 / (1 + Math.exp(-steepness * (x - 0.5)));
  return (bend(t) - bend(0)) / (bend(1) - bend(0));
}

/** Two layers of chance, a coarse one and a fine one, each from place to place along a line. */
const LAYERS = [
  { places: 26, share: 0.65 },
  { places: 61, share: 0.35 },
];

/** Noise between -1 and 1 along a line. */
function noiseOf(id: string): (along: number) => number {
  const layers = LAYERS.map(({ places, share }) => {
    const random = chance(`${id}~${places}`);
    return { share, heights: Array.from({ length: places + 1 }, () => Math.max(-1, Math.min(1, 1.6 * bell(random)))) };
  });
  return (along) =>
    layers.reduce((sum, { share, heights }) => {
      const place = Math.min(1, Math.max(0, along)) * (heights.length - 1);
      const before = Math.min(heights.length - 2, Math.floor(place));
      return sum + share * (heights[before]! + (heights[before + 1]! - heights[before]!) * smooth(place - before));
    }, 0);
}
