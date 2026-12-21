/** A small software drawing of shapes for the Part sheet: flat shading, a depth buffer and which entry each pixel shows. No browser, no three.js. */
import type { Shape } from '../prepare/shapes.ts';

export interface Raster {
  width: number;
  height: number;
  /** Per pixel: the id of what shows there, or -1. */
  id: Int32Array;
  /** Per pixel: 0..1, how lit its surface is. */
  light: Float32Array;
}

/** The side the sheet looks from: from the front, a little right and above. */
const AZIMUTH = (35 * Math.PI) / 180;
const ELEVATION = (25 * Math.PI) / 180;
const [CAMERA_X, CAMERA_Y, CAMERA_Z] = [Math.sin(AZIMUTH) * Math.cos(ELEVATION), Math.sin(ELEVATION), Math.cos(AZIMUTH) * Math.cos(ELEVATION)] as const;
/** The camera's right and up. */
const RIGHT = norm([CAMERA_Z, 0, -CAMERA_X]);
const UP = norm([CAMERA_Y * RIGHT[2], CAMERA_Z * RIGHT[0] - CAMERA_X * RIGHT[2], -CAMERA_Y * RIGHT[0]]);
/** Where the light comes from: the camera, lifted and turned a little. */
const LIGHT = norm([CAMERA_X + 0.35 * RIGHT[0] + 0.5 * UP[0], CAMERA_Y + 0.35 * RIGHT[1] + 0.5 * UP[1], CAMERA_Z + 0.35 * RIGHT[2] + 0.5 * UP[2]]);

function norm(v: readonly number[]): [number, number, number] {
  const length = Math.hypot(v[0]!, v[1]!, v[2]!) || 1;
  return [v[0]! / length, v[1]! / length, v[2]! / length];
}

export interface Item {
  id: number;
  shapes: readonly Shape[];
}

/**
 * Draws the items, orthographically, scaled and centred so that the `fit` items (all of them by default)
 * fill the picture inside `margin`. The same call with the same input gives the same pixels.
 */
export function rasterise(items: readonly Item[], width: number, height: number, margin: number, fit: readonly Item[] = items): Raster {
  const project = (x: number, y: number, z: number): [number, number, number] => [x * RIGHT[0] + y * RIGHT[1] + z * RIGHT[2], x * UP[0] + y * UP[1] + z * UP[2], x * CAMERA_X + y * CAMERA_Y + z * CAMERA_Z];
  let [x0, y0, x1, y1] = [Infinity, Infinity, -Infinity, -Infinity];
  for (const { shapes } of fit) {
    for (const shape of shapes) {
      const p = shape.attributes.get('POSITION')!.values;
      for (let i = 0; i < p.length; i += 3) {
        const [x, y] = project(p[i]!, p[i + 1]!, p[i + 2]!);
        [x0, y0, x1, y1] = [Math.min(x0, x), Math.min(y0, y), Math.max(x1, x), Math.max(y1, y)];
      }
    }
  }
  const scale = Math.min((width - 2 * margin) / (x1 - x0 || 1), (height - 2 * margin) / (y1 - y0 || 1));
  const [ox, oy] = [(width - scale * (x1 + x0)) / 2, (height + scale * (y1 + y0)) / 2];

  const raster: Raster = { width, height, id: new Int32Array(width * height).fill(-1), light: new Float32Array(width * height) };
  const depth = new Float32Array(width * height).fill(-Infinity);
  for (const { id, shapes } of items) {
    for (const { attributes, indices } of shapes) {
      const p = attributes.get('POSITION')!.values;
      for (let t = 0; t + 2 < indices.length; t += 3) {
        const [a, b, c] = [indices[t]! * 3, indices[t + 1]! * 3, indices[t + 2]! * 3];
        const [pa, pb, pc] = [project(p[a]!, p[a + 1]!, p[a + 2]!), project(p[b]!, p[b + 1]!, p[b + 2]!), project(p[c]!, p[c + 1]!, p[c + 2]!)];
        const onScreen = ([x, y, z]: readonly number[]) => [ox + scale * x!, oy - scale * y!, z!] as const;
        // The face's normal, either side: CAD files are not always wound the same way.
        const [ux, uy, uz] = [p[b]! - p[a]!, p[b + 1]! - p[a + 1]!, p[b + 2]! - p[a + 2]!];
        const [vx, vy, vz] = [p[c]! - p[a]!, p[c + 1]! - p[a + 1]!, p[c + 2]! - p[a + 2]!];
        const n = norm([uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx]);
        const light = 0.4 + 0.6 * Math.abs(n[0] * LIGHT[0] + n[1] * LIGHT[1] + n[2] * LIGHT[2]);
        fill(raster, depth, [onScreen(pa), onScreen(pb), onScreen(pc)], id, light);
      }
    }
  }
  return raster;
}

