/**
 * Reading a file's shapes. Whatever the file is, preparing goes on with its shapes: triangles in
 * the Assembly's own space, free of the file's nodes, so grouping and merging need not know them.
 */
import { Logger, Primitive, WebIO, type Document, type Material, type Node } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { convertPrimitiveToTriangles, dedup, listTextureInfoByMaterial, uninstance } from '@gltf-transform/functions';
import { MeshoptDecoder } from 'meshoptimizer';

/** One value per vertex: its position, normal, colour or texture coordinates. */
export interface Attribute {
  /** Numbers per vertex. */
  size: number;
  values: Float64Array;
}

/** Triangles of one material. */
export interface Shape {
  /** The names of the nodes that lead to it, outermost first, without a root that holds everything. Never empty. */
  path: string[];
  /** The node of the file that holds it, whose animations move it. */
  node: Node;
  /** Shapes that look the same share it. */
  material: Material | null;
  /** By glTF name. Every shape has POSITION and NORMAL. */
  attributes: Map<string, Attribute>;
  /** Three per triangle, counter-clockwise seen from outside. */
  indices: Uint32Array;
}

/** The shapes of a document, which goes on holding their materials. `name` is how messages show the file. */
export async function readShapes(document: Document, name: string): Promise<Shape[]> {
  // CAD exporters write a material per face, however few there are.
  await document.transform(uninstance(), dedup({ propertyTypes: ['Texture', 'Material'] }));

  const root = document.getRoot();
  if (root.listTextures().some((texture) => texture.getMimeType() === 'image/ktx2')) throw new Error(`${name}: its textures are compressed as KTX2, which Etoki cannot read; export it with PNG or JPEG textures`);
  const scene = root.getDefaultScene() ?? root.listScenes()[0];
  const shapes = topNodes(scene?.listChildren() ?? []).flatMap((node, i) => shapesUnder(node, [], `shape-${i + 1}`));
  if (shapes.length === 0) throw new Error(`${name}: there is nothing in it to show; it has no triangles (lines and points are left out)`);
  return shapes;
}

/** A GLB file as a document. */
export async function readGlb(glb: Uint8Array, name: string): Promise<Document> {
  await MeshoptDecoder.ready;
  const io = new WebIO().setLogger(new Logger(Logger.Verbosity.SILENT)).registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'meshopt.decoder': MeshoptDecoder });
  try {
    return await io.readBinary(glb);
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    const hint = /draco/i.test(message) ? 'it is compressed with Draco, which Etoki cannot read; export it without compression' : `it cannot be read as a GLB file (${message}); export it again as binary glTF`;
    throw new Error(`${name}: ${hint}`);
  }
}

/** The nodes that divide the file: its outermost ones, unless a single one only holds the others. */
function topNodes(nodes: Node[]): Node[] {
  while (nodes.length === 1 && nodes[0]!.getMesh() === null && nodes[0]!.listChildren().length > 0) nodes = nodes[0]!.listChildren();
  return nodes;
}

function shapesUnder(node: Node, parents: string[], unnamed: string): Shape[] {
  const path = [...parents, node.getName() || node.getMesh()?.getName() || unnamed];
  const own = (node.getMesh()?.listPrimitives() ?? []).flatMap((primitive) => toShape(primitive, node, path) ?? []);
  return [...own, ...node.listChildren().flatMap((child, i) => shapesUnder(child, path, `shape-${i + 1}`))];
}

