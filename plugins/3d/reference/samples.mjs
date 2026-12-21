// The objects the reference pictures show, made in code: generic shapes, no files.
import { Document, WebIO } from '@gltf-transform/core';
import { BoxGeometry, CylinderGeometry, LatheGeometry, SphereGeometry, TorusGeometry, Vector2 } from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';

const rad = (degrees) => (degrees * Math.PI) / 180;
const round = (w, h, d, r) => new RoundedBoxGeometry(w, h, d, 5, r);
/** Turned around Y from a half profile of [radius, height] points, each edge with normals of its own. */
const turned = (points) => {
  const profile = [];
  points.forEach(([r, y], i) => {
    // Points doubled close together keep the edges of the profile crisp.
    if (i > 0) profile.push(new Vector2(r + (points[i - 1][0] - r) * 1e-3, y + (points[i - 1][1] - y) * 1e-3));
    profile.push(new Vector2(r, y));
    if (i < points.length - 1) profile.push(new Vector2(r + (points[i + 1][0] - r) * 1e-3, y + (points[i + 1][1] - y) * 1e-3));
  });
  return new LatheGeometry(profile, 96);
};
const knob = (r, h) => turned([[0, 0], [r, 0], [r, h * 0.88], [r - h * 0.12, h], [0, h]]);
const dome = (r, bulge) => {
  const points = [];
  for (let i = 0; i <= 24; i++) points.push(new Vector2(r * Math.sin((i / 24) * (Math.PI / 2)), bulge * Math.cos((i / 24) * (Math.PI / 2))));
  for (let i = 24; i >= 0; i--) points.push(new Vector2(r * Math.sin((i / 24) * (Math.PI / 2)), -bulge * Math.cos((i / 24) * (Math.PI / 2))));
  return new LatheGeometry(points.reverse(), 96);
};

/** A block, a turned knob and a ball: flat faces, edges and round ones. */
const PIECES = [round(1.5, 1, 1, 0.12).translate(-0.55, 0.5, 0), knob(0.42, 0.55).translate(-0.6, 0.99, 0), new SphereGeometry(0.55, 96, 64).translate(0.95, 0.55, 0.25)];
/** Striped, to see what is behind something clear. */
const STRIPES = [0, 1, 2, 3, 4].map((i) => ({ name: 'stripes', colour: i % 2 ? [0.85, 0.85, 0.87] : [0.75, 0.13, 0.08], geometry: [new BoxGeometry(0.42, 1.1, 0.12).translate(-0.84 + i * 0.42, 0.55, -1.1)] }));

/** What shows each material: named shapes, `sample` being of that material. */
export function sampleOf(material) {
  const sample = (...geometry) => ({ name: 'sample', colour: [0.5, 0.5, 0.5], geometry });
  if (material === 'glass') return [sample(...PIECES), ...STRIPES];
  if (material === 'lens') {
    return [
      sample(dome(0.72, 0.3).rotateX(rad(90)).translate(-0.6, 0.75, 0.1), new SphereGeometry(0.5, 96, 64).translate(0.8, 0.5, 0.35)),
      { name: 'ring', material: 'black-plastic', colour: [0.05, 0.05, 0.05], geometry: [new TorusGeometry(0.76, 0.07, 24, 96).translate(-0.6, 0.83, 0.1)] },
      ...STRIPES,
    ];
  }
  if (material === 'circuit-board') return [sample(round(2.6, 0.08, 1.8, 0.03).rotateX(rad(28)).translate(0, 0.45, 0))];
  if (material === 'screen') {
    return [
      sample(round(2.2, 1.3, 0.05, 0.02).translate(0, 0.95, 0)),
      { name: 'case', material: 'black-plastic', colour: [0.05, 0.05, 0.05], geometry: [round(2.32, 1.42, 0.1, 0.045).translate(0, 0.95, -0.045), round(0.3, 0.5, 0.08, 0.03).translate(0, 0.2, -0.1), round(1, 0.05, 0.5, 0.02).translate(0, 0.025, -0.05)] },
    ];
  }
  if (material === 'glow') {
    return [
      sample(new CylinderGeometry(0.05, 0.05, 1.9, 48).rotateZ(rad(90)).translate(0.35, 0.6, 0), new TorusGeometry(0.42, 0.045, 32, 96).translate(-0.6, 0.6, 0.32)),
      { name: 'body', material: 'black-plastic', colour: [0.05, 0.05, 0.05], geometry: [round(0.9, 1.2, 0.6, 0.08).translate(-0.6, 0.6, 0)] },
      { name: 'target', material: 'white-plastic', colour: [0.9, 0.9, 0.9], geometry: [round(0.15, 1.2, 1, 0.05).translate(1.35, 0.6, 0)] },
    ];
  }
  return [sample(...PIECES)];
}

