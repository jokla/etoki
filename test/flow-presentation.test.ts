/** A flow in the Presentation: headless Chromium opens the exported file and plays it. */
import { spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { chromium } from 'playwright';
import { afterAll, expect, it } from 'vitest';
import { flowProject } from './support/flow.ts';

const work = mkdtempSync(join(tmpdir(), 'etoki-flow-presentation-'));
afterAll(() => rmSync(work, { recursive: true, force: true }));

/** Milliseconds a frame may take: one at 60 a second. GitHub's machines take 3.5 times as long as a computer that people work at (26 ms against 7.5), so there it is four frames. */
const LIMIT = (process.env.CI ? 4 : 1) * (1000 / 60);

it('draws two hundred items, each with a copy, in the time of one frame at 60 a second', async () => {
  const script = flowProject(join(work, 'project'), {
    model: `
clock: { unit: hour, length: 40, speed: 4, travel: 2 }
sources: [{ id: changes, count: 200, sends: copies }]
stations: [{ id: review, takes: 0.8, workers: 4 }, { id: test, takes: 1.6, workers: 4 }]
ends: [{ id: merged }]
connections: [{ from: changes, to: review }, { from: changes, to: test }, { from: review, to: merged }, { from: test, to: merged }]`,
  });
  const result = spawnSync(process.execPath, ['--no-experimental-strip-types', join(import.meta.dirname, '../dist/etoki.mjs'), 'render', script, '--out', work, '--only', 'presentation'], { encoding: 'utf8' });
  expect(result.status, result.stderr).toBe(0);
  const browser = await chromium.launch();
  try {
    const page = await browser.newPage({ viewport: { width: 1920, height: 1080 } });
    page.on('pageerror', (error) => expect.fail(error.message));
    // How long the page works on each frame, whatever else this machine does.
    await page.addInitScript(() => {
      const own = window.requestAnimationFrame.bind(window);
      const spent: number[] = ((window as unknown as { spent: number[] }).spent = []);
      window.requestAnimationFrame = (draw) =>
        own((time) => {
          const start = performance.now();
          draw(time);
          if (document.body.dataset.etokiPhase === 'playing') spent.push(performance.now() - start);
        });
    });
    await page.goto(pathToFileURL(join(work, 'test.html')).href);
    await page.keyboard.press('Space');
    // Looked at every 100 ms: by default Playwright looks in every frame, and half of the times would be its own, of nearly nothing.
    await page.waitForFunction(() => (window as unknown as { spent: number[] }).spent.length > 75, undefined, { timeout: 30_000, polling: 100 });
    const spent = await page.evaluate(() => (window as unknown as { spent: number[] }).spent);
    const waiting = await page.evaluate(() => document.querySelector('[data-etoki-id="line.review-queue"] [data-etoki-role="figure"]')!.textContent);
    // It has moved, and most items are still there.
    expect(Number(waiting)).toBeGreaterThan(100);
    expect(spent.sort((a, b) => a - b)[Math.floor(spent.length / 2)]).toBeLessThan(LIMIT);
  } finally {
    await browser.close();
  }
}, 90_000);