/** A primitive as a shape, moved by the node's matrix. Nothing for lines, points and empty ones. */
function toShape(primitive: Primitive, node: Node, path: string[]): Shape | undefined {
  const { TRIANGLES, TRIANGLE_STRIP, TRIANGLE_FAN } = Primitive.Mode;
  const mode = primitive.getMode();
  if (mode === TRIANGLE_STRIP || mode === TRIANGLE_FAN) convertPrimitiveToTriangles(primitive);
  else if (mode !== TRIANGLES) return undefined;
  const position = primitive.getAttribute('POSITION');
  if (position === null) return undefined;

  const material = primitive.getMaterial();
  const textured = new Set((material === null ? [] : listTextureInfoByMaterial(material)).map((info) => `TEXCOORD_${info.getTexCoord()}`));
  const kept = primitive.listSemantics().filter((name) => name === 'POSITION' || name === 'NORMAL' || name === 'COLOR_0' || textured.has(name));
  const flat = !kept.includes('NORMAL');

  const [a, b, c, , d, e, f, , g, h, i, , x, y, z] = node.getWorldMatrix() as [number, number, number, number, number, number, number, number, number, number, number, number, number, number, number, number];
  // Normals turn by the cofactors, which also hold for uneven scales.
  const turn = [e * i - f * h, f * g - d * i, d * h - e * g, c * h - b * i, a * i - c * g, b * g - a * h, b * f - c * e, c * d - a * f, a * e - b * d] as const;
  const mirrored = a * turn[0] + b * turn[1] + c * turn[2] < 0;

  // Only the vertices the triangles use: CAD exporters may share one long list between many faces.
  const index = primitive.getIndices();
  const count = index?.getCount() ?? position.getCount();
  if (count < 3) return undefined;
  const indices = new Uint32Array(count - (count % 3));
  const used: number[] = [];
  const known = new Map<number, number>();
  for (let corner = 0; corner < indices.length; corner++) {
    // A mirrored shape would be inside out: turn its triangles round.
    const from = mirrored ? corner + [0, 1, -1][corner % 3]! : corner;
    const vertex = index?.getScalar(from) ?? from;
    // Flat shading needs a vertex per corner, for each to have its triangle's normal.
    let to = flat ? undefined : known.get(vertex);
    if (to === undefined) {
      to = used.push(vertex) - 1;
      known.set(vertex, to);
    }
    indices[corner] = to;
  }

  const attributes = new Map<string, Attribute>();
  for (const name of kept) {
    const accessor = primitive.getAttribute(name)!;
    const size = name === 'COLOR_0' ? 4 : accessor.getElementSize();
    const values = new Float64Array(used.length * size);
    const from: number[] = [];
    used.forEach((vertex, to) => {
      accessor.getElement(vertex, from);
      if (name === 'COLOR_0' && accessor.getElementSize() === 3) from[3] = 1;
      const [u, v, w] = from as [number, number, number];
      if (name === 'POSITION') values.set([a * u + d * v + g * w + x, b * u + e * v + h * w + y, c * u + f * v + i * w + z], 3 * to);
      else if (name === 'NORMAL') values.set(unit(turn[0] * u + turn[3] * v + turn[6] * w, turn[1] * u + turn[4] * v + turn[7] * w, turn[2] * u + turn[5] * v + turn[8] * w, mirrored ? -1 : 1), 3 * to);
      else values.set(from.slice(0, size), size * to);
    });
    attributes.set(name, { size, values });
  }
  if (flat) attributes.set('NORMAL', { size: 3, values: flatNormals(attributes.get('POSITION')!.values) });
  return { path, node, material, attributes, indices };
}

/** The normals of triangles that share no vertices. */
function flatNormals(p: Float64Array): Float64Array {
  const normals = new Float64Array(p.length);
  for (let i = 0; i < p.length; i += 9) {
    const [ux, uy, uz] = [p[i + 3]! - p[i]!, p[i + 4]! - p[i + 1]!, p[i + 5]! - p[i + 2]!];
    const [vx, vy, vz] = [p[i + 6]! - p[i]!, p[i + 7]! - p[i + 1]!, p[i + 8]! - p[i + 2]!];
    const normal = unit(uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx);
    for (let corner = 0; corner < 3; corner++) normals.set(normal, i + 3 * corner);
  }
  return normals;
}

function unit(x: number, y: number, z: number, sign = 1): [number, number, number] {
  const length = Math.hypot(x, y, z);
  return length === 0 ? [0, 1, 0] : [(sign * x) / length, (sign * y) / length, (sign * z) / length];
}
