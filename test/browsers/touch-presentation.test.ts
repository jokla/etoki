/**
 * Mobile and tablet touch checks for the Presentation (`npm run test:browsers`): tap-to-play, Beat
 * and audio-clock progression, responsive layout, settled-frame visual likeness against desktop
 * Chromium at the same Stage size, and zero page errors across phone/tablet Chromium and iPad
 * WebKit. Also plants a hidden-label fault on WebKit iPad and a stalled-Beat/clock fault on touch
 * Chromium to prove the gate fails when broken.
 */
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import type { Browser, Page } from 'playwright';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { hasVoiceModel, voiceModelDir } from '../../src/voice/model.ts';
import { softwareChromium, softwareWebkit } from '../support/browsers.ts';
import { SSIM_LIMIT } from '../support/ssim.ts';
import { BEATS, captureDesktopBaseline, compareSettledFrames, kept, renderFixture, type BeatId, type StageBox } from '../support/touch.ts';

// Never skipped: without speech there is no audio-clock progression to check.
if (!hasVoiceModel('af_heart')) {
  throw new Error(`This needs the Kokoro voice model, which is not in ${voiceModelDir()}. To download it (once, about 330 MB), run "npm run etoki -- render test/fixtures/voiced-one-beat/scripts/voiced-one-beat.yaml --out out/voiced".`);
}

const work = mkdtempSync(join(tmpdir(), 'etoki-touch-'));

interface TouchProfile {
  name: string;
  browser: 'chromium' | 'webkit';
  viewport: { width: number; height: number };
  deviceScaleFactor: number;
  compactPortrait: boolean;
  tapTarget: '#controls .play' | '#stage';
}

const PROFILES: readonly TouchProfile[] = [
  { name: 'chromium phone portrait', browser: 'chromium', viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, compactPortrait: true, tapTarget: '#controls .play' },
  { name: 'chromium tablet portrait', browser: 'chromium', viewport: { width: 768, height: 1024 }, deviceScaleFactor: 2, compactPortrait: true, tapTarget: '#stage' },
  { name: 'webkit iPad portrait', browser: 'webkit', viewport: { width: 834, height: 1194 }, deviceScaleFactor: 2, compactPortrait: false, tapTarget: '#stage' },
  { name: 'webkit iPad landscape', browser: 'webkit', viewport: { width: 1194, height: 834 }, deviceScaleFactor: 2, compactPortrait: false, tapTarget: '#stage' },
];

interface TouchTrack {
  beatsSeen: string[];
  maxBar: Record<string, number>;
  audioTimes: Record<string, number[]>;
}

interface TouchCheckResult {
  ok: boolean;
  problems: string[];
  stageBox: StageBox | undefined;
  captures: Map<BeatId, Buffer>;
}

interface TouchCheckOptions {
  timeoutMs?: number;
  beforeLoad?: (page: Page) => Promise<void>;
  afterSettled?: (page: Page) => Promise<void>;
}

const browsers = new Map<'chromium' | 'webkit', Promise<Browser>>();
function browserFor(name: 'chromium' | 'webkit'): Promise<Browser> {
  const existing = browsers.get(name) ?? (name === 'chromium' ? softwareChromium(['--mute-audio']) : softwareWebkit());
  browsers.set(name, existing);
  return existing;
}

