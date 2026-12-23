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
  /** Its front face in this many long, thin triangles that all meet in one corner, as CAD exporters cut a face with a round hole. */
  slivers?: number;
  /** false leaves the normals out, which means flat shading. */
  normals?: boolean;
  translation?: Vec3;
  /** A quaternion: x, y, z, w. */
  rotation?: Vec4;
  scale?: Vec3;
  children?: BoxNode[];
  /** The mesh bends with this node as its only bone. */
  bone?: string;
  /** The mesh has a second shape that it can take on (a morph target), the same as the first. */
  morph?: boolean;
}

export type Vec4 = [number, number, number, number];

/** How one node moves in an animation: a value per time, in seconds (with CUBICSPLINE three: the slope in, the value, the slope out). */
export interface Channel {
  node: string;
  path: 'translation' | 'rotation' | 'scale' | 'weights';
  times: number[];
  values: number[][];
  interpolation?: 'LINEAR' | 'STEP' | 'CUBICSPLINE';
}

export interface Animation {
  name?: string;
  channels: Channel[];
}

/** The turn by `degrees` around an axis of length 1. */
export function turnedBy([x, y, z]: Vec3, degrees: number): Vec4 {
  const half = (degrees * Math.PI) / 360;
  return [x * Math.sin(half), y * Math.sin(half), z * Math.sin(half), Math.cos(half)];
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

export function boxGlb(roots: readonly BoxNode[], animations: readonly Animation[] = []): Buffer {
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
    ...(animations.length > 0 ? { animations: [] as object[] } : {}),
  };
  const named = new Map<string, number>();
  const bones: { node: object; bone: string }[] = [];
  const accessor = (values: number[], type: 'SCALAR' | 'VEC3') => add(type, values, type === 'SCALAR' ? 5125 : 5126);
  const add = (type: 'SCALAR' | 'VEC3' | 'VEC4', values: number[], componentType: 5125 | 5126) => {
    const bytes = Buffer.from(componentType === 5125 ? new Uint32Array(values).buffer : new Float32Array(values).buffer);
    json.bufferViews.push({ buffer: 0, byteOffset: length, byteLength: bytes.length });
    chunks.push(bytes);
    length += bytes.length;
    const columns = type === 'VEC3' ? [0, 1, 2].map((i) => values.filter((_, j) => j % 3 === i)) : [];
    const range = type === 'SCALAR' && componentType === 5126 ? { min: [Math.fround(values.reduce((a, b) => Math.min(a, b)))], max: [Math.fround(values.reduce((a, b) => Math.max(a, b)))] } : type === 'VEC3' ? { min: columns.map((c) => Math.fround(Math.min(...c))), max: columns.map((c) => Math.fround(Math.max(...c))) } : {};
    return json.accessors.push({ bufferView: json.bufferViews.length - 1, componentType, count: values.length / { SCALAR: 1, VEC3: 3, VEC4: 4 }[type], type, ...range }) - 1;
  };
  const mesh = ({ box, colour, material: materialName, opacity = 1, faces, ball, slivers, normals = true }: BoxNode) => {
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
    if (slivers !== undefined) {
      const material = json.materials.push({ pbrMetallicRoughness: { baseColorFactor: [...colour!, 1], metallicFactor: 0, roughnessFactor: 0.8 } }) - 1;
      const [[left, low, back], [right, high, front]] = [min, max];
      const others = FACES.filter(({ normal }) => normal[2] !== 1);
      const side = Array.from({ length: slivers + 1 }, (_, i) => [right, low + ((high - low) * i) / slivers, front]);
      const fan = [[left, low, front], ...side, [left, high, front]];
      const position = [...others.flatMap((f) => f.corners.flatMap((c) => [c[0] === 1 ? right : left, c[1] === 1 ? high : low, c[2] === 1 ? front : back])), ...fan.flat()];
      const normal = [...others.flatMap((f) => f.corners.flatMap(() => f.normal)), ...fan.flatMap(() => [0, 0, 1])];
      const first = 4 * others.length;
      const indices = [...others.flatMap((_, i) => [0, 1, 2, 0, 2, 3].map((k) => 4 * i + k)), ...Array.from({ length: slivers + 1 }, (_, i) => [first, first + i + 1, first + i + 2]).flat()];
      return json.meshes.push({ primitives: [{ attributes: { POSITION: accessor(position, 'VEC3'), NORMAL: accessor(normal, 'VEC3') }, indices: accessor(indices, 'SCALAR'), material }] }) - 1;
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
  const place = (node: BoxNode): number => {
    const { name, translation, rotation, scale, children } = node;
    const index = json.nodes.push({}) - 1;
    json.nodes[index] = {
      ...(name !== undefined ? { name } : {}),
      ...(translation !== undefined ? { translation } : {}),
      ...(rotation !== undefined ? { rotation } : {}),
      ...(scale !== undefined ? { scale } : {}),
      ...(node.box !== undefined ? { mesh: mesh(node) } : {}),
      ...(children !== undefined ? { children: children.map(place) } : {}),
    };
    if (name !== undefined) named.set(name, index);
    if (node.bone !== undefined) bones.push({ node: json.nodes[index]!, bone: node.bone });
    if (node.morph === true) {
      const { mesh } = json.nodes[index] as { mesh: number };
      const { primitives } = json.meshes[mesh] as { primitives: { attributes: { POSITION: number }; targets?: object[] }[] };
      for (const primitive of primitives) primitive.targets = [{ POSITION: primitive.attributes.POSITION }];
    }
    return index;
  };
  json.scenes[0]!.nodes = roots.map(place);
  if (bones.length > 0) Object.assign(json, { skins: bones.map(({ node, bone }, skin) => (Object.assign(node, { skin }), { joints: [named.get(bone)!] })) });
  for (const { name, channels } of animations) {
    json.animations!.push({
      ...(name !== undefined ? { name } : {}),
      samplers: channels.map(({ path, times, values, interpolation = 'LINEAR' }) => ({ input: add('SCALAR', times, 5126), output: add(({ rotation: 'VEC4', weights: 'SCALAR' } as const)[path as 'rotation'] ?? 'VEC3', values.flat(), 5126), interpolation })),
      channels: channels.map(({ node, path }, sampler) => ({ sampler, target: { node: named.get(node)!, path } })),
    });
  }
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
