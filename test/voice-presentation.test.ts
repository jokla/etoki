/**
 * Seam B for the Presentation's voice: the bundled CLI renders a narrated project's
 * Presentation with the real engine, and headless Chromium steps through it. Playback is
 * checked through the page's audio elements (playing or paused, and where), not by sound.
 * Needs the Kokoro model in the per-user cache; without it these tests are skipped.
 */
import { spawnSync } from 'node:child_process';
import { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { chromium, type Page } from 'playwright';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { Timeline } from '../src/timing/compile.ts';
import { modelReady } from './support/voice.ts';

const repo = join(import.meta.dirname, '..');
const cli = join(repo, 'dist/etoki.mjs');

function etoki(...args: string[]) {
  const result = spawnSync(process.execPath, ['--no-experimental-strip-types', cli, ...args], { encoding: 'utf8' });
  return { status: result.status, stdout: result.stdout, stderr: result.stderr };
}

/** The audio element of a Beat's voice: whether it is playing and where it is, in seconds. */
const audioOf = (page: Page, beat: string) =>
  page.evaluate((b) => {
    const audio = document.querySelector<HTMLAudioElement>(`audio[data-etoki-beat="${b}"]`);
    return audio === null ? undefined : { paused: audio.paused, time: audio.currentTime, ended: audio.ended };
  }, beat);

describe.skipIf(!modelReady)('the Presentation of a voiced project', () => {
  const work = mkdtempSync(join(tmpdir(), 'etoki-voice-presentation-'));
  const project = join(work, 'project');
  const script = join(project, 'scripts/voiced-presentation.yaml');
  const out = join(work, 'out');
  const file = join(out, 'voiced-presentation.html');
  let render: ReturnType<typeof etoki>;
  let timeline: Timeline;
  const spoken = (id: string) => {
    const beat = timeline.chapters.flatMap((c) => c.beats).find((b) => b.id === id)!;
    return beat.narrationEnd - beat.start;
  };

  beforeAll(() => {
    cpSync(join(import.meta.dirname, 'fixtures/voiced-presentation'), project, { recursive: true });
    render = etoki('render', script, '--out', out, '--only', 'presentation,timeline');
    timeline = JSON.parse(readFileSync(join(out, 'timeline.json'), 'utf8')) as Timeline;
  }, 180_000);
  afterAll(() => rmSync(work, { recursive: true, force: true }));

  it('is still one file with no external references', () => {
    expect(render.stderr).toBe('');
    expect(render.status).toBe(0);
    expect(render.stdout).toMatch(/Spoke 2 Beats/);
    const html = readFileSync(file, 'utf8').replace(/(<script[^>]*>)[\s\S]*?<\/script>/g, '$1</script>');
    expect(html).not.toMatch(/\b(src|href)\s*=(?!\s*["']?data:)/i);
    expect(html).not.toMatch(/@import|url\((?!\s*["']?data:)/i);
  });

  it('beside music, begins with it at once, so that the music never goes back, however late an audio element would be', async () => {
    const settings = join(project, 'etoki.yaml');
    const before = readFileSync(settings, 'utf8');
    writeFileSync(settings, `${before}\nsound:\n  bed: { score: analog-synth-pulse }\n`);
    const heard = join(work, 'heard');
    const result = etoki('render', script, '--out', heard, '--only', 'presentation');
    writeFileSync(settings, before);
    expect(result.stderr).toBe('');
    const browser = await chromium.launch();
    try {
      const page = await browser.newPage();
      await page.addInitScript(() => {
        // As on an iPad, only slower, for there are two Beats.
        const play = HTMLMediaElement.prototype.play;
        HTMLMediaElement.prototype.play = async function () {
          await new Promise((done) => setTimeout(done, 500));
          return play.call(this);
        };
        const start = AudioBufferSourceNode.prototype.start;
        const played: { seconds: number; from: number }[] = [];
        AudioBufferSourceNode.prototype.start = function (at, from = 0) {
          played.push({ seconds: this.buffer!.duration, from });
          start.call(this, at, from);
        };
        Object.assign(window, { played });
      });
      await page.goto(pathToFileURL(join(heard, 'voiced-presentation.html')).href);
      await page.waitForTimeout(500);
      await page.keyboard.press('a');
      await page.waitForFunction(() => document.body.dataset.etokiBeat === 'bye' && document.body.dataset.etokiPhase === 'settled', undefined, { timeout: 30_000 });
      const played = await page.evaluate(() => (window as unknown as { played: { seconds: number; from: number }[] }).played);
      // Each Beat's speech once from its beginning, and the music once: all of the explainer is in one piece.
      const speech = [spoken('hello'), spoken('bye')].map((seconds) => played.filter((p) => p.from === 0 && Math.abs(p.seconds - seconds) < 0.1).length);
      expect(speech).toEqual([1, 1]);
      expect(played, JSON.stringify(played)).toHaveLength(3);
      // A Pause stops it in the middle, and it goes on from there.
      await page.keyboard.press('a');
      await page.keyboard.press('Home');
      await page.keyboard.press('ArrowRight');
      await page.waitForTimeout(700);
      await page.keyboard.press(' ');
      await page.waitForTimeout(300);
      await page.keyboard.press(' ');
      await page.waitForTimeout(200);
      const again = (await page.evaluate(() => (window as unknown as { played: { seconds: number; from: number }[] }).played)).filter((p) => Math.abs(p.seconds - spoken('hello')) < 0.1);
      expect(again.at(-1)!.from).toBeGreaterThan(0.4);
      expect(again.at(-1)!.from).toBeLessThan(1);
    } finally {
      await browser.close();
    }
  }, 120_000);

  it('with --no-voice, has no voice and no voice toggle', async () => {
    const silent = join(work, 'silent');
    expect(etoki('render', script, '--out', silent, '--only', 'presentation', '--no-voice').status).toBe(0);
    const browser = await chromium.launch();
    try {
      const page = await browser.newPage();
      await page.goto(pathToFileURL(join(silent, 'voiced-presentation.html')).href);
      await page.waitForFunction(() => document.body.dataset.etokiBeat === 'hello');
      expect(await page.locator('audio').count()).toBe(0);
      expect(await page.locator('#voice').count()).toBe(0);
    } finally {
      await browser.close();
    }
  }, 180_000);

  it('plays each narrated Beat from its start while the voice is on, and stops it on stepping away', async () => {
    const browser = await chromium.launch();
    try {
      const page = await browser.newPage();
      const problems: string[] = [];
      page.on('pageerror', (e) => problems.push(e.message));
      page.on('console', (m) => m.type() === 'error' && problems.push(m.text()));
      await page.goto(pathToFileURL(file).href);
      const at = (beat: string, phase: string) =>
        page.waitForFunction(([b, p]) => document.body.dataset.etokiBeat === b && document.body.dataset.etokiPhase === p, [beat, phase] as const);
      const playingFor = (beat: string) =>
        page.waitForFunction((b) => {
          const audio = document.querySelector<HTMLAudioElement>(`audio[data-etoki-beat="${b}"]`);
          return audio !== null && !audio.paused && audio.currentTime > 0;
        }, beat);
      await at('hello', 'ready');

      // One clip per narrated Beat; the silent Beat has none.
      expect(await page.evaluate(() => [...document.querySelectorAll('audio')].map((a) => a.dataset.etokiBeat))).toEqual(['hello', 'bye']);

      // The voice is on by default, and the Beat outline shows it.
      expect(await page.evaluate(() => document.body.dataset.etokiVoice)).toBe('true');
      expect(await page.locator('#voice').getAttribute('aria-pressed')).toBe('true');
      await page.keyboard.press('ArrowRight');
      await playingFor('hello');
      expect((await audioOf(page, 'hello'))!.time).toBeLessThan(0.5);

      // The Beat settles only once its narration has been spoken.
      await at('hello', 'settled');
      expect((await audioOf(page, 'hello'))!.time).toBeGreaterThan(spoken('hello') - 0.1);

      // Stepping on: the silent Beat has no voice and settles at once, as before.
      await page.keyboard.press('ArrowRight');
      await at('pause', 'settled');
      expect((await audioOf(page, 'hello'))!.paused).toBe(true);

      // The next narrated Beat starts from 0; stepping back stops it.
      await page.keyboard.press('ArrowRight');
      await playingFor('bye');
      expect((await audioOf(page, 'bye'))!.time).toBeLessThan(0.5);
      await page.keyboard.press('ArrowLeft');
      await at('pause', 'settled');
      expect((await audioOf(page, 'bye'))!.paused).toBe(true);

      // Stepping to the same Beat again starts it from 0 again.
      await page.keyboard.press('ArrowRight');
      await playingFor('bye');
      expect((await audioOf(page, 'bye'))!.time).toBeLessThan(0.5);
      // V turns it off at once, and the Beat outline shows it.
      await page.keyboard.press('v');
      expect((await audioOf(page, 'bye'))!.paused).toBe(true);
      expect(await page.evaluate(() => document.body.dataset.etokiVoice)).toBe('false');
      expect(await page.locator('#voice').getAttribute('aria-pressed')).toBe('false');

      // With the voice off, a Beat plays silently.
      await page.keyboard.press('Home');
      await page.keyboard.press('ArrowRight');
      await at('hello', 'playing');
      expect((await audioOf(page, 'hello'))!.paused).toBe(true);
      expect(problems).toEqual([]);
    } finally {
      await browser.close();
    }
  }, 60_000);

  /** Opens the Presentation and plays the first Beat until a second of it has been spoken. */
  async function speakingHello(run: (page: Page) => Promise<void>): Promise<void> {
    const browser = await chromium.launch();
    try {
      const page = await browser.newPage();
      const problems: string[] = [];
      page.on('pageerror', (e) => problems.push(e.message));
      await page.goto(pathToFileURL(file).href);
      await page.waitForFunction(() => document.body.dataset.etokiBeat === 'hello');
      await page.keyboard.press('Space');
      await page.waitForFunction(() => document.querySelector<HTMLAudioElement>('audio[data-etoki-beat="hello"]')!.currentTime > 1);
      await run(page);
      expect(problems).toEqual([]);
    } finally {
      await browser.close();
    }
  }

  it('stops the voice in a Pause, and continues it from the same time, however long the Pause was', async () => {
    await speakingHello(async (page) => {
      await page.keyboard.press('Space');
      const stopped = (await audioOf(page, 'hello'))!;
      expect(stopped.paused).toBe(true);
      // Longer than speech may stand still before the Beat goes on without it.
      await page.waitForTimeout(4000);
      expect(await audioOf(page, 'hello')).toEqual(stopped);

      await page.keyboard.press('Space');
      const resumed = (await audioOf(page, 'hello'))!;
      expect(resumed.paused).toBe(false);
      expect(resumed.time).toBeGreaterThan(stopped.time - 0.1);
      expect(resumed.time).toBeLessThan(stopped.time + 0.4);
      // It still speaks, and the Beat waits for it.
      await page.waitForTimeout(500);
      expect((await audioOf(page, 'hello'))!.paused).toBe(false);
      await page.waitForFunction(() => document.body.dataset.etokiPhase === 'settled');
      expect((await audioOf(page, 'hello'))!.time).toBeGreaterThan(spoken('hello') - 0.1);
    });
  }, 60_000);

  it('stays silent when V is turned on in a Pause, and speaks from where the Beat is on continuing', async () => {
    await speakingHello(async (page) => {
      await page.keyboard.press('Space');
      const at = (await audioOf(page, 'hello'))!.time;
      for (const voice of ['false', 'true']) {
        await page.keyboard.press('v');
        expect(await page.evaluate(() => [document.body.dataset.etokiVoice, document.body.dataset.etokiPaused])).toEqual([voice, 'true']);
        await page.waitForTimeout(300);
        expect((await audioOf(page, 'hello'))!.paused).toBe(true);
      }
      await page.keyboard.press('Space');
      const resumed = (await audioOf(page, 'hello'))!;
      expect(resumed.paused).toBe(false);
      expect(resumed.time).toBeGreaterThan(at - 0.1);
      expect(resumed.time).toBeLessThan(at + 0.4);
    });
  }, 60_000);

  it('stops the voice with a tap or click, continues with another, and with A', async () => {
    await speakingHello(async (page) => {
      for (const resume of [() => page.locator('#stage').click(), () => page.keyboard.press('a')]) {
        await page.locator('#stage').click();
        const stopped = (await audioOf(page, 'hello'))!;
        expect(stopped.paused).toBe(true);
        await resume();
        const resumed = (await audioOf(page, 'hello'))!;
        expect(resumed.paused).toBe(false);
        expect(resumed.time).toBeGreaterThan(stopped.time - 0.1);
        expect(resumed.time).toBeLessThan(stopped.time + 0.4);
      }
    });
  }, 60_000);

  it('says the first Beat again from its start with Restart, also when pressed twice', async () => {
    const browser = await chromium.launch();
    try {
      const page = await browser.newPage();
      await page.goto(pathToFileURL(file).href);
      await page.keyboard.press('ArrowRight');
      await page.waitForFunction(() => document.querySelector<HTMLAudioElement>('audio[data-etoki-beat="hello"]')!.currentTime > 0.8);
      const after = await page.evaluate(async () => {
        const audio = document.querySelector<HTMLAudioElement>('audio[data-etoki-beat="hello"]')!;
        const restart = document.querySelector<HTMLButtonElement>('#controls .restart')!;
        // The second press cuts short the playback that the first has only just asked for.
        restart.click();
        restart.click();
        for (let i = 0; i < 5; i++) await new Promise(requestAnimationFrame);
        const { currentTime: time, paused } = audio;
        // The page still knows that it speaks, so a Pause stops it.
        document.dispatchEvent(new KeyboardEvent('keydown', { key: ' ' }));
        return { time, paused, stopped: audio.paused };
      });
      expect(after.time).toBeLessThan(0.6);
      expect(after).toMatchObject({ paused: false, stopped: true });
    } finally {
      await browser.close();
    }
  });

  it("readies every Beat's voice in the first tap, as phones only let speech play that a tap has touched", async () => {
    const browser = await chromium.launch();
    try {
      const page = await browser.newPage({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
      await page.addInitScript(() => {
        const calls: string[] = [];
        Object.assign(window, { calls });
        for (const name of ['load', 'play'] as const) {
          const real = HTMLMediaElement.prototype[name];
          HTMLMediaElement.prototype[name] = function (this: HTMLMediaElement) {
            calls.push(`${name} ${this.dataset.etokiBeat} ${navigator.userActivation.isActive}`);
            return real.call(this);
          } as never;
        }
      });
      await page.goto(pathToFileURL(file).href);
      const calls = () => page.evaluate(() => (window as unknown as { calls: string[] }).calls);
      expect(await calls()).toEqual([]);
      await page.locator('#controls .play').tap();
      expect(await calls()).toEqual(['load hello true', 'load bye true', 'play hello true']);
      await page.waitForFunction(() => document.querySelector<HTMLAudioElement>('audio[data-etoki-beat="hello"]')!.currentTime > 0.1);
      await page.locator('#controls .play').tap();
      expect((await calls()).length).toBe(3);
    } finally {
      await browser.close();
    }
  });

  it('stays silent through a paused Autoplay wait', async () => {
    await speakingHello(async (page) => {
      await page.keyboard.press('a');
      await page.waitForFunction(() => document.body.dataset.etokiPhase === 'settled');
      const speaking = () => page.evaluate(() => [...document.querySelectorAll('audio')].filter((a) => !a.paused).length);
      for (const paused of ['true', 'false']) {
        await page.keyboard.press('Space');
        expect(await page.evaluate(() => [document.body.dataset.etokiPhase, document.body.dataset.etokiPaused])).toEqual(['settled', paused]);
        expect(await speaking()).toBe(0);
      }
    });
  }, 60_000);

  it('leaves no voice speaking after skipping, or stepping away, from a Pause', async () => {
    await speakingHello(async (page) => {
      for (const key of ['ArrowRight', 'ArrowLeft', 'Home']) {
        await page.keyboard.press('Home');
        await page.keyboard.press('Space');
        await page.keyboard.press('Space');
        await page.keyboard.press(key);
        await page.waitForTimeout(200);
        expect(await page.evaluate(() => [...document.querySelectorAll('audio')].filter((a) => !a.paused).length), key).toBe(0);
      }
    });
  }, 60_000);

  it('does not say the narration again when a Beat that has spoken it is continued', async () => {
    const late = join(work, 'late');
    cpSync(project, late, { recursive: true });
    const lateScript = join(late, 'scripts/voiced-presentation.yaml');
    // The note appears well after the narration has ended, so the Beat plays on in silence.
    writeFileSync(lateScript, readFileSync(lateScript, 'utf8').replace('{note appear}', '{note appear +6s}').replace('- id: hello\n', '- id: hello\n        hold: 10s\n'));
    expect(etoki('render', lateScript, '--out', join(late, 'out'), '--only', 'presentation').status).toBe(0);
    const browser = await chromium.launch();
    try {
      const page = await browser.newPage();
      await page.goto(pathToFileURL(join(late, 'out/voiced-presentation.html')).href);
      await page.waitForFunction(() => document.body.dataset.etokiBeat === 'hello');
      await page.keyboard.press('Space');
      await page.waitForFunction(() => document.querySelector<HTMLAudioElement>('audio[data-etoki-beat="hello"]')!.ended);
      // Audio that has ended starts over when told to play, so it must not be.
      await page.evaluate(() => {
        const audio = document.querySelector<HTMLAudioElement>('audio[data-etoki-beat="hello"]')!;
        audio.addEventListener('play', () => (audio.dataset.again = 'true'));
      });
      for (const key of ['Space', 'Space', 'v', 'v']) await page.keyboard.press(key);
      expect(await page.evaluate(() => [document.body.dataset.etokiPhase, document.body.dataset.etokiPaused])).toEqual(['playing', 'false']);
      await page.waitForTimeout(200);
      expect(await page.locator('audio[data-etoki-beat="hello"]').getAttribute('data-again')).toBeNull();
    } finally {
      await browser.close();
    }
  }, 180_000);

  it('moves on with every frame while it speaks, in step with the speech, though the browser tells where that is only 25 times a second', async () => {
    const browser = await chromium.launch();
    try {
      const page = await browser.newPage();
      // As Firefox does.
      await page.addInitScript(() => {
        const time = Object.getOwnPropertyDescriptor(HTMLMediaElement.prototype, 'currentTime')!;
        Object.defineProperty(HTMLMediaElement.prototype, 'exactly', { get: time.get });
        Object.defineProperty(HTMLMediaElement.prototype, 'currentTime', { ...time, get(this: HTMLMediaElement) { return Math.floor(time.get!.call(this) * 25) / 25; } });
      });
      await page.goto(pathToFileURL(file).href);
      await page.waitForFunction(() => document.body.dataset.etokiBeat === 'hello');
      await page.keyboard.press('Space');
      await page.waitForFunction(() => document.querySelector<HTMLAudioElement>('audio[data-etoki-beat="hello"]')!.currentTime > 0.2);
      const seen = await page.evaluate(async () => {
        const audio = document.querySelector<HTMLAudioElement & { exactly: number }>('audio[data-etoki-beat="hello"]')!;
        const bar = document.querySelector<HTMLElement>('#outline .current .bar span')!;
        const seen: { shown: number; spoken: number }[] = [];
        while (seen.length < 50 && !audio.ended) {
          await new Promise((resolve) => requestAnimationFrame(resolve));
          seen.push({ shown: parseFloat(bar.style.width), spoken: audio.exactly });
        }
        return seen;
      });
      expect(seen.length).toBeGreaterThan(30);
      const steps = seen.slice(1).map(({ shown }, i) => shown - seen[i]!.shown);
      expect(steps.filter((step) => step <= 0).length, steps.map((step) => step.toFixed(2)).join(' ')).toBeLessThanOrEqual(2);
      // The bar is in shares of the Beat's length: the same share of a second for each second spoken, throughout.
      const mean = (list: number[]) => list.reduce((sum, value) => sum + value, 0) / list.length;
      const [shown, spoken] = [mean(seen.map((s) => s.shown)), mean(seen.map((s) => s.spoken))];
      const pace = mean(seen.map((s) => (s.shown - shown) * (s.spoken - spoken))) / mean(seen.map((s) => (s.spoken - spoken) ** 2));
      const astray = seen.map((s) => Math.abs((s.shown - shown) / pace - (s.spoken - spoken)));
      expect(Math.max(...astray)).toBeLessThan(0.08);
    } finally {
      await browser.close();
    }
  }, 60_000);

  it('does not stop where the speech ends, though the browser says so only a moment later', async () => {
    const longer = join(work, 'longer');
    cpSync(project, longer, { recursive: true });
    const longerScript = join(longer, 'scripts/voiced-presentation.yaml');
    writeFileSync(longerScript, readFileSync(longerScript, 'utf8').replace('{note appear}', '{note appear +6s}').replace('- id: hello\n', '- id: hello\n        hold: 10s\n'));
    expect(etoki('render', longerScript, '--out', join(longer, 'out'), '--only', 'presentation').status).toBe(0);
    const browser = await chromium.launch();
    try {
      const page = await browser.newPage();
      await page.addInitScript(() => {
        const { get } = Object.getOwnPropertyDescriptor(HTMLMediaElement.prototype, 'ended')!;
        const since = new WeakMap<HTMLMediaElement, number>();
        // Half a second late. The Beat goes on for longer than that.
        Object.defineProperty(HTMLMediaElement.prototype, 'ended', {
          get(this: HTMLMediaElement) {
            if (get!.call(this) !== true) return false;
            if (!since.has(this)) since.set(this, performance.now());
            return performance.now() - since.get(this)! > 500;
          },
        });
        const paused = Object.getOwnPropertyDescriptor(HTMLMediaElement.prototype, 'paused')!;
        Object.defineProperty(HTMLMediaElement.prototype, 'paused', { ...paused, get(this: HTMLMediaElement) { return paused.get!.call(this) && !(get!.call(this) === true && !this.ended); } });
      });
      await page.goto(pathToFileURL(join(longer, 'out/voiced-presentation.html')).href);
      await page.waitForFunction(() => document.body.dataset.etokiBeat === 'hello');
      await page.keyboard.press('Space');
      const still = await page.evaluate(async () => {
        const audio = document.querySelector<HTMLAudioElement>('audio[data-etoki-beat="hello"]')!;
        const bar = document.querySelector<HTMLElement>('#outline .current .bar span')!;
        while (!(audio.currentTime >= audio.duration - 0.4)) await new Promise(requestAnimationFrame);
        let [still, last] = [0, -1];
        for (const until = performance.now() + 1000; performance.now() < until; ) {
          const shown = parseFloat(bar.style.width);
          if (shown === last) still++;
          last = shown;
          await new Promise(requestAnimationFrame);
        }
        return still;
      });
      expect(still).toBeLessThanOrEqual(2);
    } finally {
      await browser.close();
    }
  }, 180_000);

  it('waits for the narration with autoplay and the voice on', async () => {
    const browser = await chromium.launch();
    try {
      const page = await browser.newPage();
      await page.goto(pathToFileURL(file).href);
      await page.waitForFunction(() => document.body.dataset.etokiBeat === 'hello');
      await page.keyboard.press('a');
      await page.waitForFunction(() => document.body.dataset.etokiBeat === 'hello' && document.body.dataset.etokiPhase === 'settled');
      expect((await audioOf(page, 'hello'))!.time).toBeGreaterThan(spoken('hello') - 0.1);
      await page.waitForFunction(() => document.body.dataset.etokiBeat === 'bye' && document.body.dataset.etokiPhase === 'settled', undefined, { timeout: 20_000 });
      expect((await audioOf(page, 'bye'))!.time).toBeGreaterThan(spoken('bye') - 0.1);
    } finally {
      await browser.close();
    }
  }, 60_000);

  /** Plays by itself from the start, after `spoil` has run in the page, to the last Beat settled. Returns the errors on the page. */
  async function playsThrough(spoil: () => void): Promise<string[]> {
    const browser = await chromium.launch();
    try {
      const page = await browser.newPage();
      const problems: string[] = [];
      page.on('pageerror', (e) => problems.push(e.message));
      await page.addInitScript(spoil);
      await page.goto(pathToFileURL(file).href);
      await page.waitForFunction(() => document.body.dataset.etokiBeat === 'hello');
      await page.keyboard.press('a');
      await page.waitForFunction(() => document.body.dataset.etokiBeat === 'bye' && document.body.dataset.etokiPhase === 'settled', undefined, { timeout: 25_000 });
      return problems;
    } finally {
      await browser.close();
    }
  }

  it('goes on without the voice when the speech stands still without having ended, as a phone may do', async () => {
    const problems = await playsThrough(() => {
      const time = Object.getOwnPropertyDescriptor(HTMLMediaElement.prototype, 'currentTime')!;
      Object.defineProperty(HTMLMediaElement.prototype, 'currentTime', {
        ...time,
        get(this: HTMLMediaElement) {
          return Math.min(time.get!.call(this), this.dataset.etokiBeat === 'hello' ? 0.3 : Infinity);
        },
      });
      // It never says that it has ended, either.
      Object.defineProperty(HTMLMediaElement.prototype, 'ended', { get: () => false });
      const paused = Object.getOwnPropertyDescriptor(HTMLMediaElement.prototype, 'paused')!;
      const told = new WeakSet<HTMLMediaElement>();
      const { play, pause } = HTMLMediaElement.prototype;
      HTMLMediaElement.prototype.play = function () { told.add(this); return play.call(this); };
      HTMLMediaElement.prototype.pause = function () { told.delete(this); pause.call(this); };
      Object.defineProperty(HTMLMediaElement.prototype, 'paused', { ...paused, get(this: HTMLMediaElement) { return !told.has(this); } });
    });
    expect(problems).toEqual([]);
  }, 60_000);

  it('plays on after a frame that could not be drawn', async () => {
    const problems = await playsThrough(() => {
      let draws = 0;
      // What the page reads each new frame from.
      const content = Object.getOwnPropertyDescriptor(HTMLTemplateElement.prototype, 'content')!;
      Object.defineProperty(HTMLTemplateElement.prototype, 'content', {
        ...content,
        get(this: HTMLTemplateElement) {
          if (++draws === 20) throw new Error('one bad frame');
          return content.get!.call(this);
        },
      });
    });
    expect(problems).toEqual(['one bad frame']);
  }, 60_000);
});
