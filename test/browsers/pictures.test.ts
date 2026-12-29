/**
 * How the Presentation looks in Firefox and in WebKit, which Safari is built on (`npm run test:browsers`): each Beat of three
 * examples, settled, against the same Beat in Chromium. Not against Etoki's own Snapshots, for the headless Chromium that
 * renders those places letters a little differently from every full browser.
 */
import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import type { Browser } from 'playwright';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { softwareChromium, softwareFirefox, softwareWebkit } from '../support/browsers.ts';
import { SSIM_LIMIT, worstSquares } from '../support/ssim.ts';

const repo = join(import.meta.dirname, '../..');
const work = mkdtempSync(join(tmpdir(), 'etoki-pictures-'));
/** What differs is put here, to look at. */
const kept = join(repo, 'out/browsers');
const SIZE = { width: 1920, height: 1080 };

const BROWSERS = {
  chromium: () => softwareChromium(),
  firefox: () => softwareFirefox(),
  webkit: () => softwareWebkit(),
};
type Name = keyof typeof BROWSERS;

const started = new Map<Name, Promise<Browser>>();
/** Started when first needed, so that one that cannot start fails its own tests only. */
function browser(name: Name): Promise<Browser> {
  const start = started.get(name) ?? BROWSERS[name]();
  started.set(name, start);
  return start;
}
afterAll(async () => {
  for (const start of started.values()) await start.then((browser) => browser.close(), () => undefined);
  rmSync(work, { recursive: true, force: true });
});

/** Steps through a Presentation in silence, and takes a picture of the stage at the end of each Beat. */
async function settled(name: Name, file: string): Promise<Map<string, Buffer>> {
  const page = await (await browser(name)).newPage({ viewport: SIZE });
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await page.goto(pathToFileURL(file).href);
  await page.addStyleTag({ content: 'body{display:block!important}#outline,#controls,#notes,#status{display:none!important}#stage{width:1920px!important;height:1080px!important}' });
  await page.keyboard.press('v');
  const beats = await page.evaluate(() => [...document.querySelectorAll<HTMLElement>('#outline .beat')].map((row) => row.dataset.etokiBeat!));
  const pictures = new Map<string, Buffer>();
  for (const beat of beats) {
    await page.waitForFunction((beat) => {
      const { etokiBeat, etokiPhase } = document.body.dataset;
      if (etokiBeat === beat && etokiPhase === 'settled') return true;
      document.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight' }));
      return false;
    }, beat, { polling: 50 });
    await page.waitForFunction(() => [...document.querySelectorAll<HTMLElement>('[data-etoki-picture]')].every((picture) => !['false', 'moving'].includes(picture.dataset.etokiReady!)), undefined, { timeout: 60_000 });
    pictures.set(beat, await page.screenshot());
  }
  await page.close();
  expect(errors).toEqual([]);
  return pictures;
}

describe.each(['frame-scheduling', 'smart-camera', 'how-a-camera-sees'])('%s', (example) => {
  let file: string;
  let reference: Map<string, Buffer>;
  beforeAll(async () => {
    const { status, stderr } = spawnSync(process.execPath, ['--no-experimental-strip-types', join(repo, 'dist/etoki.mjs'), 'render', join(repo, `examples/${example}/scripts/${example}.yaml`), '--out', join(work, example), '--only', 'presentation'], { encoding: 'utf8' });
    expect(status, stderr).toBe(0);
    file = join(work, example, `${example}.html`);
    reference = await settled('chromium', file);
  }, 300_000);

  it.concurrent.each(['firefox', 'webkit'] as const)('looks in %s as it does in Chromium', async (name) => {
    const pictures = await settled(name, file);
    expect([...pictures.keys()]).toEqual([...reference.keys()]);
    const likeness = await worstSquares(await browser('chromium'), [...reference].map(([beat, picture]) => [picture, pictures.get(beat)!]));
    const report = Object.fromEntries([...reference.keys()].map((beat, i) => [beat, likeness[i]!]));
    for (const [beat, { least }] of Object.entries(report)) {
      if (least >= SSIM_LIMIT) continue;
      mkdirSync(kept, { recursive: true });
      writeFileSync(join(kept, `${example}-${beat}-${name}.png`), pictures.get(beat)!);
      writeFileSync(join(kept, `${example}-${beat}-chromium.png`), reference.get(beat)!);
    }
    const unlike = Object.entries(report).filter(([, { least }]) => least < SSIM_LIMIT).map(([beat, { least, x, y }]) => `${beat}: ${least.toFixed(2)} at ${x}, ${y}`);
    expect(unlike, `Beats that look different, with how alike their worst square is (at least ${SSIM_LIMIT}) and where; pictures of them are in ${kept}`).toEqual([]);
  }, 300_000);
});
