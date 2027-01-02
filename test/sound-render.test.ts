/** Bed and Sound effects in what the bundled CLI writes: the same bytes each time, and nothing at all unless a project asks. */
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { chromium, type Browser, type Page } from 'playwright';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { highest, loudness, silence, toDb, truePeaks, type Stereo } from '../src/sound/dsp.ts';
import { encodeWav } from '../src/sound/recording.ts';
import { levelIn } from '../src/sound/check.ts';
import { writeProject } from './support/project.ts';

const cli = join(import.meta.dirname, '../dist/etoki.mjs');
const work = mkdtempSync(join(tmpdir(), 'etoki-sound-render-'));
let browser: Browser;
beforeAll(async () => {
  browser = await chromium.launch();
});
afterAll(async () => {
  await browser.close();
  rmSync(work, { recursive: true, force: true });
});

const script = (hints: boolean) => `
etoki: 1
title: Sound
stage:
  - { id: a, component: callout, area: { height: 0.35 }, params: { text: First } }
  - { id: b, component: callout, area: { y: 0.4, height: 0.35 }, params: { text: Second } }
chapters:
  - id: one
    beats:
      - { id: first, say: "Here is {a appear} the first of our notes." }
  - id: two${hints ? '\n    music: { mood: bright }' : ''}
    beats:
      - { id: second, say: "And here {b appear} is${hints ? ' {sound success}' : ''} the second." }
`;
const OUTPUT = 'output: { width: 640, height: 360, fps: 5 }';
const SOUND = `${OUTPUT}\nsound:\n  bed: { score: analog-synth-pulse }\n  effects: { engine: sfz }`;

function etoki(...args: string[]) {
  // Whatever this computer has downloaded: none of this may need a recording.
  return spawnSync(process.execPath, ['--no-experimental-strip-types', cli, ...args], { encoding: 'utf8', env: { ...process.env, ETOKI_SOUND_FILES: join(work, 'none') } });
}
function render(name: string, settings: string, hints: boolean): (file: string) => string {
  const out = join(work, name);
  const result = etoki('render', writeProject(join(work, `${name}-project`), { script: script(hints), settings }), '--out', out);
  expect(result.stderr).toBe('');
  expect(result.status).toBe(0);
  return (file) => join(out, file);
}
const sha = (file: string) => createHash('sha256').update(readFileSync(file)).digest('hex');
const FILES = ['test.mp4', '01-one.mp4', '02-two.mp4', 'test.html'];

/** The sound of a file as a browser decodes it. */
async function listen(file: string): Promise<Stereo | undefined> {
  const page = await browser.newPage();
  const sides = await page.evaluate(async (base64) => {
    const bytes = Uint8Array.from(atob(base64), (c) => c.charCodeAt(0));
    const audio = await new OfflineAudioContext(2, 1, 48000).decodeAudioData(bytes.buffer).catch(() => undefined);
    if (audio === undefined) return undefined;
    return [0, 1].map((c) => {
      const raw = new Uint8Array(audio.getChannelData(c).buffer);
      let text = '';
      for (let i = 0; i < raw.length; i += 32768) text += String.fromCharCode(...raw.subarray(i, i + 32768));
      return btoa(text);
    });
  }, readFileSync(file).toString('base64'));
  await page.close();
  return sides?.map((side) => new Float32Array(new Uint8Array(Buffer.from(side, 'base64')).buffer)) as Stereo | undefined;
}

