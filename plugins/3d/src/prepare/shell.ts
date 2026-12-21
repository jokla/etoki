/**
 * Shells: what can be seen of a Part from outside, the Part on its own. Found by drawing its
 * triangles, each in a colour of its own, from directions all around it in Etoki's pinned
 * software browser, and keeping those that show (and their neighbours, so that no pinholes
 * appear). See-through triangles hide nothing. Directions are added until new ones find almost
 * nothing; then directions not used so far check the result against the whole Part.
 */
import type { Material } from '@gltf-transform/core';
import type { Page } from 'playwright';
import type { Piece } from './merge.ts';
import type { PlacedPart } from './repeats.ts';

/** What came of one Part's Shell. */
export interface ShellReport extends Omit<ShellResult, 'of'> {
  name: string;
}

/**
 * The Parts with only the Shell of those named in `shells`. A repeat of another Part gets the
 * Shell worked out for that one (they are alike, so it is the same), which keeps them sharing their geometry.
 */
export async function keepShells(parts: readonly PlacedPart[], shells: ReadonlySet<string>, seeThrough: (material: Material | null) => boolean, openPage: () => Promise<Page>, limits: Limits = LIMITS): Promise<{ parts: PlacedPart[]; reports: ShellReport[] }> {
  if (!parts.some(({ name }) => shells.has(name))) return { parts: [...parts], reports: [] };
  const page = await openPage();
  // By the indices of a Part's first piece, which its repeats share.
  const done = new Map<Uint32Array, ShellResult>();
  const reports: ShellReport[] = [];
  const kept: PlacedPart[] = [];
  for (const part of parts) {
    if (!shells.has(part.name) || part.pieces.length === 0) {
      kept.push(part);
      continue;
    }
    const key = part.pieces[0]!.indices;
    let result = done.get(key);
    if (result === undefined) done.set(key, (result = await shellOf(page, part.pieces, part.pieces.map(({ material }) => seeThrough(material)), limits)));
    const { of, ...report } = result;
    reports.push({ name: part.name, ...report });
    kept.push({ ...part, pieces: part.pieces.flatMap(({ material }, i) => (of[i] === null ? [] : [{ ...of[i]!, material }])) });
  }
  return { parts: kept, reports };
}

export interface ShellResult {
  /** The Shell, a piece for each piece of the Part that kept something, with arrays of its own. `of[i]` is what piece i became, or null. */
  of: (Piece | null)[];
  /** Triangles before and after. */
  before: number;
  after: number;
  /** How many directions it was drawn from. */
  directions: number;
  /** The share of the Part's pixels, from directions not used to find it, that differ from the whole Part. */
  differs: number;
}

/** More of a Part's pixels than this may not differ from the whole Part, or Etoki warns. */
export const DIFFERS = 0.001;

const triangles = (pieces: readonly Piece[]) => pieces.reduce((sum, { indices }) => sum + indices.length / 3, 0);

/** What to tell the author: the triangles of each Part before and after, and the Shells that differ from their Parts. */
export function shellNotes(before: readonly PlacedPart[], after: readonly PlacedPart[], reports: readonly ShellReport[]): { figures: string[]; warnings: string[] } {
  const [all, kept] = [before, after].map((parts) => parts.reduce((sum, { pieces }) => sum + triangles(pieces), 0)) as [number, number];
  const each = after.map(({ name, pieces }, i) => {
    const [had, has] = [triangles(before[i]!.pieces), triangles(pieces)];
    return `${name} ${has}${reports.some((r) => r.name === name) ? ` of ${had} (Shell)` : has === had ? '' : ` of ${had}`}`;
  });
  const fewer = all === kept ? '' : `, ${Math.round((100 * (all - kept)) / all)}% fewer`;
  const warnings = reports
    .filter(({ differs }) => differs > DIFFERS)
    .map(({ name, differs }) => `the Shell of "${name}" differs from the whole Part in ${(100 * differs).toFixed(2)}% of its pixels, seen from directions not used to find it; look at it closely, or give it "keep: all"`);
  return { figures: [`triangles: ${kept} of ${all} kept${fewer}; ${each.join(', ')}`], warnings };
}

export interface Limits {
  /** Pixels across the picture of a Part, from each direction. */
  size: number;
  /** Directions drawn at once; drawing stops after a batch that found fewer new triangles than `almostNothing` of those found, or at `most`. */
  batch: number;
  almostNothing: number;
  most: number;
  /** Directions that check the result. */
  checks: number;
}
const LIMITS: Limits = { size: 384, batch: 16, almostNothing: 0.002, most: 256, checks: 24 };

