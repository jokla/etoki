/** Writing the prepared GLB: a node per Part, a primitive per piece, compressed with meshopt. Repeated Parts share their accessors. */
import { Logger, WebIO, type Document, type Material, type TypedArray } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { meshopt, prune } from '@gltf-transform/functions';
import { MeshoptEncoder } from 'meshoptimizer';
import type { PlacedPart } from './repeats.ts';

const TYPES = { 1: 'SCALAR', 2: 'VEC2', 3: 'VEC3', 4: 'VEC4' } as const;

/** Write the Parts, with their materials from `document`, which gives up everything else it holds. `given` are the materials that keep their names. */
export async function writeGlb(document: Document, parts: readonly PlacedPart[], given: ReadonlySet<Material>): Promise<Uint8Array> {
  const root = document.getRoot();
  for (const old of [...root.listScenes(), ...root.listNodes(), ...root.listMeshes(), ...root.listAnimations(), ...root.listSkins(), ...root.listCameras(), ...root.listAccessors(), ...root.listBuffers()]) old.dispose();
  // Nothing of the file's own making stays but what is drawn: no notes, no exporter, no names but the Parts' ids.
  root.setExtras({});
  for (const look of [...root.listMaterials(), ...root.listTextures()]) look.setName(given.has(look as Material) ? look.getName() : '').setExtras({});
  for (const texture of root.listTextures()) texture.setURI('');
  // These hold names and notes of their own; what is drawn does not need them.
  for (const extension of root.listExtensionsUsed()) if (/_variants$|_xmp|_lights_|_visibility$/.test(extension.extensionName)) extension.dispose();
  delete root.getAsset().copyright;
  root.getAsset().generator = 'Etoki';

  const buffer = document.createBuffer();
  const accessor = (values: TypedArray, size: number) => document.createAccessor().setType(TYPES[size as keyof typeof TYPES]).setArray(values).setBuffer(buffer);
  const scene = document.createScene();
  root.setDefaultScene(scene);
  for (const { name, pieces, place } of parts) {
    const mesh = document.createMesh();
    for (const { material, attributes, indices } of pieces) {
      const primitive = document.createPrimitive().setMaterial(material).setIndices(accessor(indices, 1));
      for (const [semantic, { size, values }] of attributes) primitive.setAttribute(semantic, accessor(new Float32Array(values), size));
      mesh.addPrimitive(primitive);
    }
    const node = document.createNode(name).setMesh(mesh);
    if (place !== undefined) node.setMatrix(place);
    scene.addChild(node);
  }

  await MeshoptEncoder.ready;
  await document.transform(
    prune({ keepSolidTextures: true }),
    // One grid for all Parts, fine enough (1/65536 of the Assembly) that neighbours still meet and nothing moves by a pixel.
    // "medium" keeps the normals' 12 bits; "high" cuts them to 8, which shows as bands on polished metal.
    meshopt({ encoder: MeshoptEncoder, level: 'medium', quantizationVolume: 'scene', quantizePosition: 16, quantizeNormal: 12, quantizeTexcoord: 16 }),
  );
  return new WebIO().setLogger(new Logger(Logger.Verbosity.SILENT)).registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'meshopt.encoder': MeshoptEncoder }).writeBinary(document);
}