describe('a render with sound', () => {
  let first: ReturnType<typeof render>;
  beforeAll(() => {
    first = render('first', SOUND, true);
  }, 120_000);

  it('is the same bytes each time, for the video, every clip and the Presentation', () => {
    const second = render('second', SOUND, true);
    for (const file of FILES) expect(sha(second(file)), file).toBe(sha(first(file)));
  }, 120_000);

  it('is heard, stays under -1 dBTP, is silent at the end', async () => {
    const sound = (await listen(first('test.mp4')))!;
    const timeline = JSON.parse(readFileSync(first('timeline.json'), 'utf8')) as { duration: number };
    expect(loudness(sound)).toBeGreaterThan(-32);
    // The encoder adds a little to what the limiter left.
    expect(toDb(highest(truePeaks(sound)))).toBeLessThan(-0.5);
    expect(levelIn(sound, timeline.duration - 0.25, timeline.duration)).toBeLessThan(-80);
    expect(levelIn(sound, 0.5, 2)).toBeGreaterThan(-45);
  }, 60_000);

  it('gives each clip its part of the same sound', async () => {
    const [whole, clip] = [(await listen(first('test.mp4')))!, (await listen(first('01-one.mp4')))!];
    // Until the clip's Bed fades: coded anew, so alike and not equal.
    let [error, power] = [0, 0];
    for (let i = 4800; i < 2 * 48000; i++) {
      error += (whole[0][i]! - clip[0][i]!) ** 2;
      power += whole[0][i]! ** 2;
    }
    expect(10 * Math.log10(error / power)).toBeLessThan(-10);
    const seconds = clip[0].length / 48000;
    expect(levelIn(clip, seconds - 0.06, seconds)).toBeLessThan(levelIn(clip, 0.5, 2) - 10);
  }, 60_000);

  it('writes the plan and the notes beside the timeline', () => {
    const plan = JSON.parse(readFileSync(first('sound/audio-plan.json'), 'utf8')) as { bed: { score: string }; effects: { placed: { effect: string }[] } };
    expect(plan.bed.score).toBe('analog-synth-pulse');
    expect(plan.effects.placed.map((e) => e.effect)).toContain('success');
    for (const file of ['bed.mid', 'effects.mid']) expect(readFileSync(first(`sound/${file}`)).toString('latin1', 0, 4)).toBe('MThd');
  });

  it('is measured by etoki check --sound', () => {
    const result = etoki('check', '--sound', join(work, 'first-project/scripts/test.yaml'));
    expect(result.stderr).toBe('');
    expect(result.status).toBe(0);
    expect(result.stdout).toMatch(/Sound:\n {2}Loudness of the whole/);
  });
});

describe('a render with sounds of a project and a Plugin', () => {
  const bell = silence(3 * 48000);
  // It begins 0.3 s into its file.
  for (const side of bell) for (let i = 14400; i < side.length; i++) side[i] = 0.1 * Math.sin((2 * Math.PI * 440 * i) / 48000);
  const settings = `${OUTPUT}\nplugins: [${JSON.stringify(join(import.meta.dirname, '../examples/brand-plugin'))}]\nsound: { effects: { replace: { success: acme/chime } } }`;
  const own = (cue: string) => {
    const path = writeProject(join(work, `own-${cue.length}`), { script: script(false).replace('the first of', `the first ${cue} of`), settings, files: { 'sounds/bell.wav': encodeWav(bell) } });
    const out = join(work, `own-${cue.length}-out`);
    expect(etoki('render', path, '--out', out).status).toBe(0);
    return (file: string) => join(out, file);
  };

  it.each(['{sound bell}', '{sound success}', '{sound acme/signature}'])('%s is heard in the video on its Cue', async (cue) => {
    const file = own(cue);
    const { effects } = JSON.parse(readFileSync(file('sound/audio-plan.json'), 'utf8')) as { effects: { placed: { time: number }[] } };
    const [left] = (await listen(file('test.mp4')))!;
    const most = left.reduce((m, x) => Math.max(m, Math.abs(x)), 0);
    const heard = left.findIndex((x) => Math.abs(x) > most / 10) / 48000;
    // Sooner than anybody notices (docs/specs/bed-and-sound-effects.md).
    expect(Math.abs(heard - effects.placed[0]!.time)).toBeLessThan(0.02);
    expect(readFileSync(file('test.html'), 'utf8')).toContain(`"sound":"${cue.slice(7, -1)}"`);
  }, 120_000);
});

describe('a render without sound', () => {
  it('has the same video and clips with hints as without, and no sound track', async () => {
    const [plain, hinted] = [render('plain', OUTPUT, false), render('hinted', OUTPUT, true)];
    for (const file of FILES.slice(0, 3)) expect(sha(hinted(file)), file).toBe(sha(plain(file)));
    expect(await listen(plain('test.mp4'))).toBeUndefined();
    expect(existsSync(hinted('sound'))).toBe(false);
  }, 120_000);
});

