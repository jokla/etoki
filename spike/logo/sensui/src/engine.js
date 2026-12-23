// A small stage for flat-coloured solids: true parallel projection, so a front view is a 2D drawing.
import * as THREE from 'three';
import { SVGLoader } from 'three/examples/jsm/loaders/SVGLoader.js';
import { LineSegments2 } from 'three/examples/jsm/lines/LineSegments2.js';
import { LineSegmentsGeometry } from 'three/examples/jsm/lines/LineSegmentsGeometry.js';
import { LineMaterial } from 'three/examples/jsm/lines/LineMaterial.js';

export { THREE };

// ---- timing -------------------------------------------------------------------------------------
export const ease = {
  lin: (x) => x,
  io: (x) => (x < .5 ? 4 * x ** 3 : 1 - (-2 * x + 2) ** 3 / 2),
  in: (x) => x * x,
  out: (x) => 1 - (1 - x) ** 3,
  spring: (x) => (x >= 1 ? 1 : 1 - Math.exp(-6.2 * x) * Math.cos(11 * x)),
};
/** 0 to 1 between two times. */
export const ramp = (t, a, b, e = ease.io) => e(Math.min(1, Math.max(0, (t - a) / (b - a))));
export const mix = (a, b, k) => a + (b - a) * k;
export const rad = (d) => (d * Math.PI) / 180;

// ---- solids -------------------------------------------------------------------------------------
const loader = new SVGLoader();
/** SVG path data to three.js shapes, turned so that y points up. */
const shapesOf = (d, s, cx, cy) => {
  const { paths } = loader.parse(`<svg xmlns="http://www.w3.org/2000/svg"><path fill-rule="evenodd" d="${d}"/></svg>`);
  const flip = (ps) => ps.map((p) => new THREE.Vector2((p.x - cx) * s, -(p.y - cy) * s));
  return paths.flatMap((p) => p.toShapes()).map((sh) => {
    const { shape, holes } = sh.extractPoints(40);
    const out = new THREE.Shape(flip(shape));
    out.holes = holes.map((h) => new THREE.Path(flip(h)));
    return out;
  });
};
/** A plate cut to an outline; its origin is (cx, cy), half way through its thickness. */
export const plate = (d, depth, { s = 1, cx = 0, cy = 0 } = {}) => {
  const g = new THREE.ExtrudeGeometry(shapesOf(d, s, cx, cy), { depth, bevelEnabled: false, curveSegments: 1 });
  g.translate(0, 0, -depth / 2);
  return g;
};
const vert = `varying vec3 vN; void main(){ vN = normalMatrix * normal; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.); }`;
const frag = `uniform vec3 uC; uniform vec3 uDark; uniform float uShade; varying vec3 vN;
void main(){ vec3 n = normalize(gl_FrontFacing ? vN : -vN); float f = dot(n, normalize(vec3(-.35,.55,.76))) / .76;
 vec3 c = f < 1. ? mix(uC, uDark, min(1., (1.-f)*.55) * uShade) : mix(uC, vec3(1.), min(1., (f-1.)*.5) * uShade);
 gl_FragColor = vec4(c, 1.); }`;
const mat = () => new THREE.ShaderMaterial({ vertexShader: vert, fragmentShader: frag, side: THREE.DoubleSide, uniforms: { uC: { value: new THREE.Color() }, uDark: { value: new THREE.Color() }, uShade: { value: 0 } } });
const raw = (hex) => { const c = new THREE.Color(); const n = parseInt(hex.slice(1), 16); c.r = (n >> 16) / 255; c.g = ((n >> 8) & 255) / 255; c.b = (n & 255) / 255; return c; };
const blend = (a, b, k) => raw(a).lerp(raw(b), k);

/** One rigid piece: a plate whose edges are drawn once it opens. */
export class Piece extends THREE.Group {
  constructor(geo) {
    super();
    this.mats = [mat(), mat()]; // front and back, then the sides
    this.add(new THREE.Mesh(geo, this.mats));
    this.lm = new LineMaterial({ linewidth: 1.4, transparent: true, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -2 });
    this.add(new LineSegments2(new LineSegmentsGeometry().fromEdgesGeometry(new THREE.EdgesGeometry(geo, 32)), this.lm));
  }
  paint(pal) {
    this.mats[0].uniforms.uC.value.copy(pal.ink); this.mats[1].uniforms.uC.value.copy(pal.inkSide);
    for (const m of this.mats) m.uniforms.uDark.value.copy(pal.dark);
    this.lm.color.copy(pal.line);
  }
  at(p, r, s) { this.position.set(...p); this.rotation.set(rad(r[0]), rad(r[1]), rad(r[2])); this.scale.setScalar(s); }
  open(k, shade) { this.lm.opacity = k; this.children[1].visible = k > .01; for (const m of this.mats) m.uniforms.uShade.value = shade; }
}

