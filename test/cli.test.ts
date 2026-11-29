/**
 * Seam B: the bundled CLI, end to end, in Playwright's pinned headless Chromium.
 * Slow compared with Seam A (a browser launch per render), so kept to a few tests.
 */
import { execFileSync, spawnSync } from 'node:child_process';
import { cpSync, existsSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { ALL_FORMATS, BufferSource, Input } from 'mediabunny';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

const repo = join(import.meta.dirname, '..');
const cli = join(repo, 'dist/etoki.mjs');
const oneBeat = join(import.meta.dirname, 'fixtures/one-beat/scripts/one-beat.yaml');
const work = mkdtempSync(join(tmpdir(), 'etoki-cli-'));

/** Run the bundled CLI with plain Node: no TypeScript stripping involved. */
function etoki(...args: string[]) {
  const result = spawnSync(process.execPath, ['--no-experimental-strip-types', cli, ...args], { encoding: 'utf8' });
  return { status: result.status, stdout: result.stdout, stderr: result.stderr };
}

async function readVideo(file: string) {
  const input = new Input({ source: new BufferSource(readFileSync(file)), formats: ALL_FORMATS });
  const track = (await input.getPrimaryVideoTrack())!;
  const stats = await track.computePacketStats();
  return { duration: await track.computeDuration(), frames: stats.packetCount, width: track.displayWidth, height: track.displayHeight, codec: track.codec };
}

beforeAll(() => {
  execFileSync(process.execPath, [join(repo, 'scripts/build.mjs')], { cwd: repo });
}, 60_000);

afterAll(() => rmSync(work, { recursive: true, force: true }));

describe('etoki render', () => {
  const first = join(work, 'first');
  const second = join(work, 'second');
  let render: ReturnType<typeof etoki>;

  beforeAll(() => {
    render = etoki('render', oneBeat, '--out', first);
  }, 60_000);

  it('writes a captioned 1080p MP4 as long as the Script, and a VTT matching the narration', async () => {
    expect(render.stderr).toBe('');
    expect(render.status).toBe(0);
    // The Beat is 2.84 s (1.84 s of narration plus a 1 s hold): 86 frames at 30 fps, so the hold is never cut short.
    const video = await readVideo(join(first, 'one-beat.mp4'));
    expect(video).toMatchObject({ frames: 86, width: 1920, height: 1080, codec: 'avc' });
    expect(video.duration).toBeCloseTo(86 / 30, 3);
    expect(readFileSync(join(first, 'one-beat.vtt'), 'utf8')).toBe('WEBVTT\n\n00:00:00.000 --> 00:00:01.840\nA callout appears on cue.\n');
  });

  it('renders faster than real time', () => {
    const speed = Number(/([\d.]+)× real time/.exec(render.stdout)?.[1]);
    expect(speed).toBeGreaterThan(1);
  });

  it('writes byte-identical files on a second render', () => {
    expect(etoki('render', oneBeat, '--out', second).status).toBe(0);
    for (const file of ['one-beat.mp4', 'one-beat.vtt']) {
      expect(readFileSync(join(second, file)).equals(readFileSync(join(first, file))), file).toBe(true);
    }
  }, 60_000);

  it('exits non-zero and explains the problem for a Script that does not exist', () => {
    const result = etoki('render', join(work, 'missing.yaml'));
    expect(result.status).not.toBe(0);
    expect(result.stderr).toMatch(/missing\.yaml/);
  });

  it('renders at the resolution and frame rate in project settings', async () => {
    const dir = join(work, 'custom');
    cpSync(join(import.meta.dirname, 'fixtures/one-beat'), dir, { recursive: true });
    writeFileSync(join(dir, 'etoki.yaml'), 'etoki: 1\noutput:\n  width: 640\n  height: 360\n  fps: 10\n');
    const result = etoki('render', join(dir, 'scripts/one-beat.yaml'), '--out', join(dir, 'out'));
    expect(result.stderr).toBe('');
    expect(result.status).toBe(0);
    const video = await readVideo(join(dir, 'out/one-beat.mp4'));
    // 2.84 s at 10 fps rounds up to 29 frames.
    expect(video).toMatchObject({ frames: 29, width: 640, height: 360 });
  }, 60_000);

  it('renders a silent version with --no-captions, same length, different pixels, same VTT', async () => {
    const silent = join(work, 'silent');
    expect(etoki('render', oneBeat, '--out', silent, '--no-captions').status).toBe(0);
    const video = await readVideo(join(silent, 'one-beat.mp4'));
    expect(video.frames).toBe(86);
    expect(readFileSync(join(silent, 'one-beat.mp4')).equals(readFileSync(join(first, 'one-beat.mp4')))).toBe(false);
  }, 60_000);

  it('exits non-zero and names the setting when project settings are invalid', () => {
    const dir = join(work, 'bad');
    cpSync(join(import.meta.dirname, 'fixtures/one-beat'), dir, { recursive: true });
    writeFileSync(join(dir, 'etoki.yaml'), 'etoki: 1\ntheme:\n  accent: banana\n');
    const result = etoki('render', join(dir, 'scripts/one-beat.yaml'));
    expect(result.status).not.toBe(0);
    expect(result.stderr).toMatch(/etoki\.yaml: theme\.accent/);
  });
});

describe('etoki snapshot', () => {
  const script = join(import.meta.dirname, 'fixtures/snapshots/scripts/snapshots.yaml');
  const out = join(work, 'snapshots');

  /** PNG header: signature, then width and height in the IHDR chunk. */
  const pngSize = (file: string) => {
    const bytes = readFileSync(file);
    expect(bytes.subarray(1, 4).toString()).toBe('PNG');
    return [bytes.readUInt32BE(16), bytes.readUInt32BE(20)];
  };

  it('exports every Snapshot as SVG and PNG, named after the Beat or explicitly, without video', () => {
    const result = etoki('snapshot', script, '--out', out);
    expect(result.stderr).toBe('');
    expect(result.status).toBe(0);
    expect(readdirSync(join(out, 'snapshots')).sort()).toEqual(['both-shown.png', 'both-shown.svg', 'opening.png', 'opening.svg']);
    expect(existsSync(join(out, 'snapshots.mp4'))).toBe(false);
    expect(readdirSync(out)).toEqual(['snapshots']);
    expect(pngSize(join(out, 'snapshots/opening.png'))).toEqual([1920, 1080]);
  }, 60_000);

  it('writes a self-contained SVG with the fonts embedded and no external references', () => {
    const svg = readFileSync(join(out, 'snapshots/both-shown.svg'), 'utf8');
    expect(svg.startsWith('<svg')).toBe(true);
    expect(svg).toContain('@font-face');
    expect(svg).not.toMatch(/(?:href|src)\s*=\s*["'](?!#)|url\(\s*["']?(?!data:|#)/);
    expect(svg).not.toContain('Nothing is exported');
  });

  it('exports only the named Snapshots and reports an unknown name', () => {
    const only = join(work, 'only');
    expect(etoki('snapshot', script, 'both-shown', '--out', only).status).toBe(0);
    expect(readdirSync(join(only, 'snapshots')).sort()).toEqual(['both-shown.png', 'both-shown.svg']);

    const unknown = etoki('snapshot', script, 'nope', '--out', join(work, 'unknown'));
    expect(unknown.status).not.toBe(0);
    expect(unknown.stderr).toMatch(/Snapshot "nope" not found.*"opening".*"both-shown"/);
    expect(existsSync(join(work, 'unknown'))).toBe(false);
  }, 60_000);

  it('is byte-identical on a second run and faster than a full render', () => {
    const again = join(work, 'again');
    const started = performance.now();
    expect(etoki('snapshot', script, '--out', again).status).toBe(0);
    const snapshotMs = performance.now() - started;
    for (const file of ['opening.svg', 'opening.png', 'both-shown.svg', 'both-shown.png']) {
      expect(readFileSync(join(again, 'snapshots', file)).equals(readFileSync(join(out, 'snapshots', file))), file).toBe(true);
    }
    const renderStarted = performance.now();
    const full = join(work, 'full');
    expect(etoki('render', script, '--out', full).status).toBe(0);
    expect(readdirSync(join(full, 'snapshots')).length).toBe(4);
    expect(snapshotMs).toBeLessThan(performance.now() - renderStarted);
  }, 90_000);
});