/** Works out the Shell of one Part from its pieces; `seeThrough[i]` says whether piece i hides what is behind it. */
async function shellOf(page: Page, pieces: readonly Piece[], seeThrough: readonly boolean[], { size, batch, almostNothing, most, checks }: Limits): Promise<ShellResult> {
  const counts = pieces.map(({ indices }) => indices.length / 3);
  const total = counts.reduce((a, b) => a + b, 0);
  // Every triangle as its three corners, the opaque ones first: a triangle's number is its place here.
  const order = [...pieces.keys()].sort((a, b) => Number(seeThrough[a]) - Number(seeThrough[b]) || a - b);
  const corners = new Float32Array(total * 9);
  let at = 0;
  for (const i of order) {
    const { attributes, indices } = pieces[i]!;
    const position = attributes.get('POSITION')!.values;
    for (const index of indices) corners.set([position[3 * index]!, position[3 * index + 1]!, position[3 * index + 2]!], 3 * at++);
  }
  const opaque = order.filter((i) => !seeThrough[i]).reduce((sum, i) => sum + counts[i]!, 0);

  await page.evaluate(setUp, { corners: toBase64(new Uint8Array(corners.buffer)), opaque, size });
  const found = await page.evaluate(findVisible, { batch, almostNothing, most });
  const seen = fromBase64(found.seen);
  const kept = withNeighbours(corners, seen);
  // Far along the sequence, so none of these was used to find what is seen.
  const differs = await page.evaluate(compare, { kept: toBase64(kept), first: 100_000, count: checks });

  // Back to the pieces, in their own order.
  const keptOf: Uint8Array[] = [];
  at = 0;
  for (const i of order) {
    keptOf[i] = kept.subarray(at, at + counts[i]!);
    at += counts[i]!;
  }
  const of = pieces.map((piece, i) => cut(piece, keptOf[i]!));
  return { of, before: total, after: kept.reduce((sum, k) => sum + k, 0), directions: found.directions, differs };
}

/** A piece with only the triangles that are kept, its vertices renumbered; null if none are. Never writes into the piece's own arrays. */
function cut({ material, attributes, indices }: Piece, kept: Uint8Array): Piece | null {
  const count = kept.reduce((sum, k) => sum + k, 0);
  if (count === 0) return null;
  const renumbered = new Map<number, number>();
  const newIndices = new Uint32Array(count * 3);
  let at = 0;
  kept.forEach((k, triangle) => {
    if (k === 0) return;
    for (let corner = 0; corner < 3; corner++) {
      const vertex = indices[3 * triangle + corner]!;
      let to = renumbered.get(vertex);
      if (to === undefined) renumbered.set(vertex, (to = renumbered.size));
      newIndices[at++] = to;
    }
  });
  const newAttributes = new Map([...attributes].map(([name, { size, values }]) => {
    const own = new Float64Array(renumbered.size * size);
    for (const [from, to] of renumbered) own.set(values.subarray(from * size, from * size + size), to * size);
    return [name, { size, values: own }] as const;
  }));
  return { material, attributes: newAttributes, indices: newIndices };
}

/** Those seen and every triangle that shares a corner with one of them. */
function withNeighbours(corners: Float32Array, seen: Uint8Array): Uint8Array {
  const key = (triangle: number, corner: number) => {
    const at = 9 * triangle + 3 * corner;
    return `${corners[at]},${corners[at + 1]},${corners[at + 2]}`;
  };
  const near = new Set<string>();
  seen.forEach((s, triangle) => {
    if (s !== 0) for (let corner = 0; corner < 3; corner++) near.add(key(triangle, corner));
  });
  return seen.map((s, triangle) => (s !== 0 || [0, 1, 2].some((corner) => near.has(key(triangle, corner))) ? 1 : 0));
}

function toBase64(bytes: Uint8Array): string {
  return Buffer.from(bytes.buffer, bytes.byteOffset, bytes.byteLength).toString('base64');
}
function fromBase64(text: string): Uint8Array {
  return new Uint8Array(Buffer.from(text, 'base64'));
}

// What follows runs in the page: each function on its own, sharing what it needs through `window.etokiShell`.

