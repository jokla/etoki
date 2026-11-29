/**
 * Seam B for `etoki preview`: a real server on 127.0.0.1 (free port), real files, real
 * page in Playwright's Chromium for what the author sees.
 */
import { execFileSync } from 'node:child_process';
import { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { chromium } from 'playwright';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { startPreview, type Preview } from '../src/preview/server.ts';

const repo = join(import.meta.dirname, '..');
const work = mkdtempSync(join(tmpdir(), 'etoki-preview-'));
const project = join(work, 'two-beats');
const script = join(project, 'scripts/two-beats.yaml');
let pageScript = '';
const previews: Preview[] = [];

beforeAll(() => {
  execFileSync(process.execPath, [join(repo, 'scripts/build.mjs')], { cwd: repo });
  pageScript = readFileSync(join(repo, 'dist/presentation.js'), 'utf8');
  cpSync(join(import.meta.dirname, 'fixtures/two-beats'), project, { recursive: true });
}, 60_000);

afterAll(async () => {
  await Promise.all(previews.map((p) => p.close()));
  rmSync(work, { recursive: true, force: true });
});

async function open(): Promise<Preview> {
  const preview = await startPreview(script, { pageScript, port: 0 });
  previews.push(preview);
  return preview;
}

const get = async (url: string) => (await fetch(url)).text();

describe('etoki preview', () => {
  it('serves the Presentation on 127.0.0.1 and reflects a saved change to the Script', async () => {
    const preview = await open();
    expect(preview.url).toMatch(/^http:\/\/127\.0\.0\.1:\d+\//);
    expect(await get(preview.url)).toContain('First point.');

    writeFileSync(script, readFileSync(script, 'utf8').replace('First point.', 'Changed point.'));
    const html = await get(preview.url);
    expect(html).toContain('Changed point.');
    expect(html).not.toContain('First point.');
  });

  it('tells an open page to reload when a project file is saved', async () => {
    const preview = await open();
    const before = await get(`${preview.url}__etoki/version`);
    expect(await get(`${preview.url}__etoki/version`)).toBe(before);
    writeFileSync(script, `${readFileSync(script, 'utf8')}\n# touched\n`);
    expect(await get(`${preview.url}__etoki/version`)).not.toBe(before);
  });

  it("tells an open page to reload when a Plugin's source outside the project is saved", async () => {
    // The fixture Plugin is a sibling of the project folder, so only its Plugin entry leads there.
    cpSync(join(import.meta.dirname, 'fixtures/with-plugin'), join(work, 'with-plugin'), { recursive: true });
    cpSync(join(import.meta.dirname, 'fixtures/plugins/gauges'), join(work, 'plugins/gauges'), { recursive: true });
    const preview = await startPreview(join(work, 'with-plugin/scripts/gauge.yaml'), { pageScript, port: 0 });
    previews.push(preview);
    expect(await get(preview.url)).not.toContain('data-etoki-problems');
    const before = await get(`${preview.url}__etoki/version`);
    const source = join(work, 'plugins/gauges/src/meter.ts');
    writeFileSync(source, `${readFileSync(source, 'utf8')}\n// touched\n`);
    expect(await get(`${preview.url}__etoki/version`)).not.toBe(before);
  });

  it('shows the check messages in the page, and recovers when the Script is fixed', async () => {
    const preview = await open();
    const good = readFileSync(script, 'utf8');
    writeFileSync(script, good.replace('component: callout', 'component: nonsense'));
    const html = await get(preview.url);
    expect(html).toMatch(/nonsense/);
    expect(html).toContain('data-etoki-problems');
    expect(preview.problems.join('\n')).toMatch(/nonsense/);

    writeFileSync(script, good);
    expect(await get(preview.url)).not.toContain('data-etoki-problems');
    expect(preview.problems).toEqual([]);
  });

  it('shows the current Beat id and Cue in the page', async () => {
    const preview = await open();
    const browser = await chromium.launch();
    try {
      const page = await browser.newPage();
      await page.goto(preview.url);
      expect(await page.locator('#status').textContent()).toContain('first');
      expect(await page.evaluate(() => document.body.dataset.etokiBeat)).toBe('first');
      await page.keyboard.press('ArrowRight');
      await page.keyboard.press('ArrowRight');
      expect(await page.evaluate(() => document.body.dataset.etokiCue)).toBe('first-note appear');
      expect(await page.locator('#status').textContent()).toContain('Cue: first-note appear');
    } finally {
      await browser.close();
    }
  }, 30_000);
});
