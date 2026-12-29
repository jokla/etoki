/** Writes the numbers of Components that count, so that they read the same at every moment of the way. */

export interface NumberFormat {
  /** Written before and after the number exactly as given, spaces included. */
  prefix: string;
  suffix: string;
  decimals: number;
}

/** How many decimals a number was written with: 2.08 has 2. */
function decimalsOf(value: number): number {
  const [digits, exponent = '0'] = String(value).split('e') as [string, string?];
  return Math.max(0, (digits.split('.')[1]?.length ?? 0) - Number(exponent));
}

/** The format for a value with these Versions: as the author gave it, with the decimals of the most precise one. */
export function numberFormat(values: readonly number[], { prefix = '', suffix = '', decimals }: { prefix?: string | undefined; suffix?: string | undefined; decimals?: number | undefined }): NumberFormat {
  return { prefix, suffix, decimals: decimals ?? Math.max(0, ...values.map(decimalsOf)) };
}

/** A prefix that is only a currency, such as "$" or "US$", has the minus before it. */
const CURRENCY = /^\S*\p{Sc}$/u;

export function formatNumber(value: number, { prefix, suffix, decimals }: NumberFormat): string {
  const unit = 10 ** decimals;
  // A little more than it is: 1.005 is held as slightly less, and would be rounded down.
  const rounded = Math.round(Math.abs(value) * unit * (1 + 2 * Number.EPSILON)) / unit;
  const [whole, part] = rounded.toFixed(decimals).split('.') as [string, string?];
  const written = whole.replace(/\B(?=(\d{3})+$)/g, ',') + (part === undefined ? '' : `.${part}`);
  // What rounds to zero has no minus.
  const minus = value < 0 && rounded > 0 ? '-' : '';
  return CURRENCY.test(prefix) ? `${minus}${prefix}${written}${suffix}` : `${prefix}${minus}${written}${suffix}`;
}

/** The room for a number that counts between any of `values`: with the widest digit in every place, so nothing beside it ever has to move. */
export function widestNumber(values: readonly number[], format: NumberFormat, width: (text: string) => number): number {
  const digit = [...'0123456789'].reduce((widest, d) => (width(d) > width(widest) ? d : widest));
  const bare = { ...format, prefix: '', suffix: '' };
  return Math.max(...values.map((value) => width(`${format.prefix}${formatNumber(value, bare).replace(/\d/g, digit)}${format.suffix}`)));
}
