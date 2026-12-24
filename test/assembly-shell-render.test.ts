/** Shells in the outputs (seam B): the bundled CLI, drawn in software at 320×180. */
import { spawnSync } from 'node:child_process';
import { mkdtempSync, readdirSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { WebIO } from '@gltf-transform/core';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { assemblyProject } from './support/assembly.ts';
import { boxGlb, type BoxNode, type Vec3 } from './support/glb.ts';

const work = mkdtempSync(join(tmpdir(), 'etoki-assembly-shell-render-test-'));
afterAll(() => rmSync(work, { recursive: true, force: true }));

function etoki(...args: string[]) {
  const result = spawnSync(process.execPath, ['--no-experimental-strip-types', join(import.meta.dirname, '../dist/etoki.mjs'), ...args], { encoding: 'utf8' });
  return { status: result.status, out: result.stdout, err: result.stderr };
}

const box = (name: string, min: Vec3, max: Vec3, colour: Vec3, material?: string): BoxNode => ({ name, box: [min, max], colour, ...(material !== undefined ? { material } : {}) });

/** A housing holding a secret mechanism, with a textured, named material, and a cover beside it that comes off. */
async function product(): Promise<Uint8Array> {
  const shapes = [
    { name: 'Housing', children: [box('Housing body', [-10, -6, -6], [0, 6, 6], [0.8, 0.1, 0.1]), box('Secret mechanism', [-7, -3, -3], [-3, 3, 3], [0.1, 0.8, 0.1], 'Secret alloy')] },
    box('Cover', [0, -6, -6], [6, 6, 6], [0.1, 0.1, 0.8]),
  ];
  const io = new WebIO();
  const document = await io.readBinary(boxGlb(shapes));
  const material = document.getRoot().listMaterials().find((m) => m.getName() === 'Secret alloy')!;
  const pixel = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64');
  material.setBaseColorTexture(document.createTexture('Secret pattern').setImage(pixel).setMimeType('image/png').setURI('secret-pattern.png'));
  return io.writeBinary(document);
}

/** The names of what is removed; in the prepared file, even one word of them. */
const SECRETS = /secret[ -_]?(mechanism|alloy|pattern)/i;
const WORDS = /secret|mechanism|alloy|pattern/i;

/** Renders the project into its own folder, from nothing (no cache): the prepared GLB, the Presentation and the settled frame of each Beat. */
function render(name: string, shapes: Uint8Array, keep: string) {
  const root = join(work, name);
  const script = assemblyProject(root, {
    shapes,
    model: `parts:\n  housing: { from: [Housing], keep: ${keep} }\n  cover: { from: [Cover], explode: { axis: x, distance: 1 } }\n`,
    beats: ['{ id: closed, say: A housing., snapshot: true }', '{ id: open, say: "Its cover {device explode} comes off.", hold: 2s, snapshot: true }'],
  });
  const result = etoki('render', script, '--only', 'presentation,snapshots', '--out', join(root, 'out'));
  expect(result.err).toBe('');
  const folder = join(root, '.etoki/prepared');
  const glb = readFileSync(join(folder, readdirSync(folder, { recursive: true, encoding: 'utf8' }).find((f) => f.endsWith('.glb'))!));
  const file = (path: string) => readFileSync(join(root, 'out', path));
  return { out: result.out, glb, html: file('device.html'), closed: file('snapshots/closed.png'), open: file('snapshots/open.png') };
}

describe('a Shell in the outputs', () => {
  let shapes: Uint8Array;
  let shell: ReturnType<typeof render>;
  let again: ReturnType<typeof render>;
  let whole: ReturnType<typeof render>;
  beforeAll(async () => {
    shapes = await product();
    for (const name of ['Secret mechanism', 'Secret alloy', 'Secret pattern']) expect(Buffer.from(shapes).toString('latin1')).toContain(name);
    shell = render('shell', shapes, 'shell');
    again = render('again', shapes, 'shell');
    whole = render('whole', shapes, 'all');
  }, 300_000);

  it('leaves no trace of what was removed in the HTML or the prepared file: no names, materials or textures', () => {
    const traces = (bytes: Buffer, names: RegExp) => [...bytes.toString('latin1').matchAll(new RegExp(`.{0,30}(${names.source}).{0,30}`, 'gi'))].map(([text]) => text);
    expect(traces(shell.html, SECRETS)).toEqual([]);
    expect(traces(shell.glb, WORDS)).toEqual([]);
    expect(shell.glb.toString('latin1')).not.toContain('image/png');
    expect(whole.glb.toString('latin1')).toContain('image/png');
  });

  it('gives the same bytes twice', () => {
    expect(again.glb.equals(shell.glb)).toBe(true);
    expect(again.html.equals(shell.html)).toBe(true);
    expect(again.open.equals(shell.open)).toBe(true);
  });

  it('looks like the whole Part, also where the cover was, once the cover comes off', () => {
    expect(shell.closed.equals(whole.closed)).toBe(true);
    expect(shell.open.equals(whole.open)).toBe(true);
  });

  it('makes the HTML smaller, and the report says by how much', () => {
    expect(shell.html.length).toBeLessThan(whole.html.length);
    expect(shell.out).toMatch(/^ {2}models\/device\.yaml: triangles: 24 of 36 kept, 33% fewer; housing 12 of 24 \(Shell\), cover 12$/m);
    console.log(`HTML: ${whole.html.length} bytes with keep: all, ${shell.html.length} with keep: shell (${whole.html.length - shell.html.length} fewer)`);
  });
});