interface PageShell {
  gl: WebGL2RenderingContext;
  size: number;
  triangles: number;
  opaque: number;
  centre: [number, number, number];
  radius: number;
  program: WebGLProgram;
  vaos: [WebGLVertexArrayObject, WebGLVertexArrayObject];
  /** Draws from a direction: the number of the triangle in front at each pixel (0 for none) of the opaque ones, then of the see-through ones over them. */
  draw(direction: [number, number, number]): [Uint32Array, Uint32Array];
  /** The direction of the n-th of a sequence that spreads out evenly however far it goes. */
  direction(n: number): [number, number, number];
}

function setUp({ corners, opaque, size }: { corners: string; opaque: number; size: number }): void {
  const bytes = Uint8Array.from(atob(corners), (c) => c.charCodeAt(0));
  const points = new Float32Array(bytes.buffer);
  const triangles = points.length / 9;
  const canvas = document.createElement('canvas');
  const gl = canvas.getContext('webgl2', { antialias: false })!;
  const shader = (type: number, source: string) => {
    const s = gl.createShader(type)!;
    gl.shaderSource(s, source);
    gl.compileShader(s);
    if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s) ?? 'shader');
    return s;
  };
  const program = gl.createProgram()!;
  gl.attachShader(program, shader(gl.VERTEX_SHADER, `#version 300 es
    in vec3 point;
    uniform vec3 centre, right, up, toward;
    uniform float radius;
    uniform uint first;
    flat out uint id;
    void main() {
      vec3 q = point - centre;
      gl_Position = vec4(dot(q, right) / radius, dot(q, up) / radius, -0.99 * dot(q, toward) / radius, 1.0);
      id = first + uint(gl_VertexID / 3) + 1u;
    }`));
  gl.attachShader(program, shader(gl.FRAGMENT_SHADER, `#version 300 es
    precision highp float;
    flat in uint id;
    out vec4 colour;
    void main() {
      colour = vec4(float(id & 255u), float((id >> 8) & 255u), float((id >> 16) & 255u), float((id >> 24) & 255u)) / 255.0;
    }`));
  gl.linkProgram(program);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(program) ?? 'program');

  const vao = (from: number, to: number) => {
    const v = gl.createVertexArray()!;
    gl.bindVertexArray(v);
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ARRAY_BUFFER, points.subarray(from * 9, to * 9), gl.STATIC_DRAW);
    const location = gl.getAttribLocation(program, 'point');
    gl.enableVertexAttribArray(location);
    gl.vertexAttribPointer(location, 3, gl.FLOAT, false, 0, 0);
    return v;
  };
  const vaos: [WebGLVertexArrayObject, WebGLVertexArrayObject] = [vao(0, opaque), vao(opaque, triangles)];

  const frame = gl.createFramebuffer();
  gl.bindFramebuffer(gl.FRAMEBUFFER, frame);
  for (const [format, attachment] of [[gl.RGBA8, gl.COLOR_ATTACHMENT0], [gl.DEPTH_COMPONENT24, gl.DEPTH_ATTACHMENT]] as const) {
    const buffer = gl.createRenderbuffer();
    gl.bindRenderbuffer(gl.RENDERBUFFER, buffer);
    gl.renderbufferStorage(gl.RENDERBUFFER, format, size, size);
    gl.framebufferRenderbuffer(gl.FRAMEBUFFER, attachment, gl.RENDERBUFFER, buffer);
  }
  gl.viewport(0, 0, size, size);
  gl.useProgram(program);
  gl.disable(gl.CULL_FACE);
  gl.disable(gl.BLEND);
  gl.disable(gl.DITHER);

  // The sphere around all points.
  const low = [Infinity, Infinity, Infinity];
  const high = [-Infinity, -Infinity, -Infinity];
  for (let i = 0; i < points.length; i++) {
    low[i % 3] = Math.min(low[i % 3]!, points[i]!);
    high[i % 3] = Math.max(high[i % 3]!, points[i]!);
  }
  const centre = [0, 1, 2].map((i) => (low[i]! + high[i]!) / 2) as [number, number, number];
  let radius = 0;
  for (let i = 0; i < points.length; i += 3) radius = Math.max(radius, Math.hypot(points[i]! - centre[0], points[i + 1]! - centre[1], points[i + 2]! - centre[2]));
  radius = radius * 1.01 || 1;

  const uniform = (name: string) => gl.getUniformLocation(program, name);
  const read = () => {
    const pixels = new Uint8Array(size * size * 4);
    gl.readPixels(0, 0, size, size, gl.RGBA, gl.UNSIGNED_BYTE, pixels);
    return new Uint32Array(pixels.buffer);
  };
  const halton = (n: number, base: number) => {
    let [result, f] = [0, 1];
    for (let i = n; i > 0; i = Math.floor(i / base)) {
      f /= base;
      result += f * (i % base);
    }
    return result;
  };
  const shell: PageShell = {
    gl,
    size,
    triangles,
    opaque,
    centre,
    radius,
    program,
    vaos,
    direction(n) {
      const z = 1 - 2 * halton(n, 2);
      const angle = 2 * Math.PI * halton(n, 3);
      const r = Math.sqrt(Math.max(0, 1 - z * z));
      return [r * Math.cos(angle), r * Math.sin(angle), z];
    },
    draw(toward) {
      const other: [number, number, number] = Math.abs(toward[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0];
      const cross = (a: number[], b: number[]): [number, number, number] => [a[1]! * b[2]! - a[2]! * b[1]!, a[2]! * b[0]! - a[0]! * b[2]!, a[0]! * b[1]! - a[1]! * b[0]!];
      const right = cross(other, toward);
      const length = Math.hypot(...right);
      const unitRight = right.map((x) => x / length) as [number, number, number];
      gl.uniform3fv(uniform('centre'), centre);
      gl.uniform3fv(uniform('right'), unitRight);
      gl.uniform3fv(uniform('up'), cross(toward, unitRight));
      gl.uniform3fv(uniform('toward'), toward);
      gl.uniform1f(uniform('radius'), radius);
      gl.clearColor(0, 0, 0, 0);
      gl.clearDepth(1);
      gl.enable(gl.DEPTH_TEST);
      gl.depthFunc(gl.LESS);
      gl.depthMask(true);
      gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
      gl.uniform1ui(uniform('first'), 0);
      gl.bindVertexArray(vaos[0]);
      gl.drawArrays(gl.TRIANGLES, 0, opaque * 3);
      const front = read();
      // See-through ones over what is in front of them, hiding nothing.
      gl.clear(gl.COLOR_BUFFER_BIT);
      gl.depthFunc(gl.LEQUAL);
      gl.depthMask(false);
      gl.uniform1ui(uniform('first'), opaque);
      gl.bindVertexArray(vaos[1]);
      gl.drawArrays(gl.TRIANGLES, 0, (triangles - opaque) * 3);
      return [front, read()];
    },
  };
  (window as unknown as { etokiShell: PageShell }).etokiShell = shell;
}

