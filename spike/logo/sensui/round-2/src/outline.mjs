// Points to SVG outlines. Each drawing's own shapes are in drawings/, one file per drawing.
const f = (n) => String(+n.toFixed(3));
export const circle = (cx, cy, r) => `M${f(cx - r)} ${f(cy)}a${f(r)} ${f(r)} 0 1 0 ${f(2 * r)} 0a${f(r)} ${f(r)} 0 1 0 ${f(-2 * r)} 0Z`;
/** A pill, or a box with round corners, around its middle. */
export const pill = (cx, cy, w, h, r = Math.min(w, h) / 2) => {
  const a = `a${f(r)} ${f(r)} 0 0 1`, x = w - 2 * r, y = h - 2 * r;
  return `M${f(cx - w / 2 + r)} ${f(cy - h / 2)}h${f(x)}${a} ${f(r)} ${f(r)}v${f(y)}${a} ${f(-r)} ${f(r)}h${f(-x)}${a} ${f(-r)} ${f(-r)}v${f(-y)}${a} ${f(r)} ${f(-r)}Z`;
};
/** A closed line through points `x,y x,y ...`; `r` rounds the corners that point outwards. */
export const shape = (points, r = 0) => {
  const p = points.trim().split(/\s+/).map((s) => s.split(',').map(Number)), n = p.length;
  const area = p.reduce((s, [x, y], i) => { const [u, v] = p[(i + 1) % n]; return s + x * v - u * y; }, 0);
  return p.map((b, i) => {
    const a = p[(i + n - 1) % n], c = p[(i + 1) % n], to = (q) => { const d = Math.hypot(q[0] - b[0], q[1] - b[1]), k = Math.min(r, d / 2) / d; return `${f(b[0] + (q[0] - b[0]) * k)} ${f(b[1] + (q[1] - b[1]) * k)}`; };
    const outer = ((b[0] - a[0]) * (c[1] - b[1]) - (b[1] - a[1]) * (c[0] - b[0])) * area > 0;
    return `${i ? 'L' : 'M'}${r && outer ? `${to(a)}Q${f(b[0])} ${f(b[1])} ${to(c)}` : b.map(f).join(' ')}`;
  }).join('') + 'Z';
};
