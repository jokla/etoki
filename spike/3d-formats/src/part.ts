/**
 * One parametric Part, an open enclosure with a vented floor and screw bosses, made in five ways
 * from the same parameters: as a signed distance field (SDF), and as exact solids. Millimetres, z up.
 */
export interface Params { width: number; depth: number; height: number; wall: number; corner: number; columns: number; rows: number; vent: number }
export const DEFAULTS: Params = { width: 100, depth: 60, height: 24, wall: 3, corner: 8, columns: 8, rows: 5, vent: 2 };

/** The only solid the Part needs: a rectangle with round corners, standing from z0 to z1. A cylinder is one with corner = half its width. */
export interface Prism { x: number; y: number; hx: number; hy: number; r: number; z0: number; z1: number }
/** Solids added, then solids taken away, then solids added after that. A whole Part as plain data, as a JSON scene graph would hold it. */
export interface Recipe { add: Prism[]; cut: Prism[]; bosses: Prism[]; holes: Prism[] }

const cylinder = (x: number, y: number, r: number, z0: number, z1: number): Prism => ({ x, y, hx: r, hy: r, r, z0, z1 });

export function recipe({ width: w, depth: d, height: h, wall, corner, columns, rows, vent }: Params): Recipe {
  const cut: Prism[] = [{ x: 0, y: 0, hx: w / 2 - wall, hy: d / 2 - wall, r: Math.max(0.5, corner - wall), z0: wall, z1: h + 1 }];
  const [px, py] = [(w * 0.6) / columns, (d * 0.6) / rows];
  for (let i = 0; i < columns; i++) for (let j = 0; j < rows; j++) cut.push(cylinder((i - (columns - 1) / 2) * px, (j - (rows - 1) / 2) * py, vent, -1, wall + 1));
  const at = [-1, 1].flatMap((sx) => [-1, 1].map((sy) => [sx * (w / 2 - wall - 5), sy * (d / 2 - wall - 5)] as const));
  return {
    add: [{ x: 0, y: 0, hx: w / 2, hy: d / 2, r: corner, z0: 0, z1: h }],
    cut,
    bosses: at.map(([x, y]) => cylinder(x, y, 4, wall - 0.5, h * 0.7)),
    holes: at.map(([x, y]) => cylinder(x, y, 1.6, wall + 1, h)),
  };
}

export const flat = (r: Recipe): Prism[] => [...r.add, ...r.cut, ...r.bosses, ...r.holes];
/** Two vec4 for each prism, which is how both shader languages get them. */
export const packed = (r: Recipe): Float32Array => new Float32Array(flat(r).flatMap((p) => [p.x, p.y, p.hx, p.hy, p.r, p.z0, p.z1, 0]));

/** The recipe compiled to an expression over prism(i): the shader changes only when the number of solids does; sizes are uniforms. */
export function expression(r: Recipe, min = 'min', max = 'max'): string {
  let i = 0;
  const all = (list: Prism[]) => list.map(() => `prism(q, ${i++})`).reduce((a, b) => `${min}(${a}, ${b})`);
  const body = all(r.add);
  const cut = all(r.cut);
  const bosses = all(r.bosses);
  return `${max}(${min}(${max}(${body}, -${cut}), ${bosses}), -${all(r.holes)})`;
}
