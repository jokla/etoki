/** How a number that counts is written: the same at every moment, whatever it passes through. */
import { describe, expect, it } from 'vitest';
import { formatNumber, numberFormat, widestNumber } from '../src/components/numbers.ts';

describe('a written number', () => {
  it.each([
    [2.08, {}, '2'],
    [2.08, { decimals: 2 }, '2.08'],
    [2, { decimals: 2 }, '2.00'],
    [1200, { prefix: '$' }, '$1,200'],
    [30000, { suffix: '+' }, '30,000+'],
    [1234567.891, { decimals: 1 }, '1,234,567.9'],
    [999.96, { decimals: 1 }, '1,000.0'],
    [78, { suffix: ' %' }, '78 %'],
    [14, { prefix: 'about ', suffix: ' ms' }, 'about 14 ms'],
    // Halves go away from zero, also those that a computer holds as a little less.
    [0.5, {}, '1'],
    [1.005, { decimals: 2 }, '1.01'],
    [-2.5, {}, '-3'],
    [-1234.5, { decimals: 1 }, '-1,234.5'],
    [-5, { prefix: '$' }, '-$5'],
    [-5, { prefix: 'about ' }, 'about -5'],
    [-0.2, {}, '0'],
  ])('%d with %o is %s', (value, format, written) => {
    expect(formatNumber(value, { prefix: '', suffix: '', decimals: 0, ...format })).toBe(written);
  });

  it('has the decimals of its most precise Version, unless told otherwise', () => {
    expect(numberFormat([2, 1.32, 0.5], {})).toEqual({ prefix: '', suffix: '', decimals: 2 });
    expect(numberFormat([65, 78], { suffix: '%' })).toEqual({ prefix: '', suffix: '%', decimals: 0 });
    expect(numberFormat([0.0000001], {}).decimals).toBe(7);
    expect(numberFormat([2.08], { decimals: 1 }).decimals).toBe(1);
  });

  it('is given the room of the widest number it can pass through', () => {
    // A font where 4 is the widest digit.
    const width = (text: string) => [...text].reduce((sum, letter) => sum + (letter === '4' ? 3 : letter === ',' ? 1 : 2), 0);
    const format = { prefix: '', suffix: '', decimals: 0 };
    expect(widestNumber([0, 11], format, width)).toBe(6);
    expect(widestNumber([900, 1100], format, width)).toBe(13);
    expect(widestNumber([-20, 7], format, width)).toBe(8);
  });
});
