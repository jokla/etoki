/**
 * Seam B: the bundled CLI, end to end, in Playwright's pinned headless Chromium.
 * Slow compared with Seam A (a browser launch per render), so kept to a few tests.
 */
import { execFileSync, spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { ALL_FORMATS, BufferSource, Input } from 'mediabunny';
import { pathToFileURL } from 'node:url';
import { chromium } from 'playwright';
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
});

describe('etoki render: Presentation', () => {
  const twoBeats = join(import.meta.dirname, 'fixtures/two-beats/scripts/two-beats.yaml');
  const out = join(work, 'two-beats');
  const file = join(out, 'two-beats.html');

  beforeAll(() => {
    expect(etoki('render', twoBeats, '--out', out).status).toBe(0);
  }, 60_000);

  it('is one self-contained file with no external references', () => {
    // Markup and styles only: the bundled code's own strings are not references the browser follows.
    const html = readFileSync(file, 'utf8').replace(/(<script[^>]*>)[\s\S]*?<\/script>/g, '$1</script>');
    expect(html).not.toMatch(/\b(src|href)\s*=/i);
    expect(html).not.toMatch(/@import|url\((?!\s*["']?data:)/i);
    expect(html).toContain('data:font/woff2;base64,');
  });

  it('loads without console errors and steps to the next Beat settled frame with the arrow key', async () => {
    const browser = await chromium.launch();
    try {
      const page = await browser.newPage();
      const problems: string[] = [];
      page.on('pageerror', (e) => problems.push(e.message));
      page.on('console', (m) => m.type() === 'error' && problems.push(m.text()));
      await page.goto(pathToFileURL(file).href);
      const at = (beat: string, phase: string) =>
        page.waitForFunction(([b, p]) => document.body.dataset.etokiBeat === b && document.body.dataset.etokiPhase === p, [beat, phase] as const);
      const visibility = (id: string) => page.locator(`[data-etoki-id="${id}"]`).first().getAttribute('data-etoki-visibility');

      await at('first', 'ready');
      expect(await visibility('first-note')).toBe('hidden');
      await page.keyboard.press('ArrowRight'); // play the first Beat
      await page.keyboard.press('ArrowRight'); // skip to its settled frame
      await at('first', 'settled');
      expect(await visibility('first-note')).toBe('visible');
      await page.keyboard.press('ArrowRight'); // the second Beat starts playing
      await page.keyboard.press('ArrowRight');
      await at('second', 'settled');
      expect(await visibility('second-note')).toBe('visible');
      await page.keyboard.press('ArrowLeft');
      await at('first', 'settled');
      expect(problems).toEqual([]);
    } finally {
      await browser.close();
    }
  }, 60_000);
});
