/** The parametric Part as exact solids: Manifold (meshes, WASM) and replicad (OpenCascade, WASM), which Etoki already uses while preparing. */
import Module from 'manifold-3d';
import type { Params, Prism } from './part.ts';
import { recipe } from './part.ts';

export interface Made { positions: Float32Array; indices: Uint32Array }
type Make = (p: Params) => Made;

export async function openManifold(wasm: string | ArrayBuffer = '/manifold.wasm'): Promise<Make> {
  const lib = await Module((typeof wasm === 'string' ? { locateFile: () => wasm } : { wasmBinary: wasm }) as Parameters<typeof Module>[0]);
  lib.setup();
  const { CrossSection, Manifold } = lib;
  const solid = ({ x, y, hx, hy, r, z0, z1 }: Prism) => {
    const flat = r >= hx ? CrossSection.circle(r, 32) : CrossSection.square([2 * (hx - r), 2 * (hy - r)], true).offset(r, 'Round', 2, 48);
    const made = flat.extrude(z1 - z0).translate([x, y, z0]);
    flat.delete();
    return made;
  };
  return (p) => {
    const { add, cut, bosses, holes } = recipe(p);
    const body = Manifold.difference([...add, ...cut].map(solid));
    const made = Manifold.difference([Manifold.union([body, ...bosses.map(solid)]), ...holes.map(solid)]);
    const { vertProperties, numProp, triVerts } = made.getMesh();
    if (numProp !== 3) throw new Error('unexpected properties');
    made.delete();
    return { positions: vertProperties, indices: triVerts };
  };
}

export async function openReplicad(): Promise<Make> {
  const replicad = await import('replicad');
  const { default: init } = await import('replicad-opencascadejs');
  replicad.setOC(await (init as unknown as (o: object) => Promise<never>)({ locateFile: () => '/occ.wasm', print: () => {}, printErr: () => {} }));
  const { drawCircle, drawRoundedRectangle } = replicad;
  const solid = ({ x, y, hx, hy, r, z0, z1 }: Prism) => (r >= hx ? drawCircle(r) : drawRoundedRectangle(2 * hx, 2 * hy, r)).translate(x, y).sketchOnPlane('XY', z0).extrude(z1 - z0);
  return (p) => {
    const { add, cut, bosses, holes } = recipe(p);
    let shape = solid(add[0]!) as unknown as { cut(o: unknown): never; fuse(o: unknown): never; mesh(o: object): { vertices: number[]; triangles: number[] } };
    for (const c of cut) shape = shape.cut(solid(c));
    for (const b of bosses) shape = shape.fuse(solid(b));
    for (const h of holes) shape = shape.cut(solid(h));
    const { vertices, triangles } = shape.mesh({ tolerance: 0.05, angularTolerance: 0.2 });
    return { positions: new Float32Array(vertices), indices: new Uint32Array(triangles) };
  };
}