function fill(raster: Raster, depth: Float32Array, [a, b, c]: [readonly number[], readonly number[], readonly number[]], id: number, light: number): void {
  const area = (b[0]! - a[0]!) * (c[1]! - a[1]!) - (c[0]! - a[0]!) * (b[1]! - a[1]!);
  const { width, height } = raster;
  const xMin = Math.max(0, Math.floor(Math.min(a[0]!, b[0]!, c[0]!)));
  const xMax = Math.min(width - 1, Math.ceil(Math.max(a[0]!, b[0]!, c[0]!)));
  const yMin = Math.max(0, Math.floor(Math.min(a[1]!, b[1]!, c[1]!)));
  const yMax = Math.min(height - 1, Math.ceil(Math.max(a[1]!, b[1]!, c[1]!)));
  // Thin triangles that miss every pixel centre still leave their mark: the nearest pixel to the middle.
  const hit = (x: number, y: number, u: number, v: number, w: number) => {
    const z = u * a[2]! + v * b[2]! + w * c[2]!;
    const at = y * width + x;
    if (z > depth[at]!) {
      depth[at] = z;
      raster.id[at] = id;
      raster.light[at] = light;
    }
  };
  if (area === 0 || xMax < xMin || yMax < yMin) return;
  let any = false;
  for (let y = yMin; y <= yMax; y++) {
    for (let x = xMin; x <= xMax; x++) {
      const [px, py] = [x + 0.5, y + 0.5];
      const u = ((b[0]! - px) * (c[1]! - py) - (c[0]! - px) * (b[1]! - py)) / area;
      const v = ((c[0]! - px) * (a[1]! - py) - (a[0]! - px) * (c[1]! - py)) / area;
      const w = 1 - u - v;
      if (u < 0 || v < 0 || w < 0) continue;
      any = true;
      hit(x, y, u, v, w);
    }
  }
  if (!any && xMax - xMin <= 1 && yMax - yMin <= 1) {
    const [x, y] = [Math.min(width - 1, Math.max(0, Math.round((a[0]! + b[0]! + c[0]!) / 3))), Math.min(height - 1, Math.max(0, Math.round((a[1]! + b[1]! + c[1]!) / 3)))];
    hit(x, y, 1 / 3, 1 / 3, 1 / 3);
  }
}

/** Where each id shows: its pixel count and the visible pixel of it nearest to the middle of them, which lies on it even when the shape is a ring. */
export function centres(raster: Raster): Map<number, { x: number; y: number; pixels: number }> {
  const sums = new Map<number, { x: number; y: number; pixels: number }>();
  for (let y = 0; y < raster.height; y++) {
    for (let x = 0; x < raster.width; x++) {
      const id = raster.id[y * raster.width + x]!;
      if (id < 0) continue;
      const sum = sums.get(id) ?? { x: 0, y: 0, pixels: 0 };
      sum.x += x;
      sum.y += y;
      sum.pixels++;
      sums.set(id, sum);
    }
  }
  const best = new Map<number, { x: number; y: number; pixels: number; gap: number }>();
  for (let y = 0; y < raster.height; y++) {
    for (let x = 0; x < raster.width; x++) {
      const id = raster.id[y * raster.width + x]!;
      if (id < 0) continue;
      const { x: sx, y: sy, pixels } = sums.get(id)!;
      const gap = (x - sx / pixels) ** 2 + (y - sy / pixels) ** 2;
      if (gap < (best.get(id)?.gap ?? Infinity)) best.set(id, { x, y, pixels, gap });
    }
  }
  return new Map([...best].map(([id, { x, y, pixels }]) => [id, { x, y, pixels }]));
}