/** The ball: it stretches along its way and squashes when it lands. */
export class Ball extends THREE.Group {
  constructor(r) { super(); this.r = r; this.matrixAutoUpdate = false; this.mat = mat(); this.add(new THREE.Mesh(new THREE.SphereGeometry(r, 72, 48), this.mat)); }
  paint(pal) { this.mat.uniforms.uC.value.copy(pal.accent); this.mat.uniforms.uDark.value.copy(pal.dark); }
  /** p: place; v: speed, units a second; squash: 0 to 1, flattened from above. */
  put(p, v = [0, 0, 0], squash = 0) {
    const V = new THREE.Vector3(...v), k = 1 + Math.min(.42, V.length() / 1500), M = new THREE.Matrix4();
    if (k > 1.001) { const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 0, 1), V.normalize()), R = new THREE.Matrix4().makeRotationFromQuaternion(q); M.copy(R).multiply(new THREE.Matrix4().makeScale(1 / Math.sqrt(k), 1 / Math.sqrt(k), k)).multiply(R.clone().invert()); }
    if (squash) M.premultiply(new THREE.Matrix4().makeScale(1 + squash * .55, 1 - squash, 1 + squash * .55));
    this.matrix.copy(M).setPosition(p[0], p[1] - squash * this.r, p[2]); this.matrixWorldNeedsUpdate = true;
  }
  open(k, shade) { this.mat.uniforms.uShade.value = shade; }
}

/** A smooth way through [time, [x, y, z]] points; it passes each at its time. */
export const way = (t, pts) => {
  const n = pts.length; if (t <= pts[0][0]) return [...pts[0][1]]; if (t >= pts[n - 1][0]) return [...pts[n - 1][1]];
  let i = 0; while (t > pts[i + 1][0]) i++;
  const [t0, a] = pts[i], [t1, b] = pts[i + 1], h = t1 - t0, u = (t - t0) / h;
  const tan = (j, c) => (j === 0 ? (pts[1][1][c] - pts[0][1][c]) / (pts[1][0] - pts[0][0]) : j === n - 1 ? (pts[j][1][c] - pts[j - 1][1][c]) / (pts[j][0] - pts[j - 1][0]) : (pts[j + 1][1][c] - pts[j - 1][1][c]) / (pts[j + 1][0] - pts[j - 1][0]));
  return [0, 1, 2].map((c) => (2 * u ** 3 - 3 * u * u + 1) * a[c] + (u ** 3 - 2 * u * u + u) * h * tan(i, c) + (3 * u * u - 2 * u ** 3) * b[c] + (u ** 3 - u * u) * h * tan(i + 1, c));
};
/** A number through [time, value] points without a stop in between; it rests only at the first and the last. */
export const flow = (t, pts) => {
  const n = pts.length; if (t <= pts[0][0]) return pts[0][1]; if (t >= pts[n - 1][0]) return pts[n - 1][1];
  let i = 0; while (t > pts[i + 1][0]) i++;
  const tan = (j) => (j === 0 || j === n - 1 ? 0 : (pts[j + 1][1] - pts[j - 1][1]) / (pts[j + 1][0] - pts[j - 1][0]));
  const [t0, a] = pts[i], [t1, b] = pts[i + 1], h = t1 - t0, u = (t - t0) / h;
  return (2 * u ** 3 - 3 * u * u + 1) * a + (u ** 3 - 2 * u * u + u) * h * tan(i) + (3 * u * u - 2 * u ** 3) * b + (u ** 3 - u * u) * h * tan(i + 1);
};
/** Speed of a place that depends on time. */
export const speed = (f, t, h = .008) => { const a = f(Math.max(0, t - h)), b = f(t + h); return [0, 1, 2].map((c) => (b[c] - a[c]) / (t + h - Math.max(0, t - h))); };

