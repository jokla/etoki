/**
 * Sine, cosine and exponential made of + − × ÷ only. JavaScript fixes those to the last bit, but leaves Math.sin and
 * Math.exp to each browser, and a sound effect has to be the same bytes in Node, on an iPad and in Firefox.
 * They are the Taylor series, with as many terms as a double can hold.
 */

/** 1 + z/(a(a+1)) + z²/(a(a+1)(a+2)(a+3)) + …, from a = `first` to `last` in twos: sine and cosine, but for a factor. */
function series(z: number, first: number, last: number): number {
  let v = 1;
  for (let n = last; n >= first; n -= 2) v = 1 + (z / (n * (n + 1))) * v;
  return v;
}

/** The sine of `x` radians, and its cosine a quarter turn on. Exact to about 1e-15 for |x| below a million. */
function wave(x: number, quarter: number): number {
  // A quarter turn in two parts, the first of 31 bits, so that taking away many of them loses nothing.
  const n = Math.round(x / 1.5707963267948966), r = x - n * 1.5707963267341256 - n * 6.077100506506192e-11;
  const at = (((n + quarter) % 4) + 4) % 4, v = at % 2 === 0 ? r * series(-r * r, 2, 18) : series(-r * r, 1, 17);
  return at > 1 ? -v : v;
}
export const sin = (x: number) => wave(x, 0);
export const cos = (x: number) => wave(x, 1);

export function exp(x: number): number {
  if (x < -700) return 0;
  // Whole powers of two apart, with ln 2 in two parts as above; the series does the rest.
  const k = Math.round(x / 0.6931471805599453), r = x - k * 0.6931471806019545 - k * -4.2009150726810846e-11;
  let v = 1;
  for (let n = 14; n > 0; n--) v = 1 + (r / n) * v;
  for (let i = k; i > 0; i--) v *= 2;
  for (let i = k; i < 0; i++) v /= 2;
  return v;
}

export const TAU = 6.283185307179586;
/** A ratio of levels from decibels. */
export const fromDb = (db: number) => exp(db * 0.11512925464970229);
