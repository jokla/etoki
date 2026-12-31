/** Footage with `sound: true`: in the rendered files, under a voice, and in the Presentation. */
import { spawnSync } from 'node:child_process';
import { createServer } from 'node:http';
import { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import type { AddressInfo } from 'node:net';
import { join, normalize } from 'node:path';
import { pathToFileURL } from 'node:url';
import { BufferSource, Input, MP4 } from 'mediabunny';
import { chromium, type Page, type Route } from 'playwright';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { soundRuns, UNDER_VOICE } from '../src/frame/sound.ts';
import { loadProject } from '../src/project/load.ts';
import { openRenderSession } from '../src/render/browser.ts';
import { layBed, resample } from '../src/render/mix.ts';
import { levelIn } from '../src/sound/check.ts';
import { samplesIn, type Stereo } from '../src/sound/dsp.ts';
import { footageSpans } from '../src/sound/footage.ts';
import { LISTEN, tonesIn } from './support/sound.ts';

const fixture = join(import.meta.dirname, 'fixtures/footage');
const sound = join(fixture, 'scripts/sound.yaml');
const dist = join(import.meta.dirname, '../dist');
const work = mkdtempSync(join(tmpdir(), 'etoki-footage-sound-'));
afterAll(() => rmSync(work, { recursive: true, force: true }));

const render = (script: string, out: string, only: string) => spawnSync(process.execPath, ['--no-experimental-strip-types', join(dist, 'etoki.mjs'), 'render', script, '--out', join(work, out), '--only', only], { encoding: 'utf8' });
const project = loadProject(sound);
const beats = project.timeline.chapters.flatMap((c) => c.beats);
const [low, high] = beats.flatMap((b) => b.cues).map((c) => c.time) as [number, number];

/** A copy of the fixture with its sound Script changed. */
function edited(name: string, ...pairs: [string, string][]): string {
  const dir = join(work, name);
  cpSync(fixture, dir, { recursive: true });
  const file = join(dir, 'scripts/sound.yaml');
  writeFileSync(file, pairs.reduce((text, [a, b]) => {
    expect(text).toContain(a);
    return text.replace(a, b);
  }, readFileSync(file, 'utf8')));
  return file;
}

/**
 * Checks each stretch of a file starting at `from` on the Script's clock: 500 Hz while the
 * first play runs, 1000 Hz while the second does, silence otherwise, at `level`. Stretches
 * within 0.1 s of a change are left out: the encoder spreads sound a little.
 */
function expectTones(levels: number[][], from: number, level: number): { heard: number } {
  let heard = 0;
  levels.forEach(([at500, at1000], i) => {
    const start = from + i * LISTEN;
    const within = (a: number, margin: number) => start > a - margin && start + LISTEN < a + 1 + margin;
    for (const [play, tone] of [[low, at500!], [high, at1000!]] as const) {
      if (within(play, -0.1)) {
        expect(Math.abs(tone - level), `at ${start.toFixed(2)} s: ${tone}`).toBeLessThan(level * 0.1);
        heard++;
      } else if (!within(play, 0.15)) expect(tone, `at ${start.toFixed(2)} s`).toBeLessThan(0.01);
    }
  });
  return { heard };
}

describe('what is heard', () => {
  it('is each stretch the video plays, and nothing unless the Script asks', () => {
    const runs = soundRuns(project.scene);
    expect(runs.map((r) => [r.file, r.from])).toEqual([['../assets/frame-tones.mp4', 0], ['../assets/frame-tones.mp4', 1]]);
    expect(runs[0]!.time).toBeCloseTo(low, 6);
    expect(runs[0]!.duration).toBeCloseTo(1, 6);
    expect(runs[1]!.time).toBeCloseTo(high, 6);
    expect(runs[1]!.duration).toBeCloseTo(1, 3);
    expect(soundRuns(loadProject(edited('default', [' sound: true,', ''])).scene)).toEqual([]);
  });

  it('stops while the video is hidden', () => {
    const { scene } = loadProject(edited('hidden', ['play half} it', 'play half} {clip hide 100ms +0.3s} {clip appear +0.7s} it']));
    const [before, after] = soundRuns(scene) as [ReturnType<typeof soundRuns>[0], ReturnType<typeof soundRuns>[0]];
    expect(before.duration).toBeGreaterThan(0.35);
    expect(before.duration).toBeLessThan(0.45);
    expect(after.from).toBeGreaterThan(0.69);
    expect(after.from).toBeLessThan(0.75);
    expect(after.time - before.time).toBeCloseTo(after.from, 6);
    expect(after.from + after.duration).toBeCloseTo(1, 6);
  });

  it('is an error when the video has none', () => {
    expect(() => loadProject(edited('mute', ['frame-tones', 'frame-numbers']))).toThrow(/params\.sound: "\.\.\/assets\/frame-numbers\.mp4" has no sound; leave out "sound: true"/);
  });
});

describe('Footage that is heard alone', () => {
  const ALONE: [string, string] = [' sound: true,', ' sound: alone,'];
  const LAST: [string, string] = ['Now {clip play half} it sounds, then it stops.", hold: 1.5s', 'Now it sounds. {clip play half}", hold: 2s'];
  const BED = 'sound: { bed: { score: analog-synth-pulse } }\n';
  /** The fixture with its video alone, and settings after its own. */
  function alone(name: string, settings: string, ...pairs: [string, string][]): string {
    const script = edited(name, ALONE, ...pairs);
    const file = join(work, name, 'etoki.yaml');
    writeFileSync(file, readFileSync(file, 'utf8') + settings);
    return script;
  }

  it('is named as such, and changes nothing else about what plays when', () => {
    const { scene } = loadProject(alone('alone', ''));
    expect(soundRuns(scene)).toEqual(soundRuns(project.scene).map((run) => ({ ...run, alone: true })));
  });

  it('is a problem while the narration speaks, and only with a voice', () => {
    const load = (name: string, settings: string, ...pairs: [string, string][]) => () => loadProject(alone(name, settings, ...pairs));
    const voice = 'voice: { name: af_heart }\n';
    expect(load('over', voice)).toThrow(/beat "low": the narration speaks while "\.\.\/assets\/frame-tones\.mp4" plays with sound: alone; put its play Cue after the last word and give the Beat a "hold" of 1s, or write sound: true/);
    expect(load('after', voice, LAST, ['And {clip play} it sounds again.', 'And it sounds again. {clip play}'])).not.toThrow();
    expect(load('unvoiced', '')).not.toThrow();
  });

  it('has the Bed go before it and come back after it', () => {
    const { scene, components, sound: heard, timeline } = loadProject(alone('bed', BED, LAST));
    const { plan } = heard!.bed!;
    const spans = footageSpans({ scene, components }, plan);
    expect(spans.footage).toEqual([]);
    // Both plays are near each other, so the Bed stays away between them.
    const [first, second] = soundRuns(scene);
    expect(spans.alone).toEqual([{ start: first!.time, end: second!.time + second!.duration }]);
    const bed = (options: object) => {
      const flat: Stereo = [0, 1].map(() => Float32Array.from({ length: samplesIn(timeline.duration) }, (_, i) => 0.1 * Math.sin(i / 20))) as unknown as Stereo;
      layBed(flat, plan, -26, { voiced: false, ...options });
      return (at: number) => levelIn(flat, at, at + 0.1);
    };
    const [without, laid] = [bed({}), bed({ alone: [{ start: 3, end: 4 }] })];
    expect([laid(1.8), laid(5.6)]).toEqual([without(1.8), without(5.6)]);
    expect(laid(2.5)).toBeLessThan(without(2.5) - 3);
    expect(Math.max(laid(3), laid(3.5), laid(3.9))).toBeLessThan(-100);
    expect(laid(4.5)).toBeLessThan(without(4.5) - 3);
  });

  it('does not bring the Bed back for its last chord', () => {
    const { scene, components, timeline } = loadProject(alone('ending', ''));
    const [first, second] = soundRuns(scene);
    expect(footageSpans({ scene, components }, { cadence: second!.time }).alone).toEqual([{ start: first!.time, end: timeline.duration }]);
  });
});

describe('resampling', () => {
  const tone = (hz: number, rate: number, seconds: number) => Float32Array.from({ length: rate * seconds }, (_, i) => Math.sin((2 * Math.PI * hz * i) / rate));
  it.each([[24000, 48000], [44100, 48000], [96000, 48000]])('keeps a tone the same from %i to %i Hz', (from, to) => {
    const out = resample(tone(1000, from, 0.5), from, to, to / 2);
    const wanted = tone(1000, to, 0.5);
    let worst = 0;
    for (let i = 200; i < out.length - 200; i++) worst = Math.max(worst, Math.abs(out[i]! - wanted[i]!));
    expect(worst).toBeLessThan(0.002);
  });
  it('drops what the new rate cannot hold, instead of folding it over', () => {
    const out = resample(tone(40000, 96000, 0.2), 96000, 48000, 9600);
    expect(Math.max(...out.subarray(200, 9400).map(Math.abs))).toBeLessThan(0.01);
  });
});

describe('rendering Footage with sound', () => {
  beforeAll(() => {
    const result = render(sound, 'first', 'video,clips');
    expect(result.stderr).toBe('');
    expect(result.status).toBe(0);
  }, 60_000);

  it('is heard while the video plays and silent once it freezes, in the video and in each clip', async () => {
    const [full, one, two] = await Promise.all(['sound', '01-first', '02-second'].map((name) => tonesIn(join(work, 'first', `${name}.mp4`), [500, 1000])));
    expect(full!.channels).toBe(2);
    expect(expectTones(full!.levels, 0, 0.5).heard).toBeGreaterThan(25);
    expect(expectTones(one!.levels, 0, 0.5).heard).toBeGreaterThan(12);
    expect(expectTones(two!.levels, beats[2]!.start, 0.5).heard).toBeGreaterThan(12);
  }, 60_000);

  it('gives byte-identical files on a second render', () => {
    expect(render(sound, 'second', 'video,clips').status).toBe(0);
    for (const file of ['sound.mp4', '01-first.mp4', '02-second.mp4']) expect(readFileSync(join(work, 'second', file)).equals(readFileSync(join(work, 'first', file))), file).toBe(true);
  }, 60_000);

  it('leaves the sound out by default: the file has no sound track', async () => {
    const script = edited('silent', [' sound: true,', '']);
    expect(render(script, 'silent-out', 'video').status).toBe(0);
    const input = new Input({ formats: [MP4], source: new BufferSource(readFileSync(join(work, 'silent-out/sound.mp4'))) });
    expect((await input.getTracks()).map((t) => t.type)).toEqual(['video']);
  }, 60_000);

  it.each([['plays under a voice, which stays at its own level', project.scene, UNDER_VOICE], ['keeps its own level beside a voice when it plays alone', loadProject(edited('alone-video', [' sound: true,', ' sound: alone,'])).scene, 1]])('%s', async (_, scene, share) => {
    // The voice is a 300 Hz tone over the whole of the "low" Beat.
    const rate = 24000;
    const beat = beats[1]!;
    const pcm = Int16Array.from({ length: Math.round((beat.end - beat.start) * rate) }, (_, i) => Math.round(8192 * Math.sin((2 * Math.PI * 300 * i) / rate)));
    const session = await openRenderSession('', project.files, readFileSync(join(dist, 'page.js'), 'utf8'));
    try {
      const { bytes } = await session.video(scene, { from: 0, to: project.timeline.duration, captions: false, voice: { sampleRate: rate, beats: [{ start: beat.start, end: beat.end, pcm: Buffer.from(pcm.buffer).toString('base64') }] } });
      const file = join(work, 'voiced.mp4');
      writeFileSync(file, bytes);
      const { levels } = await tonesIn(file, [500, 1000, 300]);
      expect(expectTones(levels, 0, 0.5 * share).heard).toBeGreaterThan(25);
      const spoken = levels.filter((_, i) => i * LISTEN > beat.start + 0.1 && (i + 1) * LISTEN < beat.end - 0.1).map((l) => l[2]!);
      for (const level of spoken) expect(Math.abs(level - 0.25)).toBeLessThan(0.025);
    } finally {
      await session.close();
    }
  }, 60_000);
});

describe('Footage sound in the Presentation', () => {
  interface Heard {
    /** Loudness at 500 and 1000 Hz of what the page plays, as amplitudes, a moment ago. */
    levels(): Promise<[number, number]>;
    video(): Promise<{ paused: boolean; muted: boolean; preservesPitch: boolean }>;
  }
  interface Opening {
    /** A key to press first. */
    key?: string;
    /** Called before the page is opened. */
    before?: (page: Page) => Promise<unknown>;
    /** The address to open instead of the file. */
    url?: string;
    /** The first Beat, which stands still, is there. */
    still?: boolean;
  }
  /** Opens a Presentation, steps into the first play, and lets `check` listen from when it plays. */
  async function present(file: string, check: (page: Page, heard: Heard) => Promise<void>, { key, before, url, still = true }: Opening = {}) {
    const browser = await chromium.launch();
    try {
      const page = await browser.newPage();
      await page.addInitScript(() => {
        const seen = window as unknown as { clip?: HTMLVideoElement; ear?: AnalyserNode; starts: { from: number; at: number }[] };
        seen.starts = [];
        const { start } = AudioBufferSourceNode.prototype;
        AudioBufferSourceNode.prototype.start = function (when = 0, from = 0, ...rest) {
          seen.starts.push({ from, at: performance.now() / 1000 });
          return start.call(this, when, from, ...rest);
        };
        const { play } = HTMLMediaElement.prototype;
        HTMLMediaElement.prototype.play = function () {
          if (this instanceof HTMLVideoElement) seen.clip = this;
          return play.call(this);
        };
        const connect = AudioNode.prototype.connect as (this: AudioNode, to: AudioNode) => AudioNode;
        AudioNode.prototype.connect = function (this: AudioNode, to: AudioNode) {
          if (to instanceof AudioDestinationNode && to.context instanceof AudioContext) {
            seen.ear ??= new AnalyserNode(to.context, { fftSize: 2048 });
            connect.call(this, seen.ear);
          }
          return connect.call(this, to);
        } as typeof AudioNode.prototype.connect;
      });
      await before?.(page);
      await page.goto(url ?? pathToFileURL(file).href);
      if (key !== undefined) await page.keyboard.press(key);
      // The first Beat has no animation, so it settles by itself; the next one plays the video.
      await page.keyboard.press('ArrowRight');
      if (still) {
        await page.waitForFunction(() => document.body.dataset.etokiBeat === 'still' && document.body.dataset.etokiPhase === 'settled');
        await page.keyboard.press('ArrowRight');
      }
      await page.waitForFunction(() => (window as unknown as { clip?: HTMLVideoElement }).clip?.paused === false);
      await check(page, {
        levels: () =>
          page.evaluate(() => {
            const { ear } = window as unknown as { ear?: AnalyserNode };
            if (ear === undefined) return [0, 0];
            const samples = new Float32Array(ear.fftSize);
            ear.getFloatTimeDomainData(samples);
            const tone = (freq: number) => {
              const at = (2 * Math.PI * freq) / ear.context.sampleRate;
              const [re, im] = samples.reduce(([a, b], v, i) => [a + v * Math.cos(at * i), b + v * Math.sin(at * i)] as [number, number], [0, 0] as [number, number]);
              return (2 * Math.hypot(re, im)) / samples.length;
            };
            // file-sound.ts shifts playbackRate by ±1% (CATCH_UP) to stay with the Beat clock under load,
            // which moves a 1000 Hz tone off a single 2048-sample DFT bin; check all three rates.
            return [500, 1000].map((hz) => Math.max(...[0.99, 1, 1.01].map((rate) => tone(hz * rate)))) as [number, number];
          }),
        video: () => page.evaluate(() => (({ paused, muted, preservesPitch }) => ({ paused, muted, preservesPitch }))((window as unknown as { clip: HTMLVideoElement }).clip)),
      });
    } finally {
      await browser.close();
    }
  }
  const settled = (page: Page) => page.waitForFunction(() => document.body.dataset.etokiPhase === 'settled');
  const playing = (level: number) => (at: number) => Math.abs(at - level) < level * 0.15;

  beforeAll(() => expect(render(sound, 'page', 'presentation').status).toBe(0), 60_000);

  it('is heard only while the video plays, from a video that is muted itself', async () => {
    await present(join(work, 'page/sound.html'), async (page, heard) => {
      await expect.poll(async () => (await heard.levels())[0], { interval: 30, timeout: 5000 }).toSatisfy(playing(0.5));
      // On an iPad, a video that sounds would pause the voice; and one that keeps its pitch would stop each time it catches up with the clock.
      expect(await heard.video()).toEqual({ paused: false, muted: true, preservesPitch: false });
      await settled(page);
      await expect.poll(async () => Math.max(...(await heard.levels()))).toBeLessThan(0.01);
      expect((await heard.video()).paused).toBe(true);
      await page.keyboard.press('ArrowRight');
      await expect.poll(async () => (await heard.levels())[1], { interval: 30, timeout: 5000 }).toSatisfy(playing(0.5));
    });
  }, 60_000);

  it('stops in a Pause, and goes on from there', async () => {
    await present(join(work, 'page/sound.html'), async (page, heard) => {
      await expect.poll(async () => (await heard.levels())[0], { interval: 30, timeout: 5000 }).toSatisfy(playing(0.5));
      await page.keyboard.press('Space');
      await expect.poll(async () => Math.max(...(await heard.levels()))).toBeLessThan(0.01);
      await page.keyboard.press('Space');
      await expect.poll(async () => (await heard.levels())[0], { interval: 30, timeout: 5000 }).toSatisfy(playing(0.5));
    });
  }, 60_000);

  it('is silent unless the Script asks for it', async () => {
    expect(render(edited('quiet', [' sound: true,', '']), 'quiet-out', 'presentation').status).toBe(0);
    await present(join(work, 'quiet-out/sound.html'), async (page, heard) => {
      expect(await heard.video()).toEqual({ paused: false, muted: true, preservesPitch: false });
      await settled(page);
      expect(await page.evaluate(() => 'ear' in window)).toBe(false);
    });
  }, 60_000);

  it('is as quiet under a voice as in the video, whether the voice is on or off', async () => {
    const { buildPresentation } = await import('../src/presentation/html.ts');
    const { presentationFiles } = await import('../src/render/render.ts');
    const file = join(work, 'voiced.html');
    // Not real speech: the page then goes on without it.
    writeFileSync(file, buildPresentation({ scene: project.scene, pageScript: readFileSync(join(dist, 'presentation.js'), 'utf8'), fontFaceCss: '', files: presentationFiles(project), voice: new Map([['low', new Uint8Array(4)]]) }));
    for (const key of [undefined, 'v']) {
      await present(file, async (_, heard) => {
        await expect.poll(async () => (await heard.levels())[0], { interval: 30, timeout: 5000 }).toSatisfy(playing(0.5 * UNDER_VOICE));
      }, { ...(key !== undefined ? { key } : {}) });
    }
  }, 60_000);

  it('keeps its own level beside a voice when it plays alone', async () => {
    const { buildPresentation } = await import('../src/presentation/html.ts');
    const { presentationFiles } = await import('../src/render/render.ts');
    const lone = loadProject(edited('alone-page', [' sound: true,', ' sound: alone,']));
    const file = join(work, 'alone.html');
    writeFileSync(file, buildPresentation({ scene: lone.scene, pageScript: readFileSync(join(dist, 'presentation.js'), 'utf8'), fontFaceCss: '', files: presentationFiles(lone), voice: new Map([['low', new Uint8Array(4)]]) }));
    await present(file, async (_, heard) => {
      await expect.poll(async () => (await heard.levels())[0], { interval: 30, timeout: 5000 }).toSatisfy(playing(0.5));
    });
  }, 60_000);

  it('comes from the video itself where the page may not read the file', async () => {
    const script = edited('beside');
    const settings = join(work, 'beside/etoki.yaml');
    writeFileSync(settings, `${readFileSync(settings, 'utf8')}presentation: { footage: files }\n`);
    expect(render(script, 'beside-out', 'presentation').status).toBe(0);
    await present(join(work, 'beside-out/sound.html'), async (_, heard) => {
      expect(await heard.video()).toEqual({ paused: false, muted: false, preservesPitch: true });
    });
  }, 60_000);

  it('is heard also from Footage that comes and goes within the first Beat, after one key', async () => {
    const script = edited('passing', ['    visible: true\n', ''], ['chapters:\n', '  - { id: note, component: callout, visible: true, area: { x: 0, y: 0, width: 0.4, height: 0.4 }, params: { text: Clip } }\nchapters:\n'], ["      - { id: still, duration: 1s }\n", ''], ['{clip play half}', '{clip appear 50ms} {clip play half}'], ['it sounds, then it stops.", hold: 1.5s', 'it sounds, then it stops. {clip hide 50ms}", hold: 1.5s']);
    expect(render(script, 'passing-out', 'presentation').status).toBe(0);
    await present(join(work, 'passing-out/sound.html'), async (_, heard) => {
      await expect.poll(async () => (await heard.levels())[0], { interval: 30, timeout: 5000 }).toSatisfy(playing(0.5));
    }, { still: false });
  }, 60_000);

  it('begins when it does in the file, if that is later than the video', async () => {
    expect(render(edited('late', ['frame-tones.mp4', 'frame-tones-late.mp4'], [', marks: { half: 1s }', ', marks: { half: 1.9s }'], ['stops.", hold: 1.5s', 'stops.", hold: 2.5s']), 'late-out', 'presentation').status).toBe(0);
    await present(join(work, 'late-out/sound.html'), async (page, heard) => {
      const at = () => page.evaluate(() => (window as unknown as { clip: HTMLVideoElement }).clip.currentTime);
      await expect.poll(async () => (await heard.levels())[0], { interval: 10, timeout: 5000 }).toSatisfy(playing(0.5));
      const since = await at();
      expect(since).toBeGreaterThan(0.45);
      expect(since).toBeLessThan(0.75);
    });
  }, 60_000);

  describe('beside a voice that starts late', () => {
    const file = join(work, 'waits.html');
    beforeAll(async () => {
      const { buildPresentation } = await import('../src/presentation/html.ts');
      const { presentationFiles } = await import('../src/render/render.ts');
      const waits = loadProject(edited('waits', ['Now {clip play half} it', '{clip play half} Now it']));
      writeFileSync(file, buildPresentation({ scene: waits.scene, pageScript: readFileSync(join(dist, 'presentation.js'), 'utf8'), fontFaceCss: '', files: presentationFiles(waits), voice: new Map([['low', new Uint8Array(4)]]) }));
    });
    /** Speech that stands still for 0.8 s each time it is told to play, as on a slow phone. */
    const slowVoice = (page: Page) =>
      page.addInitScript(() => {
        const [LATE, from] = [0.8, new WeakMap<HTMLMediaElement, { told: number; at: number }>()];
        const now = (el: HTMLMediaElement) => {
          const run = from.get(el);
          return run === undefined ? 0 : run.told < 0 ? run.at : run.at + Math.max(0, performance.now() / 1000 - run.told - LATE);
        };
        const own = (name: string, value: (this: HTMLMediaElement) => unknown, set?: (this: HTMLMediaElement, to: number) => void) =>
          Object.defineProperty(HTMLAudioElement.prototype, name, { configurable: true, get: value, ...(set ? { set } : {}) });
        own('currentTime', function () { return now(this); }, function (to) { from.set(this, { told: -1, at: to }); });
        own('paused', function () { return (from.get(this)?.told ?? -1) < 0; });
        own('ended', () => false);
        own('duration', () => 10);
        // Its data is no real speech.
        own('error', () => null);
        HTMLAudioElement.prototype.play = async function () { from.set(this, { told: performance.now() / 1000, at: now(this) }); };
        HTMLAudioElement.prototype.pause = function () { from.set(this, { told: -1, at: now(this) }); };
      });

    it('is heard once, from its beginning, and goes on from the same place after a Pause', async () => {
      await present(file, async (page, heard) => {
        const starts = () => page.evaluate(() => (window as unknown as { starts: { from: number; at: number }[] }).starts);
        await expect.poll(async () => (await heard.levels())[0], { interval: 30, timeout: 5000 }).toSatisfy(playing(0.5 * UNDER_VOICE));
        expect(await starts()).toHaveLength(1);
        expect((await starts())[0]!.from).toBeLessThan(0.02);
        await page.keyboard.press('Space');
        await expect.poll(async () => Math.max(...(await heard.levels()))).toBeLessThan(0.01);
        const told = await page.evaluate(() => performance.now() / 1000);
        await page.keyboard.press('Space');
        await expect.poll(async () => (await heard.levels())[0], { interval: 30, timeout: 5000 }).toSatisfy(playing(0.5 * UNDER_VOICE));
        const all = await starts();
        expect(all).toHaveLength(2);
        expect(all[1]!.at - told).toBeGreaterThan(0.75);
      }, { before: slowVoice });
    }, 60_000);
  });

  describe('from a web address, with the video in a file of its own', () => {
    const server = createServer((request, response) => {
      const path = normalize(decodeURIComponent(new URL(request.url!, 'http://localhost').pathname));
      try {
        response.end(readFileSync(join(work, 'served-out', path)));
      } catch {
        response.writeHead(404).end();
      }
    });
    let url: string;
    beforeAll(async () => {
      const script = edited('served');
      const settings = join(work, 'served/etoki.yaml');
      writeFileSync(settings, `${readFileSync(settings, 'utf8')}presentation: { footage: files }\n`);
      expect(render(script, 'served-out', 'presentation').status).toBe(0);
      await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
      url = `http://127.0.0.1:${(server.address() as AddressInfo).port}/sound.html`;
    }, 60_000);
    afterAll(() => void server.close());
    /** As Safari does. */
    const oneSession = (page: Page) => page.addInitScript(() => Object.defineProperty(navigator, 'audioSession', { value: { type: 'auto' } }));
    /** Lets the video play, but answers the page's own request for it with `answer`. */
    const answering = (page: Page, answer: (route: Route) => unknown) => page.route('**/*.mp4', (route) => (route.request().resourceType() === 'fetch' ? answer(route) : route.continue()));
    const MESSAGE = 'The sound of a video could not be loaded.';

    it('comes from the video itself until the page has read it, then beside it', async () => {
      let read = () => {};
      await present('', async (_, heard) => {
        expect(await heard.video()).toMatchObject({ paused: false, muted: false });
        read();
        await expect.poll(async () => (await heard.levels()).some(playing(0.5)), { interval: 30, timeout: 5000 }).toBe(true);
        expect((await heard.video()).muted).toBe(true);
      }, { url, before: (page) => answering(page, (route) => (read = () => void route.continue())) });
    }, 60_000);

    it('never comes from the video itself where that would silence the voice, and says so when it cannot be read', async () => {
      await present('', async (page, heard) => {
        expect(await heard.video()).toEqual({ paused: false, muted: true, preservesPitch: false });
        await expect.poll(() => page.locator('#trouble').textContent()).toContain(MESSAGE);
      }, { url, before: async (page) => { await oneSession(page); await answering(page, (route) => route.abort()); } });
    }, 60_000);

    it('is left to the video itself elsewhere when it cannot be read', async () => {
      await present('', async (page, heard) => {
        expect(await heard.video()).toEqual({ paused: false, muted: false, preservesPitch: true });
        expect(await page.locator('#trouble').textContent()).not.toContain(MESSAGE);
      }, { url, before: (page) => answering(page, (route) => route.abort()) });
    }, 60_000);
  });
});
