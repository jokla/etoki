/**
 * Smoothness, in a real Firefox with the real voice (`npm run test:browsers`): while a Beat is spoken, what moves goes
 * evenly from frame to frame. Firefox tells where speech is only every 40 ms, and a Beat that follows that stops and jumps,
 * at 60 frames a second all the same. So this does not count frames, which would also depend on the machine: it looks at
 * how far each one moved for the time that passed.
 */
import { spawnSync } from 'node:child_process';
import { appendFileSync, cpSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { firefox, type Browser } from 'playwright';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { hasVoiceModel, voiceModelDir } from '../../src/voice/model.ts';
import { assemblyProject } from '../support/assembly.ts';

// Never skipped: without speech there is nothing to check.
if (!hasVoiceModel('af_heart')) {
  throw new Error(`This needs the Kokoro voice model, which is not in ${voiceModelDir()}. To download it (once, about 330 MB), run "npm run etoki -- render test/fixtures/voiced-one-beat/scripts/voiced-one-beat.yaml --out out/voiced".`);
}

const cli = join(import.meta.dirname, '../../dist/etoki.mjs');
const work = mkdtempSync(join(tmpdir(), 'etoki-smooth-'));
let browser: Browser;
beforeAll(async () => {
  // The speech plays, but nobody hears it. 3D is drawn in software, as on a machine without a graphics card, so that it is the same on all.
  browser = await firefox.launch({ firefoxUserPrefs: { 'media.volume_scale': '0.0', 'webgl.forbid-hardware': true } }).catch((error: unknown) => {
    if (/Executable doesn't exist/i.test(String(error))) throw new Error('This needs the Firefox of this Playwright version. To download it (once), run "npx playwright install firefox".');
    throw error;
  });
});
afterAll(async () => {
  await browser?.close();
  rmSync(work, { recursive: true, force: true });
});

/** Renders the Presentation of a spoken project, and returns its path. */
function spoken(name: string, script: string): string {
  const out = join(work, name, 'out');
  const { status, stderr } = spawnSync(process.execPath, ['--no-experimental-strip-types', cli, 'render', script, '--out', out, '--only', 'presentation'], { encoding: 'utf8' });
  expect(status, stderr).toBe(0);
  return join(out, `${name}.html`);
}

/** A graph that the camera of the stage moves over slowly. */
function flat(): string {
  const root = join(work, 'flat');
  cpSync(join(import.meta.dirname, '../fixtures/voiced-one-beat'), root, { recursive: true });
  const script = join(root, 'scripts/flat.yaml');
  writeFileSync(
    script,
    `etoki: 1
title: Flat
stage:
  - { id: flow, component: graph, params: { nodes: [{ id: camera, label: Camera }, { id: router, label: Router }], connections: [{ from: camera, to: router }] } }
chapters:
  - id: only
    beats:
      - { id: near, say: "{router focus 4s} Frames arrive sixty times a second, and each of them goes on by as much as the last." }
      - { id: far, say: "{all focus 4s} Seen from further away, that is just as true, for as long as somebody speaks." }
`,
  );
  return spoken('flat', script);
}

/** An Assembly that its own camera goes round slowly. */
function assembly(): string {
  const root = join(work, 'device');
  const script = assemblyProject(root, {
    beats: ['{ id: round, say: "{device orbit quarter 4s} Frames arrive sixty times a second, and each of them goes on by as much as the last." }', '{ id: back, say: "{device orbit left quarter 4s} Seen from the other side, that is just as true, for as long as somebody speaks." }'],
  });
  appendFileSync(join(root, 'etoki.yaml'), '\nvoice: {}\n');
  return spoken('device', script);
}

/** What one frame shows, as the next one finds it. */
interface Seen {
  /** When the frame was, in ms. */
  at: number;
  beat: string;
  /** How far the Beat is, in percent of its length. */
  bar: number;
  /** What part of the stage the camera shows. */
  view: string;
  /** Where the speech is, in seconds, or -1 while nobody speaks. */
  speech: number;
}

/** Plays the whole Presentation with Autoplay, and notes every frame in which a Beat plays. */
async function play(file: string): Promise<Seen[]> {
  const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  // Asks for its frames before the page does, so that it sees what the page drew in the frame before.
  await page.addInitScript(() => {
    const seen: Seen[] = [];
    let last = 0;
    Object.assign(window, { seen });
    requestAnimationFrame(function look(now) {
      requestAnimationFrame(look);
      const { etokiBeat: beat, etokiStep: step } = document.body?.dataset ?? {};
      if (step === 'wait') {
        const speaking = [...document.querySelectorAll('audio')].find((audio) => !audio.paused);
        seen.push({
          at: last,
          beat: beat!,
          bar: parseFloat(document.querySelector<HTMLElement>('#outline .current .bar span')!.style.width),
          view: document.querySelector('svg[data-etoki-role="stage"]')?.getAttribute('viewBox') ?? '',
          speech: speaking?.currentTime ?? -1,
        });
      }
      last = now;
    });
  });
  await page.goto(pathToFileURL(file).href);
  const pictures = () => [...document.querySelectorAll<HTMLElement>('[data-etoki-picture]')].map((picture) => picture.dataset.etokiReady);
  await page.waitForFunction(() => document.body.dataset.etokiBeat !== undefined && ![...document.querySelectorAll<HTMLElement>('[data-etoki-picture]')].some((p) => p.dataset.etokiReady === 'false'));
  expect(new Set(await page.evaluate(pictures)), 'a still in place of the picture: this Firefox has no WebGL').not.toContain('still');
  await page.keyboard.press('a');
  await page.waitForFunction(() => document.body.dataset.etokiStep === 'end', undefined, { timeout: 60_000 });
  const seen = await page.evaluate(() => (window as unknown as { seen: Seen[] }).seen);
  await page.close();
  expect(errors).toEqual([]);
  return seen;
}

const FRAME = 1000 / 60;

/** Pairs of frames that follow each other within a Beat. */
const pairs = (seen: readonly Seen[]) => seen.slice(1).flatMap((b, i) => (seen[i]!.beat === b.beat ? [[seen[i]!, b] as const] : []));

/** The share of frames that moved half a frame too far or too little for the time that passed, against the mean of their Beat. */
function uneven(seen: readonly Seen[], where: (frame: Seen) => number): number {
  const steps = [...new Set(seen.map(({ beat }) => beat))].flatMap((beat) => {
    const of = pairs(seen.filter((frame) => frame.beat === beat)).map(([a, b]) => ({ time: b.at - a.at, way: where(b) - where(a) }));
    const sum = (list: number[]) => list.reduce((total, x) => total + x, 0);
    const pace = sum(of.map(({ way }) => way)) / sum(of.map(({ time }) => time));
    return of.map(({ time, way }) => Math.abs(way / pace - time) > FRAME / 2);
  });
  return steps.filter(Boolean).length / steps.length;
}

describe.each([
  ['', flat, true],
  // An Assembly moves in its picture; the camera of the stage stands still.
  [' with an Assembly', assembly, false],
])('a spoken Presentation%s in Firefox', (_, make, moves) => {
  let seen: Seen[];
  beforeAll(async () => {
    seen = await play(make());
  }, 240_000);

  it('moves evenly from frame to frame while it speaks', () => {
    const speaking = seen.filter((frame) => frame.speech > 0);
    expect(speaking.length, 'frames in which somebody speaks').toBeGreaterThan(100);
    // What makes it hard is there: judged the same way, the time that this browser tells for the speech is anything but even.
    expect(uneven(speaking, (frame) => frame.speech), 'uneven steps in the time of the speech').toBeGreaterThan(0.25);
    expect(uneven(seen, (frame) => frame.bar), 'uneven steps of the Beat').toBeLessThan(0.05);
  });

  if (moves) it('shows the stage anew in every frame while the camera moves', () => {
    for (const beat of new Set(seen.map((frame) => frame.beat))) {
      const changes = pairs(seen.filter((frame) => frame.beat === beat)).map(([a, b]) => a.view !== b.view);
      const moving = changes.slice(changes.indexOf(true), changes.lastIndexOf(true) + 1);
      expect(moving.length, beat).toBeGreaterThan(50);
      expect(moving.filter((changed) => !changed).length / moving.length, `frames of ${beat} in which the stage stood still`).toBeLessThan(0.05);
    }
  });
});
