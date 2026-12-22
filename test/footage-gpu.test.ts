/** Footage in a `--gpu` render (seam B): a video Etoki made itself plays, as in software. */
import { spawnSync } from 'node:child_process';
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
import { openRenderSession } from '../src/render/browser.ts';

const work = mkdtempSync(join(tmpdir(), 'etoki-footage-gpu-'));
afterAll(() => rmSync(work, { recursive: true, force: true }));
const dist = join(import.meta.dirname, '../dist');
const cli = join(dist, 'etoki.mjs');
const etoki = (...args: string[]) => {
  const r = spawnSync(process.execPath, ['--no-experimental-strip-types', cli, ...args], { encoding: 'utf8' });
  return { status: r.status, stderr: r.stderr };
};

/** Whether this machine gives the render browser a graphics card at all. */
const hasCard = () =>
  openRenderSession('', new Map(), readFileSync(join(dist, 'page.js'), 'utf8'), { renderer: 'gpu' }).then(
    async (session) => (await session.close(), true),
    () => false,
  );

describe('footage with --gpu', { timeout: 120_000 }, () => {
  // Etoki's own videos (Constrained Baseline, full range) were refused by the card's decoder
  // ("EncodingError: Decoding error"), so a clip rendered with Etoki could not be Footage in a GPU render.
  it('plays a video that Etoki rendered', async () => {
    if (!(await hasCard())) return;
    const clip = join(work, 'clip');
    cpSync(join(import.meta.dirname, 'fixtures/one-beat'), clip, { recursive: true });
    writeFileSync(join(clip, 'etoki.yaml'), 'etoki: 1\noutput: { width: 640, height: 360, fps: 10 }\n');
    const script = join(clip, 'scripts/one-beat.yaml');
    writeFileSync(script, readFileSync(script, 'utf8').replace(/text: .*/, 'text: Hi'));
    expect(etoki('render', join(clip, 'scripts/one-beat.yaml'), '--only', 'video', '--no-captions', '--out', join(clip, 'out')).status).toBe(0);

    const project = join(work, 'project');
    mkdirSync(join(project, 'scripts'), { recursive: true });
    cpSync(join(clip, 'out/one-beat.mp4'), join(project, 'clip.mp4'));
    writeFileSync(join(project, 'etoki.yaml'), 'etoki: 1\noutput: { width: 160, height: 90, fps: 10 }\n');
    writeFileSync(
      join(project, 'scripts/play.yaml'),
      'etoki: 1\ntitle: Play\nstage:\n  - { id: clip, component: footage, params: { file: ../clip.mp4 }, visible: true }\n' +
        'chapters:\n  - id: c\n    beats:\n      - { id: b, say: "{clip play} It plays.", hold: 3s }\n',
    );
    const r = etoki('render', join(project, 'scripts/play.yaml'), '--gpu', '--only', 'video', '--out', join(project, 'out'));
    expect(r.stderr).not.toMatch(/Decoding error/);
    expect(r.status).toBe(0);
    expect(existsSync(join(project, 'out/play.mp4'))).toBe(true);
  });
});
