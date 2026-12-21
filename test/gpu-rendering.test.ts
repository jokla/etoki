/** `output.renderer: gpu` and `--gpu`: software is the default, and a graphics card is never faked. */
import { spawnSync } from 'node:child_process';
import { cpSync, existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
import { loadProject } from '../src/project/load.ts';
import { assemblyProject } from './support/assembly.ts';
import { openRenderSession } from '../src/render/browser.ts';
import { GraphicsError, isSoftwareRenderer } from '../src/render/renderer.ts';

const work = mkdtempSync(join(tmpdir(), 'etoki-gpu-'));
afterAll(() => rmSync(work, { recursive: true, force: true }));
const dist = join(import.meta.dirname, '../dist');
const cli = join(dist, 'etoki.mjs');
const pageScript = readFileSync(join(dist, 'page.js'), 'utf8');
/** Environment that hides the machine's graphics drivers from Chromium (for this process only), as on a machine with no card. */
const NO_DRIVERS = { VK_ICD_FILENAMES: '/nonexistent', VK_DRIVER_FILES: '/nonexistent', __EGL_VENDOR_LIBRARY_FILENAMES: '/nonexistent' };
const etoki = (...args: string[]) => run({}, ...args);
const run = (env: Record<string, string>, ...args: string[]) => {
  const r = spawnSync(process.execPath, ['--no-experimental-strip-types', cli, ...args], { encoding: 'utf8', env: { ...process.env, ...env } });
  return { status: r.status, stdout: r.stdout, stderr: r.stderr };
};

let counter = 0;
/** A copy of the one-beat fixture with `output` fields added; returns its Script. */
function project(output = ''): string {
  const dir = join(work, `p${counter++}`);
  cpSync(join(import.meta.dirname, 'fixtures/one-beat'), dir, { recursive: true });
  writeFileSync(join(dir, 'etoki.yaml'), `etoki: 1\noutput: { fps: 5${output} }\n`);
  return join(dir, 'scripts/one-beat.yaml');
}

/** Chromium arguments that force software drawing: what a machine with no usable graphics card gives. */
const NO_CARD = ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'];

describe('which renderers count as software', () => {
  it.each([
    'ANGLE (Google, Vulkan 1.3.0 (SwiftShader Device (Subzero) (0x0000C0DE)), SwiftShader driver)',
    'ANGLE (Mesa, llvmpipe (LLVM 15.0.7, 256 bits), OpenGL 4.5)',
    'Mesa softpipe',
    'Microsoft Basic Render Driver',
    'Google SwiftShader',
  ])('%s', (name) => expect(isSoftwareRenderer(name)).toBe(true));

  it.each([
    'ANGLE (NVIDIA, Vulkan 1.4.329 (NVIDIA NVIDIA GeForce RTX 5080 (0x00002C02)), NVIDIA)',
    'ANGLE (Intel, Mesa Intel(R) UHD Graphics 620 (KBL GT2), OpenGL 4.6)',
    'Apple M2',
  ])('not %s', (name) => expect(isSoftwareRenderer(name)).toBe(false));
});

describe('the renderer setting', () => {
  it('is software unless the project says gpu', () => {
    expect(loadProject(project()).settings.output.renderer).toBe('software');
    expect(loadProject(project(', renderer: gpu')).settings.output.renderer).toBe('gpu');
  });

  it('rejects anything else, naming the choices', () => {
    expect(() => loadProject(project(', renderer: cuda'))).toThrow(/output\.renderer.*software.*gpu/s);
  });
});

describe('the render browser', () => {
  it('draws in software by default, whatever graphics card the machine has', async () => {
    const session = await openRenderSession('', new Map(), pageScript);
    try {
      expect(session.graphics).toMatch(/swiftshader/i);
    } finally {
      await session.close();
    }
  });

  it('stops with a clear error when --gpu is asked for and the browser got a software renderer', async () => {
    const error = await openRenderSession('', new Map(), pageScript, { renderer: 'gpu', chromiumArgs: NO_CARD }).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(GraphicsError);
    expect((error as Error).message).toMatch(/graphics card/);
    expect((error as Error).message).toMatch(/SwiftShader/);
    expect((error as Error).message).toMatch(/without --gpu/);
  });
});

describe('etoki render', { timeout: 60_000 }, () => {
  it('writes the renderer the default used into timeline.json, with no warning', () => {
    const out = join(work, 'default');
    const r = etoki('render', project(), '--out', out, '--only', 'snapshots,timeline');
    expect(r.status).toBe(0);
    expect(JSON.parse(readFileSync(join(out, 'timeline.json'), 'utf8')).renderer).toBe('software');
    expect(r.stderr).not.toMatch(/reproducible/);
  });

  it('gives the same bytes twice in software', () => {
    const script = project();
    const [a, b] = ['a', 'b'].map((n) => {
      const out = join(work, `same-${n}`);
      expect(etoki('render', script, '--out', out, '--only', 'video').status).toBe(0);
      return readFileSync(join(out, 'one-beat.mp4'));
    });
    expect(a!.equals(b!)).toBe(true);
  });

  it('gives the same bytes with the graphics drivers visible and hidden', () => {
    const script = project();
    const [seen, hidden] = [{}, NO_DRIVERS].map((env, i) => {
      const out = join(work, `drivers-${i}`);
      expect(run(env, 'render', script, '--out', out, '--only', 'video').status).toBe(0);
      return readFileSync(join(out, 'one-beat.mp4'));
    });
    expect(seen!.equals(hidden!)).toBe(true);
  });

  it('gives the same bytes for a 3D Assembly with the card visible and hidden', () => {
    const script = assemblyProject(join(work, 'assembly'));
    // VK_DRIVER_FILES is left alone here: hiding it also hides the SwiftShader that WebGL needs.
    const hidden = { VK_ICD_FILENAMES: '/nonexistent', __EGL_VENDOR_LIBRARY_FILENAMES: '/nonexistent' };
    const [seen, gone] = [{}, hidden].map((env, i) => {
      const out = join(work, `assembly-${i}`);
      expect(run(env, 'render', script, '--out', out, '--only', 'video').status).toBe(0);
      return readFileSync(join(out, 'device.mp4'));
    });
    expect(seen!.equals(gone!)).toBe(true);
  });

  it('with --gpu and no usable graphics card says so and writes nothing', () => {
    const out = join(work, 'no-card');
    const r = run(NO_DRIVERS, 'render', project(), '--gpu', '--out', out, '--only', 'snapshots,timeline');
    expect(r.status).not.toBe(0);
    expect(r.stderr).toMatch(/could not use a graphics card/);
    expect(existsSync(join(out, 'timeline.json'))).toBe(false);
  });

  it('with --gpu either uses the card and says so, or stops and writes nothing; it never falls back', async () => {
    const probe = await openRenderSession('', new Map(), pageScript, { renderer: 'gpu' }).then(
      async (s) => (await s.close(), true),
      () => false,
    );
    const out = join(work, 'gpu');
    const r = etoki('render', project(), '--gpu', '--out', out, '--only', 'snapshots,timeline');
    if (probe) {
      expect(r.status).toBe(0);
      expect(JSON.parse(readFileSync(join(out, 'timeline.json'), 'utf8')).renderer).toBe('gpu');
      expect(r.stderr).toMatch(/Warning: .*not reproducible/);
    } else {
      expect(r.status).not.toBe(0);
      expect(r.stderr).toMatch(/graphics card/);
    }
  });
});
