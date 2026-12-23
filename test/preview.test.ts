/**
 * `etoki preview` end to end: a real server on 127.0.0.1 (free port), real files, real
 * page in Playwright's Chromium for what the author sees.
 */
import { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { chromium } from 'playwright';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { startPreview, type Preview } from '../src/preview/server.ts';
import { writeProject } from './support/project.ts';
import { drawnTabIcon } from './support/tab-icon.ts';

const repo = join(import.meta.dirname, '..');
const work = mkdtempSync(join(tmpdir(), 'etoki-preview-'));
const project = join(work, 'two-beats');
const script = join(project, 'scripts/two-beats.yaml');
let pageScript = '';
const previews: Preview[] = [];

beforeAll(() => {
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

  it("shows Etoki's icon in the tab without asking for it, also while the project has problems", async () => {
    const root = join(work, 'icon');
    const good = 'etoki: 1\ntitle: Icon\nstage:\n  - { id: note, component: callout, visible: true, params: { text: Hi } }\nchapters: [{ id: one, beats: [{ id: b, say: Look. }] }]\n';
    const file = writeProject(root, { script: good });
    const preview = await startPreview(file, { pageScript, port: 0 });
    previews.push(preview);
    const browser = await chromium.launch();
    try {
      const page = await browser.newPage();
      const icon = async () => {
        await page.goto(preview.url);
        return drawnTabIcon(page);
      };
      const shown = await icon();
      expect(preview.problems).toEqual([]);
      expect(shown.url).toMatch(/^data:image\/svg\+xml,/);
      expect(shown.inked).toBeGreaterThan(60);
      writeFileSync(file, good.replace('component: callout', 'component: nothing'));
      expect(await icon()).toEqual(shown);
      expect(preview.problems).not.toEqual([]);
    } finally {
      await browser.close();
    }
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

  it('draws again when the style file, or an icon of the project, is saved', async () => {
    const root = join(work, 'styled');
    const icon = (d: string) => `<svg viewBox="0 0 24 24" stroke-width="2"><path d="${d}"/></svg>`;
    const styled = writeProject(root, {
      script: 'etoki: 1\ntitle: Styled\nstage:\n  - { id: flow, component: graph, visible: true, params: { nodes: [{ id: a, label: A, icon: mine }] } }\nchapters: [{ id: one, beats: [{ id: b, say: Look. }] }]\n',
      settings: 'theme: { style: styles/brand.yaml }',
      files: { 'styles/brand.yaml': 'extends: plain\npaper: "#fff7ec"\n', 'icons/mine.svg': icon('M4 4h16') },
    });
    const preview = await startPreview(styled, { pageScript, port: 0 });
    previews.push(preview);
    expect(await get(preview.url)).toContain('#fff7ec');
    const version = () => get(`${preview.url}__etoki/version`);
    const before = await version();
    writeFileSync(join(root, 'styles/brand.yaml'), 'extends: plain\npaper: "#eef7ff"\n');
    const between = await version();
    expect(between).not.toBe(before);
    expect(await get(preview.url)).toContain('#eef7ff');
    writeFileSync(join(root, 'icons/mine.svg'), icon('M4 4h12'));
    expect(await version()).not.toBe(between);
    expect(await get(preview.url)).toContain('M4 4h12');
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
