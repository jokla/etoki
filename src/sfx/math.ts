/**
 * Bit-exact deterministic IEEE-754 math and PRNG primitives for procedural audio.
 *
 * ECMAScript allows `Math.sin`, `Math.cos`, `Math.exp`, `Math.log`, and `Math.pow`
 * to differ by 1 ULP across JS engines (V8, JavaScriptCore on iPad, SpiderMonkey).
 * All functions here use exclusively IEEE-754 exact operations (`+`, `-`, `*`, `/`,
 * `Math.floor`, `Math.abs`, `Math.sqrt`, 32-bit integer ops), guaranteeing byte-identical
 * 48 kHz stereo PCM across Node, Chromium, Firefox, and iPad Safari.
 */

export const SAMPLE_RATE = 48_000;
export const PI = 3.141592653589793;
export const TAU = 6.283185307179586;

const INV_PIO2 = 0.6366197723675814; // 2 / pi
// Cody-Waite split of pi/2 for exact range reduction
const PIO2_HI = 1.5707963267341256;
const PIO2_LO = 6.077100506506192e-11;

const INV_LN2 = 1.4426950408889634;
const LN2_HI = 0.6931471803691238;
const LN2_LO = 1.9082149292705877e-10;
const SQRT2 = 1.4142135623730951;
const SQRT1_2 = 0.7071067811865476;

function sinPoly(r: number): number {
  const r2 = r * r;
  return (
    r *
    (1 +
      r2 *
        (-1 / 6 +
          r2 *
            (1 / 120 +
              r2 *
                (-1 / 5040 +
                  r2 * (1 / 362880 + r2 * (-1 / 39916800 + (r2 * 1) / 6227020800))))))
  );
}

function cosPoly(r: number): number {
  const r2 = r * r;
  return (
    1 +
    r2 *
      (-0.5 +
        r2 *
          (1 / 24 +
            r2 *
              (-1 / 720 +
                r2 *
                  (1 / 40320 +
                    r2 * (-1 / 3628800 + r2 * (1 / 479001600 - r2 / 87178291200))))))
  );
}

/** Deterministic sine, max error < 3e-14 across audio range, bit-exact everywhere. */
export function detSin(x: number): number {
  const k = Math.floor(x * INV_PIO2 + 0.5);
  const r = x - k * PIO2_HI - k * PIO2_LO;
  const q = ((k % 4) + 4) % 4;
  if (q === 0) return sinPoly(r);
  if (q === 1) return cosPoly(r);
  if (q === 2) return -sinPoly(r);
  return -cosPoly(r);
}

/** Deterministic cosine, max error < 3e-14 across audio range, bit-exact everywhere. */
export function detCos(x: number): number {
  const k = Math.floor(x * INV_PIO2 + 0.5);
  const r = x - k * PIO2_HI - k * PIO2_LO;
  const q = ((k % 4) + 4) % 4;
  if (q === 0) return cosPoly(r);
  if (q === 1) return -sinPoly(r);
  if (q === 2) return -cosPoly(r);
  return sinPoly(r);
}

/** Deterministic tangent on (-pi/2, pi/2). */
export function detTan(x: number): number {
  return detSin(x) / detCos(x);
}

/** Exact IEEE-754 scaling by 2^k without Math.pow. */
function scalePow2(val: number, k: number): number {
  let out = val;
  let rem = k;
  while (rem >= 512) {
    out *= 1.3407807929942597e154; // 2^512
    rem -= 512;
  }
  while (rem <= -512) {
    out *= 7.458340731200207e-155; // 2^-512
    rem += 512;
  }
  if (rem > 0) {
    let base = 2;
    let e = rem;
    while (e > 0) {
      if ((e & 1) !== 0) out *= base;
      base *= base;
      e >>= 1;
    }
  } else if (rem < 0) {
    let base = 0.5;
    let e = -rem;
    while (e > 0) {
      if ((e & 1) !== 0) out *= base;
      base *= base;
      e >>= 1;
    }
  }
  return out;
}

/** Deterministic exp(x), max relative error < 1e-14, bit-exact everywhere. */
export function detExp(x: number): number {
  if (x <= -745) return 0;
  if (x >= 709) return 1e308;
  const k = Math.floor(x * INV_LN2 + 0.5);
  const r = x - k * LN2_HI - k * LN2_LO;
  const p =
    1 +
    r *
      (1 +
        r *
          (0.5 +
            r *
              (1 / 6 +
                r *
                  (1 / 24 +
                    r *
                      (1 / 120 +
                        r *
                          (1 / 720 +
                            r *
                              (1 / 5040 +
                                r *
                                  (1 / 40320 +
                                    r *
                                      (1 / 362880 +
                                        r * (1 / 3628800 + r / 39916800))))))))));
  return scalePow2(p, k);
}

/** Deterministic natural log ln(x) for x > 0, max error < 2e-14, bit-exact everywhere. */
export function detLog(x: number): number {
  if (x <= 0) return -1e308;
  let m = x;
  let k = 0;
  // Normalize m into [sqrt(1/2), sqrt(2)] using exact powers of 2
  while (m >= 1024) {
    m *= 1 / 1024;
    k += 10;
  }
  while (m < 1 / 1024) {
    m *= 1024;
    k -= 10;
  }
  while (m >= SQRT2) {
    m *= 0.5;
    k += 1;
  }
  while (m < SQRT1_2) {
    m *= 2;
    k -= 1;
  }
  const u = (m - 1) / (m + 1);
  const u2 = u * u;
  const poly =
    2 *
    u *
    (1 +
      u2 *
        (1 / 3 +
          u2 *
            (1 / 5 +
              u2 * (1 / 7 + u2 * (1 / 9 + u2 * (1 / 11 + u2 * (1 / 13 + u2 / 15)))))));
  return poly + k * LN2_HI + k * LN2_LO;
}

