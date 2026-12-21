/**
 * Writes the small GLB files the 3D tests use: a tree of boxes. It writes the bytes by hand, with
 * no glTF library, so what the 3D Plugin reads does not come from the libraries it reads with.
 */
export type Vec3 = [number, number, number];

export interface BoxNode {
  name?: string;
  /** The box's corners (min, max), in the node's own space. */
  box?: [Vec3, Vec3];
  /** Linear RGB, 0..1; required with `box`. */
  colour?: Vec3;
  /** The name of its material. */
  material?: string;
  /** Below 1 the material blends what is behind it in (alphaMode BLEND). */
  opacity?: number;
  /** One primitive per face, each with its own copy of the material, as CAD exporters write them. */
  faces?: boolean;
  /** A ball (16 × 8 facets) that fills the box, in place of the box: a shape with no flat face. */
  ball?: boolean;
  /** false leaves the normals out, which means flat shading. */
  normals?: boolean;
  translation?: Vec3;
  scale?: Vec3;
  children?: BoxNode[];
}

/** Per face: the outward axis, its sign, and the corners counter-clockwise seen from outside. */
const FACES = ([0, 1, 2] as const).flatMap((axis) =>
  ([1, -1] as const).map((sign) => {
    const [u, v] = [(axis + 1) % 3, (axis + 2) % 3] as [number, number];
    const corners = [[0, 0], [1, 0], [1, 1], [0, 1]].map(([a, b]) => {
      const corner = [0, 0, 0];
      corner[axis] = sign > 0 ? 1 : 0;
      corner[u] = a!;
      corner[v] = b!;
      return corner;
    });
    return { normal: [0, 1, 2].map((i) => (i === axis ? sign : 0)), corners: sign > 0 ? corners : corners.reverse() };
  }),
);

export function boxGlb(roots: readonly BoxNode[]): Buffer {
  const chunks: Buffer[] = [];
  let length = 0;
  const json = {
    asset: { version: '2.0' },
    scene: 0,
    scenes: [{ nodes: [] as number[] }],
    nodes: [] as object[],
    meshes: [] as object[],
    materials: [] as object[],
    accessors: [] as object[],
    bufferViews: [] as object[],
    buffers: [] as object[],
  };
  const accessor = (values: number[], type: 'SCALAR' | 'VEC3') => {
    const bytes = Buffer.from(type === 'SCALAR' ? new Uint32Array(values).buffer : new Float32Array(values).buffer);
    json.bufferViews.push({ buffer: 0, byteOffset: length, byteLength: bytes.length });
    chunks.push(bytes);
    length += bytes.length;
    const columns = type === 'VEC3' ? [0, 1, 2].map((i) => values.filter((_, j) => j % 3 === i)) : [];
    const range = type === 'VEC3' ? { min: columns.map((c) => Math.fround(Math.min(...c))), max: columns.map((c) => Math.fround(Math.max(...c))) } : {};
    return json.accessors.push({ bufferView: json.bufferViews.length - 1, componentType: type === 'SCALAR' ? 5125 : 5126, count: type === 'SCALAR' ? values.length : values.length / 3, type, ...range }) - 1;
  };
  const mesh = ({ box, colour, material: materialName, opacity = 1, faces, ball, normals = true }: BoxNode) => {
    const [min, max] = box!;
    if (ball === true) {
      const material = json.materials.push({ pbrMetallicRoughness: { baseColorFactor: [...colour!, 1], metallicFactor: 0, roughnessFactor: 0.8 } }) - 1;
      const [around, along] = [16, 8];
      const unit: number[] = [];
      for (let j = 0; j <= along; j++) {
        for (let i = 0; i <= around; i++) {
          const [a, b] = [(2 * Math.PI * i) / around, (Math.PI * j) / along];
          unit.push(Math.sin(b) * Math.cos(a), Math.cos(b), -Math.sin(b) * Math.sin(a));
        }
      }
      const position = unit.map((x, k) => (min[k % 3]! + max[k % 3]!) / 2 + (x * (max[k % 3]! - min[k % 3]!)) / 2);
      const indices: number[] = [];
      for (let j = 0; j < along; j++) {
        for (let i = 0; i < around; i++) {
          const [p, q] = [j * (around + 1) + i, (j + 1) * (around + 1) + i];
          indices.push(p, q, p + 1, p + 1, q, q + 1);
        }
      }
      return json.meshes.push({ primitives: [{ attributes: { POSITION: accessor(position, 'VEC3'), ...(normals ? { NORMAL: accessor(unit, 'VEC3') } : {}) }, indices: accessor(indices, 'SCALAR'), material }] }) - 1;
    }
    const primitives = (faces === true ? FACES.map((face) => [face]) : [FACES]).map((group) => {
      const material = json.materials.push({ ...(materialName !== undefined ? { name: materialName } : {}), pbrMetallicRoughness: { baseColorFactor: [...colour!, opacity], metallicFactor: 0, roughnessFactor: 0.8 }, ...(opacity < 1 ? { alphaMode: 'BLEND' } : {}) }) - 1;
      const position = group.flatMap((f) => f.corners.flatMap((c) => c.map((x, i) => (x === 1 ? max[i]! : min[i]!))));
      const normal = group.flatMap((f) => f.corners.flatMap(() => f.normal));
      const indices = group.flatMap((_, i) => [0, 1, 2, 0, 2, 3].map((k) => 4 * i + k));
      return { attributes: { POSITION: accessor(position, 'VEC3'), ...(normals ? { NORMAL: accessor(normal, 'VEC3') } : {}) }, indices: accessor(indices, 'SCALAR'), material };
    });
    return json.meshes.push({ primitives }) - 1;
  };
  const add = (node: BoxNode): number => {
    const { name, translation, scale, children } = node;
    const index = json.nodes.push({}) - 1;
    json.nodes[index] = {
      ...(name !== undefined ? { name } : {}),
      ...(translation !== undefined ? { translation } : {}),
      ...(scale !== undefined ? { scale } : {}),
      ...(node.box !== undefined ? { mesh: mesh(node) } : {}),
      ...(children !== undefined ? { children: children.map(add) } : {}),
    };
    return index;
  };
  json.scenes[0]!.nodes = roots.map(add);
  json.buffers.push({ byteLength: length });

  const chunk = (type: number, bytes: Buffer, pad: string) => {
    const body = Buffer.concat([bytes, Buffer.alloc((4 - (bytes.length % 4)) % 4, pad)]);
    const head = Buffer.alloc(8);
    head.writeUInt32LE(body.length, 0);
    head.writeUInt32LE(type, 4);
    return Buffer.concat([head, body]);
  };
  const body = Buffer.concat([chunk(0x4e4f534a, Buffer.from(JSON.stringify(json)), ' '), chunk(0x004e4942, Buffer.concat(chunks), '\0')]);
  const head = Buffer.alloc(12);
  head.write('glTF', 0);
  head.writeUInt32LE(2, 4);
  head.writeUInt32LE(12 + body.length, 8);
  return Buffer.concat([head, body]);
}
