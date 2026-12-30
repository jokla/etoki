/**
 * Sine, cosine and exponential made of + − × ÷ only. JavaScript fixes those to the last bit, but leaves Math.sin and
 * Math.exp to each browser, and a sound effect has to be the same bytes in Node, on an iPad and in Firefox.
 * The polynomials are those of fdlibm, whose notice is:
 *
 * Copyright (C) 1993 by Sun Microsystems, Inc. All rights reserved.
 * Developed at SunSoft, a Sun Microsystems, Inc. business. Permission to use, copy, modify, and distribute this
 * software is freely granted, provided that this notice is preserved.
 */

/** The sine of `x` radians, and its cosine a quarter turn on. Exact to about 1e-15 for |x| below a million. */
function wave(x: number, quarter: number): number {
  const n = Math.round(x * 0.6366197723675814);
  // A quarter turn in two parts, so that taking away many of them loses nothing.
  const r = x - n * 1.5707963267341256 - n * 6.077100506506192e-11, z = r * r;
  const at = (((n + quarter) % 4) + 4) % 4;
  const v = at % 2 === 0
    ? r + r * z * (-0.16666666666666632 + z * (0.00833333333332249 + z * (-0.0001984126982985795 + z * (2.7557313707070068e-6 + z * (-2.5050760253406863e-8 + z * 1.58969099521155e-10)))))
    : 1 - z / 2 + z * z * (0.0416666666666666 + z * (-0.001388888888887411 + z * (2.480158728947673e-5 + z * (-2.7557314351390663e-7 + z * (2.087572321298175e-9 + z * -1.1359647557788195e-11)))));
  return at > 1 ? -v : v;
}
export const sin = (x: number) => wave(x, 0);
export const cos = (x: number) => wave(x, 1);

export function exp(x: number): number {
  if (x < -700) return 0;
  const k = Math.round(x * 1.4426950408889634);
  const hi = x - k * 0.6931471803691238, lo = k * 1.9082149292705877e-10, r = hi - lo, z = r * r;
  const c = r - z * (0.16666666666666602 + z * (-0.0027777777777015593 + z * (6.613756321437934e-5 + z * (-1.6533902205465252e-6 + z * 4.1381367970572385e-8))));
  let v = 1 - (lo - (r * c) / (2 - c) - hi);
  for (let i = k; i > 0; i--) v *= 2;
  for (let i = k; i < 0; i++) v /= 2;
  return v;
}

export const TAU = 6.283185307179586;
/** A ratio of levels from decibels. */
export const fromDb = (db: number) => exp(db * 0.11512925464970229);
