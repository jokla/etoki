/** The named shapes a chart draws illustrations with: the same every time, and able to settle and to collapse. */
import { describe, expect, it } from 'vitest';
import { shapeAt } from '../src/components/chart-shapes.ts';

const along = Array.from({ length: 401 }, (_, i) => i / 400);
const spread = (ys: number[]) => Math.max(...ys) - Math.min(...ys);
const wave = { level: 2, height: 1, cycles: 7, damping: 0, noise: 0 };

describe('a wave', () => {
  it('swings about its level, as often and as far as it says', () => {
    const ys = along.map(shapeAt('wave', wave, 'calm'));
    expect(Math.max(...ys)).toBeCloseTo(3, 2);
    expect(Math.min(...ys)).toBeCloseTo(1, 2);
    const ups = ys.filter((y, i) => i > 0 && ys[i - 1]! <= 2 && y > 2);
    expect(ups).toHaveLength(7);
  });

  it('settles at its level with damping, noise and all', () => {
    const ys = along.map(shapeAt('wave', { ...wave, damping: 5, noise: 0.5 }, 'calm'));
    expect(spread(ys.slice(0, 60))).toBeGreaterThan(1);
    expect(spread(ys.slice(-60))).toBeLessThan(0.05);
    expect(ys.at(-1)).toBeCloseTo(2, 1);
  });

  it('has noise that is the same every time and differs from id to id', () => {
    const noisy = { ...wave, noise: 0.4 };
    const ys = (id: string) => along.map(shapeAt('wave', noisy, id));
    expect(ys('calm')).toEqual(ys('calm'));
    expect(ys('calm')).not.toEqual(ys('other'));
    const bare = along.map(shapeAt('wave', wave, 'calm'));
    const off = ys('calm').map((y, i) => y - bare[i]!);
    expect(spread(off)).toBeGreaterThan(0.3);
    expect(Math.max(...off.map(Math.abs))).toBeLessThanOrEqual(0.4);
    // It is a line one could draw, not a cloud: small steps lead to near places.
    expect(Math.max(...off.slice(1).map((y, i) => Math.abs(y - off[i]!)))).toBeLessThan(0.1);
  });

  it('keeps its noise in place while its numbers change', () => {
    const noise = (height: number, cycles: number) => {
      const [a, b] = [{ ...wave, height, cycles, noise: 0.4 }, { ...wave, height, cycles }].map((numbers) => along.map(shapeAt('wave', numbers, 'calm')));
      return a!.map((y, i) => (y - b![i]!) / height);
    };
    noise(1, 7).forEach((y, i) => expect(noise(0.2, 3)[i]).toBeCloseTo(y));
  });
});

describe('a rise and a fall', () => {
  it('go from one level to the other', () => {
    for (const [name, from, to] of [['rise', 1, 5], ['fall', 5, 1]] as const) {
      for (const steepness of [0, 8, 60]) {
        const ys = along.map(shapeAt(name, { from, to, steepness }, 'x'));
        expect([ys[0], ys[200], ys.at(-1)]).toEqual([expect.closeTo(from), expect.closeTo(3), expect.closeTo(to)]);
        ys.slice(1).forEach((y, i) => expect((y - ys[i]!) * (to - from)).toBeGreaterThanOrEqual(0));
      }
    }
  });

  it('are straight without steepness, and collapse at once with much of it', () => {
    const share = (steepness: number) => along.map(shapeAt('fall', { from: 1, to: 0, steepness }, 'x')).filter((y) => y > 0.05 && y < 0.95).length / along.length;
    expect(share(0)).toBeCloseTo(0.9, 1);
    expect(share(50)).toBeLessThan(0.15);
    // A level: nothing falls while both ends are the same.
    expect(spread(along.map(shapeAt('fall', { from: 1, to: 1, steepness: 50 }, 'x')))).toBeCloseTo(0);
  });
});