function findVisible({ batch, almostNothing, most }: { batch: number; almostNothing: number; most: number }): { seen: string; directions: number } {
  const shell = (window as unknown as { etokiShell: PageShell }).etokiShell;
  const seen = new Uint8Array(shell.triangles);
  let [found, n] = [0, 0];
  while (n < most) {
    let fresh = 0;
    for (let i = 0; i < batch; i++) {
      for (const ids of shell.draw(shell.direction(++n))) {
        for (const id of ids) {
          if (id !== 0 && seen[id - 1] === 0) {
            seen[id - 1] = 1;
            fresh++;
          }
        }
      }
    }
    found += fresh;
    if (fresh <= almostNothing * found) break;
  }
  let text = '';
  for (let i = 0; i < seen.length; i += 0x8000) text += String.fromCharCode(...seen.subarray(i, i + 0x8000));
  return { seen: btoa(text), directions: n };
}

function compare({ kept, first, count }: { kept: string; first: number; count: number }): number {
  const shell = (window as unknown as { etokiShell: PageShell }).etokiShell;
  const keep = Uint8Array.from(atob(kept), (c) => c.charCodeAt(0));
  let [part, differ] = [0, 0];
  for (let n = first; n < first + count; n++) {
    const [front, over] = shell.draw(shell.direction(n));
    for (let i = 0; i < front.length; i++) {
      const [a, b] = [front[i]!, over[i]!];
      if (a === 0 && b === 0) continue;
      part++;
      // What is in front stays in front once the rest is gone, so a pixel differs only where it shows something removed.
      if ((a !== 0 && keep[a - 1] === 0) || (b !== 0 && keep[b - 1] === 0)) differ++;
    }
  }
  return part === 0 ? 0 : differ / part;
}