/** Opens the Presentation on a touch profile, taps to play, verifies progression/layout, and captures settled Stage frames. */
async function runTouchCheck(file: string, profile: TouchProfile, options: TouchCheckOptions = {}): Promise<TouchCheckResult> {
  const timeoutMs = options.timeoutMs ?? 30_000;
  const target = await browserFor(profile.browser);
  const context = await target.newContext({ viewport: profile.viewport, deviceScaleFactor: profile.deviceScaleFactor, hasTouch: true, isMobile: true });
  const page = await context.newPage();
  const problems: string[] = [];
  const pageErrors: string[] = [];
  const captures = new Map<BeatId, Buffer>();
  let stageBox: StageBox | undefined;

  page.on('pageerror', (error) => pageErrors.push(error.message));

  try {
    await page.addInitScript(() => {
      const track: TouchTrack = { beatsSeen: [], maxBar: {}, audioTimes: {} };
      Object.assign(window, { __touchTrack: track });
      const sample = () => {
        requestAnimationFrame(sample);
        const beat = document.body?.dataset.etokiBeat;
        const phase = document.body?.dataset.etokiPhase;
        const step = document.body?.dataset.etokiStep;
        if (beat && (phase === 'playing' || phase === 'settled') && !track.beatsSeen.includes(beat)) track.beatsSeen.push(beat);
        if (beat && step === 'wait') {
          const width = parseFloat(document.querySelector<HTMLElement>('#outline .current .bar span')?.style.width ?? '0');
          if (width > (track.maxBar[beat] ?? 0)) track.maxBar[beat] = width;
        }
        for (const audio of document.querySelectorAll<HTMLAudioElement>('audio[data-etoki-beat]')) {
          const id = audio.dataset.etokiBeat;
          if (!id || !(audio.currentTime > 0)) continue;
          const times = (track.audioTimes[id] ??= []);
          const last = times[times.length - 1];
          if (last === undefined || audio.currentTime > last) times.push(audio.currentTime);
        }
      };
      requestAnimationFrame(sample);
    });

    await options.beforeLoad?.(page);
    await page.goto(pathToFileURL(file).href);
    await page.waitForFunction(
      () =>
        document.body.dataset.etokiBeat === 'first' &&
        document.body.dataset.etokiPhase === 'ready' &&
        [...document.querySelectorAll<HTMLElement>('[data-etoki-picture]')].every((p) => p.dataset.etokiReady !== 'false'),
      undefined,
      { timeout: 30_000 },
    );

    const pictureStates = await page.evaluate(() => [...document.querySelectorAll<HTMLElement>('[data-etoki-picture]')].map((p) => p.dataset.etokiReady ?? ''));
    if (pictureStates.includes('still')) problems.push('a still stood in for the 3D picture (WebGL unavailable)');

    const layout = await page.evaluate(() => {
      const box = (selector: string) => {
        const el = document.querySelector<HTMLElement>(selector);
        if (!el) return null;
        const rect = el.getBoundingClientRect();
        return { x: rect.x, y: rect.y, width: rect.width, height: rect.height, top: rect.top, right: rect.right, bottom: rect.bottom, left: rect.left, display: getComputedStyle(el).display };
      };
      return {
        autoplay: document.body.dataset.etokiAutoplay,
        voice: document.body.dataset.etokiVoice,
        scrollWidth: document.documentElement.scrollWidth,
        stage: box('#stage'),
        controls: box('#controls'),
        playButton: box('#controls .play'),
        outline: box('#outline'),
      };
    });

    if (layout.autoplay !== 'true') problems.push(`expected data-etoki-autoplay="true" on touch profile, got "${layout.autoplay}"`);
    if (layout.voice !== 'true') problems.push(`expected data-etoki-voice="true", got "${layout.voice}"`);
    if (layout.scrollWidth > profile.viewport.width) problems.push(`horizontal overflow: scrollWidth=${layout.scrollWidth} > viewport=${profile.viewport.width}`);

    if (!layout.stage) {
      problems.push('#stage is missing');
    } else {
      stageBox = { x: layout.stage.x, y: layout.stage.y, width: layout.stage.width, height: layout.stage.height };
      if (layout.stage.width <= 100 || layout.stage.height <= 50) problems.push(`#stage too small: ${layout.stage.width}×${layout.stage.height}`);
      if (
        layout.stage.x < -1 ||
        layout.stage.y < -1 ||
        layout.stage.x + layout.stage.width > profile.viewport.width + 1 ||
        layout.stage.y + layout.stage.height > profile.viewport.height + 1
      ) {
        problems.push(`#stage overflows viewport: ${JSON.stringify(stageBox)} vs ${profile.viewport.width}×${profile.viewport.height}`);
      }
      if (profile.compactPortrait) {
        if (!layout.controls || layout.controls.display === 'none') problems.push('expected #controls visible in compact portrait layout');
        if (!layout.playButton || layout.playButton.height < 44) problems.push(`expected #controls .play height >= 44px, got ${layout.playButton?.height ?? 0}`);
        if (!layout.outline || layout.outline.top < layout.stage.bottom - 2) problems.push(`expected #outline below #stage in compact portrait layout`);
        const ratio = layout.stage.width / layout.stage.height;
        if (Math.abs(ratio - 16 / 9) > 0.05) problems.push(`expected #stage aspect ratio ~16:9, got ${ratio.toFixed(3)}`);
      } else {
        if (layout.controls && layout.controls.display !== 'none') problems.push('expected #controls hidden in side-by-side iPad layout');
        if (!layout.outline || layout.outline.right > layout.stage.left + 2) problems.push('expected #outline to the left of #stage in side-by-side iPad layout');
      }
    }

    await page.locator(profile.tapTarget).tap();
    const started = await page
      .waitForFunction(() => document.body.dataset.etokiPhase === 'playing', undefined, { timeout: Math.min(timeoutMs, 5_000) })
      .then(
        () => true,
        () => false,
      );
    if (!started) {
      problems.push(`tap-to-play on ${profile.tapTarget} did not start playback`);
      return { ok: false, problems: [...problems, ...pageErrors.map((e) => `pageerror: ${e}`)], stageBox, captures };
    }

    const reachedEnd = await page
      .waitForFunction(() => document.body.dataset.etokiBeat === 'second' && document.body.dataset.etokiStep === 'end', undefined, { timeout: timeoutMs })
      .then(
        () => true,
        () => false,
      );
    if (!reachedEnd) problems.push('Beat progression stalled before end of Script');

    const track = await page.evaluate(() => (window as unknown as { __touchTrack: TouchTrack }).__touchTrack);
    for (const beat of BEATS) {
      if (!track.beatsSeen.includes(beat)) problems.push(`Beat "${beat}" was never observed during playback`);
      if ((track.maxBar[beat] ?? 0) <= 25) problems.push(`Beat "${beat}" progress bar stalled at ${(track.maxBar[beat] ?? 0).toFixed(1)}%`);
      const times = track.audioTimes[beat] ?? [];
      const advance = times.length >= 2 ? times[times.length - 1]! - times[0]! : 0;
      if (advance <= 0.15) problems.push(`audio clock stalled on Beat "${beat}" (advanced ${advance.toFixed(3)}s)`);
    }

    if (reachedEnd && stageBox) {
      const waitPicturesReady = () =>
        page.waitForFunction(() => [...document.querySelectorAll<HTMLElement>('[data-etoki-picture]')].every((p) => !['false', 'moving'].includes(p.dataset.etokiReady ?? '')), undefined, {
          timeout: 30_000,
        });

      await waitPicturesReady();
      await options.afterSettled?.(page);
      captures.set('second', await page.locator('#stage').screenshot());

      await page.keyboard.press('a');
      await page.keyboard.press('ArrowLeft');
      await page.waitForFunction(() => document.body.dataset.etokiBeat === 'first' && document.body.dataset.etokiPhase === 'settled', undefined, { timeout: 10_000 });
      await waitPicturesReady();
      await options.afterSettled?.(page);
      captures.set('first', await page.locator('#stage').screenshot());
    }
  } finally {
    await context.close();
  }

  for (const error of pageErrors) problems.push(`pageerror: ${error}`);
  return { ok: problems.length === 0, problems, stageBox, captures };
}