describe('a Presentation with sound', () => {
  /** What reaches the loudspeaker, by listening to every node that is connected to it. */
  async function open(file: string): Promise<Page> {
    const page = await browser.newPage();
    page.on('pageerror', (error) => expect.fail(error.message));
    await page.addInitScript(() => {
      const connect = AudioNode.prototype.connect as (this: AudioNode, to: AudioNode, ...more: number[]) => AudioNode;
      let ear: AnalyserNode | undefined;
      AudioNode.prototype.connect = function (this: AudioNode, to: AudioNode, ...more: number[]) {
        if (to instanceof AudioDestinationNode && this.context instanceof AudioContext) {
          ear ??= Object.assign(this.context.createAnalyser(), { fftSize: 16384 });
          connect.call(this, ear);
        }
        return connect.call(this, to, ...more);
      } as typeof AudioNode.prototype.connect;
      Object.assign(window, {
        level: () => {
          if (ear === undefined) return -200;
          const x = new Float32Array(ear.fftSize);
          ear.getFloatTimeDomainData(x);
          return 20 * Math.log10(Math.sqrt(x.reduce((s, v) => s + v * v, 0) / x.length) + 1e-10);
        },
      });
    });
    await page.goto(pathToFileURL(file).href);
    return page;
  }
  const level = (page: Page) => page.evaluate(() => (window as unknown as { level(): number }).level());

  it('plays from the first key on, goes on in a Pause, and B turns it off and on', async () => {
    const page = await open(join(work, 'first/test.html'));
    expect(await level(page)).toBe(-200);
    await page.keyboard.press('ArrowRight');
    await expect.poll(() => level(page)).toBeGreaterThan(-45);
    await page.keyboard.press(' ');
    await expect.poll(() => page.evaluate(() => document.body.dataset.etokiBed)).toBe('up');
    await expect.poll(() => level(page)).toBeGreaterThan(-45);
    await page.keyboard.press('b');
    expect(await page.locator('#sound').textContent()).toContain('off');
    await expect.poll(() => level(page)).toBeLessThan(-80);
    await page.keyboard.press('b');
    await expect.poll(() => level(page)).toBeGreaterThan(-45);
    await page.close();
  });

  it('begins the Bed only after a first Beat that wants none', async () => {
    const path = writeProject(join(work, 'late-project'), { script: script(false).replace('of our notes."', 'of our notes.", music: { density: silent }'), settings: SOUND });
    expect(etoki('render', path, '--only', 'presentation', '--out', join(work, 'late')).status).toBe(0);
    const page = await open(join(work, 'late/test.html'));
    const began = () => page.evaluate(() => [document.body.dataset.etokiPhase, document.body.dataset.etokiBed]);
    await page.keyboard.press('ArrowRight');
    await expect.poll(began).toEqual(['playing', 'silent']);
    expect(await level(page)).toBeLessThan(-80);
    await expect.poll(began, { timeout: 10_000 }).toEqual(['settled', 'silent']);
    await page.waitForTimeout(500);
    expect(await level(page)).toBeLessThan(-80);
    // It begins with the next Beat, not while the presenter waits.
    await page.keyboard.press('ArrowRight');
    await expect.poll(() => level(page)).toBeGreaterThan(-45);
    await page.close();
  }, 60_000);

  it('keeps the Bed up in a Pause, and lets nothing of what was played before a silent Beat be heard after it', async () => {
    const turning = `${script(false)}      - { id: third, say: "And a third one.", music: { density: silent } }\n      - { id: fourth, say: "And then the fourth.", music: { mood: tense } }\n      - { id: fifth, say: "And the last." }\n`;
    const path = writeProject(join(work, 'turning-project'), { script: turning, settings: SOUND });
    expect(etoki('render', path, '--only', 'presentation', '--out', join(work, 'turning')).status).toBe(0);
    const page = await browser.newPage();
    await page.addInitScript(() => {
      const log: string[] = [];
      const aim = AudioParam.prototype.setTargetAtTime;
      AudioParam.prototype.setTargetAtTime = function (to, ...more) {
        // The Bed is some 9 dB down for a Sound effect, and there is none in this Script.
        if (Math.abs(to - 0.355) < 0.01) log.push('down');
        return aim.call(this, to, ...more);
      };
      const { start, stop } = AudioBufferSourceNode.prototype;
      AudioBufferSourceNode.prototype.start = function (at = 0, ...more) {
        log.push(`start ${at - this.context.currentTime < 0.015}`);
        start.call(this, at, ...more);
      };
      AudioBufferSourceNode.prototype.stop = function (at = 0) {
        log.push(`stop ${at - this.context.currentTime < 0.03}`);
        stop.call(this, at);
      };
      Object.assign(window, { log });
    });
    await page.goto(pathToFileURL(join(work, 'turning/test.html')).href);
    await page.waitForTimeout(300);
    const log = () => page.evaluate(() => (window as unknown as { log: string[] }).log.splice(0));
    const settled = (beat: string) => page.waitForFunction((b) => document.body.dataset.etokiBeat === b && document.body.dataset.etokiPhase === 'settled', beat);
    await page.keyboard.press('ArrowRight');
    await page.waitForTimeout(500);
    await page.keyboard.press(' ');
    await page.waitForTimeout(500);
    expect(await log()).toEqual(['start true']);
    await page.keyboard.press(' ');
    for (const beat of ['first', 'second', 'third']) {
      await settled(beat);
      await page.waitForTimeout(600);
      if (beat === 'third') await log();
      await page.keyboard.press('ArrowRight');
    }
    await page.waitForTimeout(500);
    expect(await log()).toEqual(['stop true', 'start true']);
    await page.close();
  }, 60_000);

  it('lets a long Sound effect go on between Beats, and takes it away in a Pause until that is over', async () => {
    const rain = silence(8 * 48000);
    for (const side of rain) for (let i = 0; i < side.length; i++) side[i] = 0.1 * Math.sin((2 * Math.PI * 440 * i) / 48000);
    const path = writeProject(join(work, 'rain-project'), { script: script(false).replace('the first of', 'the first {sound rain 7s} of'), settings: `${OUTPUT}\nsound: { effects: {} }`, files: { 'sounds/rain.wav': encodeWav(rain) } });
    expect(etoki('render', path, '--only', 'presentation', '--out', join(work, 'rain')).status).toBe(0);
    const page = await open(join(work, 'rain/test.html'));
    await page.keyboard.press('ArrowRight');
    await expect.poll(() => level(page)).toBeGreaterThan(-45);
    // The first Beat is over after some 4 s, and the sound is not.
    await page.waitForFunction(() => document.body.dataset.etokiPhase === 'settled');
    expect(await level(page)).toBeGreaterThan(-45);
    await page.keyboard.press('Home');
    await expect.poll(() => level(page), { timeout: 1500 }).toBeLessThan(-80);
    await page.keyboard.press('ArrowRight');
    await expect.poll(() => level(page)).toBeGreaterThan(-45);
    await page.keyboard.press(' ');
    await expect.poll(() => level(page), { timeout: 1500 }).toBeLessThan(-80);
    await page.keyboard.press(' ');
    await expect.poll(() => level(page), { timeout: 1500 }).toBeGreaterThan(-45);
    // Left from a Pause, it does not come back. Quiet first: the fade of 0.25 s is in the level, that of the last 0.34 s, until 0.59 s.
    await page.keyboard.press(' ');
    await expect.poll(() => level(page), { timeout: 1500 }).toBeLessThan(-80);
    await page.keyboard.press('Home');
    await page.waitForTimeout(600);
    expect(await level(page)).toBeLessThan(-80);
    await page.close();
  }, 60_000);

  it('plays what the first Beat opens with, also where the browser takes a moment to let sound begin', async () => {
    const page = await browser.newPage();
    await page.addInitScript(() => {
      // As Safari does after the first tap.
      const state = Object.getOwnPropertyDescriptor(BaseAudioContext.prototype, 'state')!;
      let asked = Infinity;
      addEventListener('keydown', () => (asked = Math.min(asked, performance.now())), true);
      Object.defineProperty(AudioContext.prototype, 'state', { get(this: AudioContext) { return performance.now() < asked + 120 ? 'suspended' : state.get!.call(this); } });
      const start = AudioBufferSourceNode.prototype.start;
      const played: number[] = [];
      AudioBufferSourceNode.prototype.start = function (...more) {
        played.push(this.buffer!.duration);
        start.apply(this, more);
      };
      Object.assign(window, { played });
    });
    const path = writeProject(join(work, 'opening-project'), { script: script(false).replace('Here is {a appear}', '{sound typing 2s} Here is {a appear}'), settings: `${OUTPUT}\nsound: { effects: {} }` });
    expect(etoki('render', path, '--only', 'presentation', '--out', join(work, 'opening')).status).toBe(0);
    await page.goto(pathToFileURL(join(work, 'opening/test.html')).href);
    await page.waitForTimeout(300);
    await page.keyboard.press('ArrowRight');
    await expect.poll(() => page.evaluate(() => (window as unknown as { played: number[] }).played), { timeout: 3000 }).toEqual([2]);
    await page.close();
  }, 60_000);

  it.each([['nothing in it', 'sound: {}'], ['Sound effects that nothing asks for', 'sound:\n  effects: { engine: modal }']])('opens as ever with %s', async (_, sound) => {
    const name = sound === 'sound: {}' ? 'empty' : 'unused';
    render(name, `${OUTPUT}\n${sound}`, false);
    const page = await open(join(work, name, 'test.html'));
    expect(await page.locator('#sound').count()).toBe(0);
    await page.keyboard.press('ArrowRight');
    await expect.poll(() => page.evaluate(() => document.querySelector('.beat.current, [data-etoki-beat].current, [data-etoki-beat][aria-current]') !== null || document.body.dataset.etokiState !== undefined)).toBe(true);
    await page.close();
  }, 60_000);

  it('has no button for it in a project without sound', async () => {
    const page = await open(join(work, 'plain/test.html'));
    expect(await page.locator('#sound').count()).toBe(0);
    await page.keyboard.press('b');
    expect(await page.evaluate(() => document.body.dataset.etokiSound)).toBeUndefined();
    await page.close();
  });
});