/** A small camera with a light and a display: most of the materials in one product, to judge the lighting by. */
export const PRODUCT = [
  { name: 'body', material: 'white-plastic', geometry: [round(2.4, 1.4, 0.8, 0.14).translate(0, 0.78, 0)] },
  { name: 'grip', material: 'rubber', geometry: [round(0.42, 1.2, 0.94, 0.1).translate(-1.05, 0.76, 0.03), round(2, 0.1, 0.6, 0.03).translate(0, 0.05, 0)] },
  { name: 'barrel', material: 'black-plastic', geometry: [turned([[0.4, 0], [0.62, 0], [0.62, 0.5], [0.58, 0.54], [0.5, 0.54], [0.44, 0.2]]).rotateX(rad(90)).translate(0.1, 0.78, 0.38)] },
  { name: 'ring', material: 'brushed-aluminium', geometry: [turned([[0.56, 0], [0.66, 0], [0.68, 0.02], [0.68, 0.14], [0.66, 0.16], [0.56, 0.16]]).rotateX(rad(90)).translate(0.1, 0.78, 0.5)] },
  { name: 'inside', material: 'black-plastic', geometry: [turned([[0.5, 0.03], [0.32, 0.03], [0.3, 0], [0, 0]]).rotateX(rad(90)).translate(0.1, 0.78, 0.45)] },
  { name: 'inner', material: 'lens', geometry: [dome(0.3, 0.12).rotateX(rad(90)).translate(0.1, 0.78, 0.52)] },
  { name: 'front', material: 'lens', geometry: [dome(0.5, 0.14).rotateX(rad(90)).translate(0.1, 0.78, 0.76)] },
  { name: 'dial', material: 'brushed-aluminium', geometry: [knob(0.2, 0.16).translate(-0.55, 1.47, 0)] },
  { name: 'shutter', material: 'copper', geometry: [knob(0.12, 0.1).translate(-0.98, 1.44, 0)] },
  { name: 'lamp', material: 'glow', geometry: [new CylinderGeometry(0.06, 0.06, 0.05, 48).rotateX(rad(90)).translate(0.98, 1.24, 0.4)] },
  { name: 'pins', material: 'brass', geometry: [0, 1, 2].map((i) => knob(0.045, 0.1).translate(0.55 + i * 0.16, 1.47, 0)) },
  { name: 'logic', material: 'circuit-board', geometry: [round(1.1, 0.05, 0.8, 0.015).translate(1.95, 0.05, 0.35)] },
  { name: 'chip', material: 'black-plastic', geometry: [round(0.3, 0.07, 0.3, 0.015).translate(1.95, 0.11, 0.35)] },
  { name: 'display', material: 'screen', geometry: [round(0.9, 0.62, 0.04, 0.015).rotateX(rad(-14)).translate(1.95, 0.42, -0.35)] },
  { name: 'stand', material: 'steel', geometry: [round(0.1, 0.5, 0.03, 0.01).rotateX(rad(20)).translate(1.95, 0.24, -0.47), round(0.96, 0.04, 0.16, 0.015).rotateX(rad(-14)).translate(1.95, 0.09, -0.25)] },
].map((shape) => ({ colour: [0.5, 0.5, 0.5], ...shape }));

/** Write shapes as a GLB: a node each, of one mesh with their colour. */
export async function writeGlb(shapes) {
  const document = new Document();
  const buffer = document.createBuffer();
  const scene = document.createScene();
  const parents = new Map();
  for (const { name, colour, geometry } of shapes) {
    const material = document.createMaterial().setBaseColorFactor([...colour, 1]).setMetallicFactor(0).setRoughnessFactor(0.5);
    if (!parents.has(name)) {
      parents.set(name, document.createNode(name));
      scene.addChild(parents.get(name));
    }
    for (const { attributes, index } of geometry) {
      const accessor = (type, array) => document.createAccessor().setType(type).setArray(array).setBuffer(buffer);
      const primitive = document.createPrimitive().setMaterial(material).setAttribute('POSITION', accessor('VEC3', attributes.position.array)).setAttribute('NORMAL', accessor('VEC3', attributes.normal.array));
      if (index !== null) primitive.setIndices(accessor('SCALAR', new Uint32Array(index.array)));
      parents.get(name).addChild(document.createNode().setMesh(document.createMesh().addPrimitive(primitive)));
    }
  }
  return new WebIO().writeBinary(document);
}