let file: string;
beforeAll(async () => {
  file = renderFixture(join(work, 'device'));
}, 120_000);

afterAll(async () => {
  for (const started of browsers.values()) await started.then((b) => b.close(), () => undefined);
  rmSync(work, { recursive: true, force: true });
});

describe.each(PROFILES)('$name', (profile) => {
  it('plays via tap, advances Beats and audio clock, matches desktop Chromium settled frames, and logs zero page errors', async () => {
    const result = await runTouchCheck(file, profile);
    expect(result.problems, `${profile.name} failed touch playback/layout checks`).toEqual([]);
    expect(result.stageBox).toBeDefined();
    expect([...result.captures.keys()].sort()).toEqual([...BEATS]);

    const baseline = await captureDesktopBaseline(await browserFor('chromium'), file, result.stageBox!, profile.deviceScaleFactor);
    const slug = profile.name.replace(/\s+/g, '-');
    const visual = await compareSettledFrames(await browserFor('chromium'), baseline, result.captures, slug, true);
    expect(visual.unlike, `${profile.name} settled frames differed from desktop Chromium (limit ${SSIM_LIMIT}); captures in ${kept}`).toEqual([]);
  }, 120_000);
});

describe('planted faults', () => {
  it('fails the tile-SSIM check when an SVG label is hidden on WebKit iPad portrait', async () => {
    const ipad = PROFILES.find((p) => p.name === 'webkit iPad portrait')!;
    const hiddenCounts: number[] = [];
    const result = await runTouchCheck(file, ipad, {
      afterSettled: async (page) => {
        const hidden = await page.evaluate(() => {
          const labels = [...document.querySelectorAll<SVGElement>('#stage text')].filter((el) => el.textContent?.trim() === 'Camera');
          for (const label of labels) label.setAttribute('visibility', 'hidden');
          return labels.length;
        });
        hiddenCounts.push(hidden);
      },
    });
    expect(result.problems, 'planted visual fault run should still complete playback cleanly').toEqual([]);
    expect(hiddenCounts.every((n) => n > 0), 'expected to find and hide the "Camera" label on every settled frame').toBe(true);

    const baseline = await captureDesktopBaseline(await browserFor('chromium'), file, result.stageBox!, ipad.deviceScaleFactor);
    const visual = await compareSettledFrames(await browserFor('chromium'), baseline, result.captures, 'planted-webkit-label', false);
    expect(visual.ok, 'expected tile-SSIM check to reject the hidden label').toBe(false);
    expect(visual.unlike.length).toBeGreaterThan(0);
  }, 120_000);

  it('fails the playback/clock check when Beat progression and audio clock stall on touch Chromium', async () => {
    const phone = PROFILES.find((p) => p.name === 'chromium phone portrait')!;
    const result = await runTouchCheck(file, phone, {
      timeoutMs: 3_000,
      beforeLoad: async (page) => {
        await page.addInitScript(() => {
          // Freeze audio playback so currentTime never advances.
          HTMLMediaElement.prototype.play = function () {
            return Promise.resolve();
          };
          // Stop advancing animation frames once the Presentation enters the playing phase.
          const realRaf = window.requestAnimationFrame.bind(window);
          window.requestAnimationFrame = (callback) => {
            if (document.body?.dataset.etokiPhase === 'playing') return 0;
            return realRaf(callback);
          };
        });
      },
    });
    expect(result.ok, 'expected playback/clock check to fail on stalled Beat and frozen audio clock').toBe(false);
    expect(result.problems.some((p) => /stalled|audio clock/i.test(p))).toBe(true);
  }, 60_000);
});