/** A dash-dot centre line, as on a technical drawing, hidden behind solids like any other thing. */
export class CentreLine extends THREE.Group {
  constructor(a, b, unit = 5) {
    super();
    const A = new THREE.Vector3(...a), B = new THREE.Vector3(...b), L = A.distanceTo(B), pts = [];
    for (let x = 0, dash = true; x < L; dash = !dash) {
      const l = dash ? unit * 2.6 : unit * .5; pts.push(...A.clone().lerp(B, x / L).toArray(), ...A.clone().lerp(B, Math.min(1, (x + l) / L)).toArray()); x += l + unit * .7;
    }
    this.lm = new LineMaterial({ linewidth: 1.5, transparent: true });
    this.add(new LineSegments2(new LineSegmentsGeometry().setPositions(pts), this.lm));
  }
  paint(pal) { this.lm.color.copy(pal.axis); }
  show(k) { this.visible = k > .01; this.lm.opacity = k; }
}

/** Looks: a rough stand-in for Etoki's Styles, colours only. */
export const looks = {
  Colour: { bg: '#ffffff', ink: (c) => c.ink, accent: (c) => c.accent, side: .62, axis: '#e0367a' },
  Night: { bg: '#14151a', ink: (c) => c.night, accent: (c) => c.nightAccent, side: .55, axis: '#ffd23f' },
  'One colour': { bg: '#ffffff', ink: () => '#000000', accent: () => '#000000', side: .72, axis: '#000000', flat: true },
  Reversed: { bg: '#000000', ink: () => '#ffffff', accent: () => '#ffffff', side: .62, axis: '#ffffff', flat: true },
  Blueprint: { bg: '#0f4c9c', ink: () => '#f2f8ff', accent: () => '#f2f8ff', side: .72, axis: '#9fd0ff', flat: true, grid: true },
};
export const palette = (look, c) => {
  const l = looks[look], ink = l.ink(c), accent = l.accent(c);
  return { ink: raw(ink), accent: raw(accent), inkSide: blend(ink, l.bg, l.side), line: raw(l.bg), dark: l.flat ? blend(ink, l.bg, .55) : blend(ink, '#000000', .55), axis: raw(l.axis), bg: l.bg };
};

export class Stage {
  constructor(canvas, logo) {
    this.canvas = canvas; this.logo = logo;
    this.gl = new THREE.WebGLRenderer({ canvas, antialias: true, preserveDrawingBuffer: true });
    this.gl.outputColorSpace = THREE.LinearSRGBColorSpace;
    this.scene = new THREE.Scene(); this.root = new THREE.Group(); this.scene.add(this.root);
    this.cam = new THREE.OrthographicCamera(-1, 1, 1, -1, -3000, 3000);
    this.made = logo.build(this.root); this.items = [];
    this.root.traverse((o) => { if (o.paint) this.items.push(o); });
    this.drag = [0, 0];
  }
  paint(look) { this.pal = palette(look, this.logo.colours); for (const i of this.items) i.paint(this.pal); this.gl.setClearColor(raw(this.pal.bg), looks[look].grid ? 0 : 1); }
  size(w, h, dpr = Math.min(2, devicePixelRatio)) { this.w = w; this.h = h; this.gl.setPixelRatio(dpr); this.gl.setSize(w, h, false); for (const i of this.items) i.lm?.resolution.set(w, h); }
  draw(t) {
    const v = this.logo.pose(t, this.made);
    // On a narrow screen the open word must still fit.
    const high = Math.max(v.high, v.wide * this.h / this.w), W = high * this.w / this.h;
    Object.assign(this.cam, { left: -W / 2, right: W / 2, top: high / 2, bottom: -high / 2 }); this.cam.updateProjectionMatrix();
    this.root.rotation.set(rad(v.pitch + this.drag[1]), rad(v.yaw + this.drag[0]), 0);
    this.root.position.set(v.x ?? 0, v.y ?? 0, 0);
    const turned = Math.min(1, (Math.abs(this.drag[0]) + Math.abs(this.drag[1])) / 8);
    for (const i of this.items) i.open?.(Math.max(v.open, turned), Math.max(v.shade ?? v.open, turned));
    this.gl.render(this.scene, this.cam);
  }
}
