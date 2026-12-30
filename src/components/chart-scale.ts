/** The scale of a chart: what turns a value into a place along its axis. */
export interface Scale {
  min: number;
  max: number;
  /** 0 at the start of the axis, 1 at its end. */
  at(value: number): number;
}

/**
 * The scale that holds all of `values`, which are those of every Version, so that it never moves
 * during a change. It starts at zero: an amount drawn as a length would mislead otherwise. `max` widens it.
 */
export function scaleFromZero(values: readonly number[], max = 0): Scale {
  // Where everything is zero, any end does.
  const end = Math.max(max, ...values) || 1;
  return { min: 0, max: end, at: (value) => value / end };
}

/** How far apart the numbers along an axis are: 1, 2 or 5 times a power of ten, not finer than `finest`, with at most `most` steps from `low` to `high`. */
export function stepFor(low: number, high: number, most: number, finest = 0): number {
  for (let power = Math.floor(Math.log10((high - low) / most)); ; power++) {
    for (const digit of [1, 2, 5]) {
      const step = tidy(digit * 10 ** power);
      if (step >= finest && Math.ceil(high / step - TINY) - Math.floor(low / step + TINY) <= most) return step;
    }
  }
}

const TINY = 1e-9;
/** Without what a computer adds to a decimal: 0.30000000000000004 is 0.3. To as many digits as it keeps, so that large numbers stay apart. */
const tidy = (value: number) => Number(value.toPrecision(15));
/** The multiples of `step` from one to another. */
export const multiples = (step: number, first: number, last: number): number[] => Array.from({ length: Math.max(0, last - first + 1) }, (_, i) => tidy((first + i) * step));
export const within = (step: number, low: number, high: number): number[] => multiples(step, Math.ceil(low / step - TINY), Math.floor(high / step + TINY));

/**
 * The scale of a line, which has a place and no length, so it may start elsewhere than at zero; its
 * `numbers` then have to be written. It ends at numbers on both sides. `low` and `high` hold every
 * Version, and `min` and `max` can only widen it.
 */
export function scaleAround(low: number, high: number, { min, max, most, finest }: { min?: number | undefined; max?: number | undefined; most: number; finest?: number | undefined }): Scale & { numbers: number[] } {
  let [start, end] = [Math.min(low, min ?? low), Math.max(high, max ?? high)];
  // Zero belongs to it where it is not far off: only what is high up and moves little would be flat from there.
  const far = end - start < Math.max(Math.abs(start), Math.abs(end)) / 2 && end > start;
  if (!far && min === undefined) start = Math.min(start, 0);
  if (!far && max === undefined) end = Math.max(end, 0);
  if (start === end) end = start + 1;
  const step = stepFor(start, end, most, finest);
  const numbers = multiples(step, Math.floor(start / step + TINY), Math.ceil(end / step - TINY));
  return { ...between(numbers[0]!, numbers.at(-1)!), numbers };
}

/** The scale of an illustration. It says no numbers, so zero is always on it, with a little room beyond the lines. */
export function scaleWithZero(low: number, high: number, { min = 0, max = 0 }: { min?: number | undefined; max?: number | undefined }): Scale {
  const [start, end] = [Math.min(0, low), Math.max(0, high)];
  const room = (end - start || 1) * 0.09;
  return between(Math.min(min, start < 0 ? start - room : 0), Math.max(max, end > 0 || start === 0 ? end + room : 0));
}

const between = (min: number, max: number): Scale => ({ min, max, at: (value) => (value - min) / (max - min) });
