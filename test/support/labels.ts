/** Geometry checks on frame SVG, shared by frame-function tests. */

type Point = [number, number];
const crosses = (a: Point, b: Point, c: Point, d: Point) => {
  const side = (p: Point, q: Point, r: Point) => Math.sign((q[0] - p[0]) * (r[1] - p[1]) - (q[1] - p[1]) * (r[0] - p[0]));
  return side(a, b, c) !== side(a, b, d) && side(c, d, a) !== side(c, d, b);
};
/** A segment touches a box if an end is inside it or it crosses one of its sides. */
const touches = (p: Point, q: Point, [x, y, w, h]: [number, number, number, number]) => {
  const inside = ([px, py]: Point) => px >= x && px <= x + w && py >= y && py <= y + h;
  const corners: Point[] = [[x, y], [x + w, y], [x + w, y + h], [x, y + h]];
  return inside(p) || inside(q) || corners.some((c, i) => crosses(p, q, c, corners[(i + 1) % 4]!));
};

/**
 * Connection labels (text inside a connection element) whose box, estimated at 0.55 em
 * per character like the rest of Etoki, is touched by another connection's arrow.
 */
export function labelsCrossedByOtherArrows(doc: Document): string[] {
  const connections = [...doc.querySelectorAll('[data-etoki-id]')].filter((e) => e.querySelector(':scope > polyline') !== null || e.tagName === 'polyline');
  const lineOf = (e: Element) => (e.tagName === 'polyline' ? e : e.querySelector(':scope > polyline')!).getAttribute('points')!.split(' ').map((p) => p.split(',').map(Number) as Point);
  const out: string[] = [];
  for (const c of connections) {
    for (const t of c.querySelectorAll('text')) {
      const size = Number(t.getAttribute('font-size'));
      const width = t.textContent!.length * size * 0.55;
      const anchor = t.getAttribute('text-anchor') ?? 'start';
      const x = Number(t.getAttribute('x')) - (anchor === 'middle' ? width / 2 : anchor === 'end' ? width : 0);
      const labelBox: [number, number, number, number] = [x, Number(t.getAttribute('y')) - size * 0.8, width, size * 1.05];
      for (const other of connections) {
        if (other === c) continue;
        const points = lineOf(other);
        if (points.slice(1).some((q, i) => touches(points[i]!, q, labelBox))) out.push(`${c.getAttribute('data-etoki-id')} "${t.textContent}" × ${other.getAttribute('data-etoki-id')}`);
      }
    }
  }
  return out;
}
