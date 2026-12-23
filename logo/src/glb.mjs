// The logo as a GLB file: six solids cut to the outlines of shapes.mjs, standing closed, and the Movement `open`, which
// is `pose(t)` of movement.mjs sampled. Nothing in it is set by hand. 1 in the file is the width of the icon.
import { Document, NodeIO } from '@gltf-transform/core';
import { Color, ExtrudeGeometry, Path, Shape, SphereGeometry } from 'three';
import { mergeVertices, toCreasedNormals } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { ball, colours, hull, letters } from './shapes.mjs';
import { PARTS, refined, THICK } from './movement.mjs';

const UNIT = 1 / 100;
/** Samples a second. Between two of them no Part turns by more than 45 degrees (spike/logo/sensui/round-3/src/check.mjs). */
const RATE = 60;
/** Sides of the hull's circles, and of the ball: less than a third of a pixel from round at 1080p, and few enough that Etoki does not call either Part heavy. */
const ROUND = 120, BALL = [32, 16];

/** The outline of a letter, which has straight sides only. y points down there, and up here. */
const outline = (d) => {
  const shape = new Shape(); let x = 0, y = 0;
  if (!/^M[^M]*Z$/.test(d)) throw new Error(`expected one closed outline: ${d}`);
  for (const [, how, given] of d.matchAll(/([A-Z])([^A-Z]*)/g)) {
    const at = given.match(/-?[\d.]+/g)?.map(Number) ?? [];
    if (how === 'Z') continue;
    if (how === 'H') [x] = at; else if (how === 'V') [y] = at; else if ('ML'.includes(how)) [x, y] = at; else throw new Error(`a letter has straight sides only, not "${how}": ${d}`);
    if (how === 'M') shape.moveTo(x, -y); else shape.lineTo(x, -y);
  }
  return shape;
};
const round = () => {
  const { r, hole } = hull, shape = new Shape().absarc(0, 0, r, 0, 2 * Math.PI);
  shape.holes = [new Path().absarc(hole.x, -hole.y, hole.r, 0, 2 * Math.PI)];
  return shape;
};
/** A plate with its origin half way through its thickness: sharp at its edges, smooth around the hull. */
const plate = (shape, depth) => mergeVertices(toCreasedNormals(new ExtrudeGeometry(shape, { depth, bevelEnabled: false, curveSegments: ROUND / 2 }).translate(0, 0, -depth / 2).deleteAttribute('uv'), Math.PI / 6));
const solid = (k) => (k === 'ball' ? new SphereGeometry(ball, ...BALL).deleteAttribute('uv') : k === 'O' ? plate(round(), THICK.hull) : plate(outline(letters[k]), THICK.letters));

/** The file's bytes: the same each time. */
export async function glb() {
  const doc = new Document(), buffer = doc.createBuffer(), scene = doc.createScene('sensui');
  const accessor = (type, values, Kind = Float32Array) => doc.createAccessor().setType(type).setArray(new Kind(values)).setBuffer(buffer);
  const material = (name, colour) => doc.createMaterial(name).setBaseColorFactor([...new Color(colour).toArray(), 1]).setMetallicFactor(0).setRoughnessFactor(.6);
  const [ink, accent] = [material('letters', colours.ink), material('ball', colours.accent)];

  const count = Math.round(refined.T * RATE), times = Array.from({ length: count + 1 }, (_, i) => (i * refined.T) / count), poses = times.map((t) => refined.pose(t));
  const open = doc.createAnimation('open'), input = accessor('SCALAR', times);
  for (const k of PARTS) {
    const geometry = solid(k), { position, normal } = geometry.attributes;
    const mesh = doc.createMesh(k).addPrimitive(doc.createPrimitive().setMaterial(k === 'ball' ? accent : ink)
      .setAttribute('POSITION', accessor('VEC3', position.array.map((v) => v * UNIT))).setAttribute('NORMAL', accessor('VEC3', normal.array))
      .setIndices(accessor('SCALAR', geometry.index.array, Uint16Array)));
    const own = poses.map((pose) => pose[k]), places = own.map(({ place }) => place.map((v) => v * UNIT)), sizes = own.map(({ size }) => size);
    // A turn and its opposite are the same; next to each other they are written alike, for tools that mix them number by number.
    let before = [0, 0, 0, 1]; const turns = own.map(({ turn }) => (before = turn.reduce((sum, v, i) => sum + v * before[i], 0) < 0 ? turn.map((v) => -v) : turn));
    const node = doc.createNode(k).setMesh(mesh).setTranslation(places[0]).setRotation(turns[0]).setScale(sizes[0]);
    scene.addChild(node);
    for (const [path, type, values] of [['translation', 'VEC3', places], ['rotation', 'VEC4', turns], ['scale', 'VEC3', sizes]]) {
      const sampler = doc.createAnimationSampler().setInput(input).setOutput(accessor(type, values.flat())).setInterpolation('LINEAR');
      open.addSampler(sampler).addChannel(doc.createAnimationChannel().setTargetNode(node).setTargetPath(path).setSampler(sampler));
    }
  }
  return new NodeIO().writeBinary(doc);
}
