// Sums for the movements, on plain numbers: no three.js and no page, so that anything can use them.
// The first five and `way`, `flow` and `speed` are those of spike/logo/sensui/src/engine.js, in the git history at 2c91b19.
export const ease = {
  lin: (x) => x,
  io: (x) => (x < .5 ? 4 * x ** 3 : 1 - (-2 * x + 2) ** 3 / 2),
  in: (x) => x * x,
  out: (x) => 1 - (1 - x) ** 3,
  sine: (x) => .5 - Math.cos(Math.PI * x) / 2,
  spring: (x) => (x >= 1 ? 1 : 1 - Math.exp(-6.2 * x) * Math.cos(11 * x)),
};
/** 0 to 1 between two times. */
export const ramp = (t, a, b, e = ease.io) => e(Math.min(1, Math.max(0, (t - a) / (b - a))));
export const mix = (a, b, k) => a + (b - a) * k;
export const rad = (d) => (d * Math.PI) / 180;
/** Up from 0 to 1 at `top`, and down again. */
export const bump = (t, a, top, b, up = ease.out, down = ease.io) => ramp(t, a, top, up) * (1 - ramp(t, top, b, down));

/** Between two [time, value] points, with the slope at each. */
const curve = (t, [t0, a], [t1, b], m0, m1) => {
  const h = t1 - t0, u = (t - t0) / h;
  return (2 * u ** 3 - 3 * u * u + 1) * a + (u ** 3 - 2 * u * u + u) * h * m0 + (3 * u * u - 2 * u ** 3) * b + (u ** 3 - u * u) * h * m1;
};
const through = (t, pts, still, first) => {
  const n = pts.length; if (t <= pts[0][0]) return pts[0][1]; if (t >= pts[n - 1][0]) return pts[n - 1][1];
  let i = 0; while (t > pts[i + 1][0]) i++;
  const slope = (j) => { if (still && (j === 0 || j === n - 1)) return 0; if (j === 0 && first !== undefined) return first; const p = pts[Math.max(0, j - 1)], q = pts[Math.min(n - 1, j + 1)]; return (q[1] - p[1]) / (q[0] - p[0]); };
  return curve(t, pts[i], pts[i + 1], slope(i), slope(i + 1));
};
/** A number through [time, value] points without a stop in between; it rests only at the first and the last. */
export const flow = (t, pts) => through(t, pts, true);
/** A smooth way through [time, [x, y, z]] points; it is already moving at the first, at the speed `first` if given, and still moving at the last. */
export const way = (t, pts, first) => [0, 1, 2].map((c) => through(t, pts.map(([at, p]) => [at, p[c]]), false, first?.[c]));
/** Speed of a place that depends on time. */
export const speed = (f, t, h = .008) => { const a = f(Math.max(0, t - h)), b = f(t + h); return [0, 1, 2].map((c) => (b[c] - a[c]) / (t + h - Math.max(0, t - h))); };

// ---- turns, as quaternions [x, y, z, w] -----------------------------------------------------------
export const after = ([ax, ay, az, aw], [bx, by, bz, bw]) => [aw * bx + ax * bw + ay * bz - az * by, aw * by - ax * bz + ay * bw + az * bx, aw * bz + ax * by - ay * bx + az * bw, aw * bw - ax * bx - ay * by - az * bz];
const about = (axis, deg) => { const q = [0, 0, 0, Math.cos(rad(deg) / 2)]; q[axis] = Math.sin(rad(deg) / 2); return q; };
/** Degrees about x, y and z; about z first, as three.js does. */
export const turned = (x, y, z) => after(after(about(0, x), about(1, y)), about(2, z));
/** The shortest turn that points the x axis along v. */
export const towards = ([x, y, z]) => { const l = Math.hypot(x, y, z); if (l < 1e-9) return [0, 0, 0, 1]; const q = [0, -z / l, y / l, 1 + x / l], n = Math.hypot(...q); return q.map((c) => c / n); };