/** Deterministic log10(x) for x > 0. */
export function detLog10(x: number): number {
  return detLog(x) * 0.4342944819032518;
}

/** Deterministic power a^b for a >= 0. */
export function detPow(a: number, b: number): number {
  if (b === 0) return 1;
  if (a <= 0) return 0;
  if (b === 1) return a;
  if (b === 2) return a * a;
  if (b === 0.5) return Math.sqrt(a);
  return detExp(b * detLog(a));
}

/** Deterministic hyperbolic tangent. */
export function detTanh(x: number): number {
  if (x > 18) return 1;
  if (x < -18) return -1;
  const ax = Math.abs(x);
  const e = detExp(-2 * ax);
  const res = (1 - e) / (1 + e);
  return x < 0 ? -res : res;
}

/** Convert decibels to linear gain deterministically. */
export function dbToGain(db: number): number {
  return detExp(db * 0.11512925464970229); // ln(10)/20
}

/** Convert linear amplitude to decibels deterministically. */
export function gainToDb(gain: number): number {
  return 20 * detLog10(Math.max(1e-18, gain));
}

export function clamp(x: number, lo: number, hi: number): number {
  return x < lo ? lo : x > hi ? hi : x;
}

export function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = clamp((x - edge0) / (edge1 - edge0), 0, 1);
  return t * t * (3 - 2 * t);
}

/**
 * Deterministic Xoshiro128** PRNG seeded with SplitMix32.
 * Bit-identical across all JavaScript engines and CPU architectures.
 */
export class Rng {
  private s0: number;
  private s1: number;
  private s2: number;
  private s3: number;
  private spare = 0;
  private hasSpare = false;
  // Paul Kellet pink noise state
  private p0 = 0;
  private p1 = 0;
  private p2 = 0;
  private p3 = 0;
  private p4 = 0;
  private p5 = 0;
  private p6 = 0;

  constructor(seed: number) {
    let z = seed >>> 0;
    const splitmix = (): number => {
      z = (z + 0x9e3779b9) | 0;
      let t = z;
      t = Math.imul(t ^ (t >>> 16), 0x85ebca6b);
      t = Math.imul(t ^ (t >>> 13), 0xc2b2ae35);
      return (t ^ (t >>> 16)) >>> 0;
    };
    this.s0 = splitmix() || 1;
    this.s1 = splitmix() || 2;
    this.s2 = splitmix() || 3;
    this.s3 = splitmix() || 4;
  }

  /** Unsigned 32-bit integer. */
  nextU32(): number {
    const result = Math.imul(rotl(Math.imul(this.s1, 5), 7), 9) >>> 0;
    const t = (this.s1 << 9) | 0;
    this.s2 ^= this.s0;
    this.s3 ^= this.s1;
    this.s1 ^= this.s2;
    this.s0 ^= this.s3;
    this.s2 ^= t;
    this.s3 = rotl(this.s3, 11);
    return result;
  }

  /** Uniform float in [0, 1). */
  next(): number {
    return this.nextU32() * 2.3283064365386963e-10; // 2^-32
  }

  /** Uniform float in [-1, 1). */
  signed(): number {
    return this.next() * 2 - 1;
  }

  /** Uniform float in [lo, hi). */
  range(lo: number, hi: number): number {
    return lo + (hi - lo) * this.next();
  }

  /** Standard normal N(0, 1) via deterministic Marsaglia polar transform. */
  gaussian(): number {
    if (this.hasSpare) {
      this.hasSpare = false;
      return this.spare;
    }
    let u = 0;
    let v = 0;
    let s = 0;
    do {
      u = this.signed();
      v = this.signed();
      s = u * u + v * v;
    } while (s >= 1 || s <= 1e-12);
    const mul = Math.sqrt((-2 * detLog(s)) / s);
    this.spare = v * mul;
    this.hasSpare = true;
    return u * mul;
  }

  /** Smooth 1/f pink noise (Paul Kellet 7-pole approximation, RMS ~0.18). */
  pink(): number {
    const w = this.signed();
    this.p0 = 0.99886 * this.p0 + w * 0.0555179;
    this.p1 = 0.99332 * this.p1 + w * 0.0750759;
    this.p2 = 0.96900 * this.p2 + w * 0.1538520;
    this.p3 = 0.86650 * this.p3 + w * 0.3104856;
    this.p4 = 0.55000 * this.p4 + w * 0.5329522;
    this.p5 = -0.7616 * this.p5 - w * 0.0168980;
    const out = this.p0 + this.p1 + this.p2 + this.p3 + this.p4 + this.p5 + this.p6 + w * 0.5362;
    this.p6 = w * 0.115926;
    return out * 0.11;
  }
}

function rotl(x: number, k: number): number {
  return ((x << k) | (x >>> (32 - k))) | 0;
}
