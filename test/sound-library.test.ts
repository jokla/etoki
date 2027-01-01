/** Where recorded sounds come from, and that nothing else gets in. */
import { mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { COLLECTIONS, ensureLibrary, recordingFiles } from '../src/sound/library.ts';
import { RECORDINGS } from '../src/sound/recordings.ts';
import { decodeRecording } from '../src/sound/recording.ts';
import { highest, toDb, truePeaks } from '../src/sound/dsp.ts';
import { EFFECTS, EffectSounds, hasEffect, heardFor, loudnessWhileHeard } from '../src/sound/effects.ts';
import { SOUND_EFFECTS } from '../src/sound/names.ts';

const work = mkdtempSync(join(tmpdir(), 'etoki-sound-library-'));
afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  rmSync(work, { recursive: true, force: true });
});
const sets = Object.keys(RECORDINGS) as (keyof typeof RECORDINGS)[];

describe('recorded instruments', () => {
  it('are CC0 or MIT, from a pinned revision or a checked file', () => {
    expect(new Set(Object.values(COLLECTIONS).map((c) => c.licence))).toEqual(new Set(['CC0-1.0', 'MIT']));
    for (const set of sets) {
      for (const { url, sha256, bytes, name } of recordingFiles(set)) {
        expect(sha256).toMatch(/^[0-9a-f]{64}$/);
        expect(bytes).toBeGreaterThan(1000);
        expect(url).toMatch(/^https:\/\/(raw\.githubusercontent\.com\/[^/]+\/[^/]+\/[0-9a-f]{40}\/|ftp\.osuosl\.org\/pub\/musescore\/)/);
        expect(name).not.toContain('..');
      }
    }
  });

  it('never come from a collection whose licence rules it out', () => {
    // GPL, CC BY-NC, or of unclear origin: ADR 0019.
    const banned = /general.?user|salamander|\bydp\b|freepats|drum.?gizmo/i;
    const all = sets.flatMap(recordingFiles).map((f) => `${f.name} ${f.url}`).concat(Object.values(COLLECTIONS).map((c) => `${c.title} ${c.by} ${c.home}`));
    expect(all.filter((text) => banned.test(text))).toEqual([]);
  });

  it('are not downloaded into a folder that the user names, but asked for', async () => {
    vi.stubEnv('ETOKI_SOUND_FILES', join(work, 'mine'));
    vi.stubGlobal('fetch', () => expect.fail('no download'));
    await expect(ensureLibrary(['horn'])).rejects.toThrow(/ETOKI_SOUND_FILES.*etoki setup/s);
    // A Score without recordings needs nothing.
    await expect(ensureLibrary([])).resolves.toBeDefined();
  });

  describe('whose download has trouble', () => {
    /** Answers one after the other, the last one again and again; how often it was asked, and what came of it. */
    const ask = async (...answers: ((stop: AbortSignal) => Response | Promise<Response>)[]) => {
      vi.useFakeTimers();
      try {
        let asked = 0;
        vi.stubEnv('XDG_CACHE_HOME', join(work, 'none'));
        vi.stubGlobal('fetch', async (_: string, { signal }: { signal: AbortSignal }) => answers[Math.min(asked++, answers.length - 1)]!(signal));
        const result = ensureLibrary(['midi']).then(() => 'ready', (error: Error) => error.message);
        await vi.advanceTimersByTimeAsync(200_000);
        return { asked, message: await result };
      } finally {
        vi.useRealTimers();
      }
    };
    const wrong = () => new Response('something else');

    it('are asked for again when that may help, three times at most', async () => {
      const busy = () => new Response('', { status: 503 });
      const lost = () => Promise.reject(new TypeError('fetch failed'));
      expect(await ask(busy)).toMatchObject({ asked: 3, message: expect.stringMatching(/HTTP 503.*etoki setup/s) });
      // The third answer is taken: it is only not the right file.
      expect(await ask(lost, busy, wrong)).toMatchObject({ asked: 3, message: expect.stringContaining('not the file that Etoki expects') });
      expect((await ask(() => new Response('', { status: 404 }))).asked).toBe(1);
      expect((await ask(wrong)).asked).toBe(1);
    });

    it('are given up when nothing comes any more, not when they are slow', async () => {
      const never = (stop: AbortSignal) => new Promise<Response>((_, reject) => stop.addEventListener('abort', () => reject(stop.reason as Error)));
      expect(await ask(never)).toMatchObject({ asked: 3, message: expect.stringContaining('nothing came for 30 s') });
      const slow = () => new Response(new ReadableStream<Uint8Array>({
        async start(controller) {
          for (let i = 0; i < 5; i++) {
            await new Promise((resolve) => setTimeout(resolve, 20_000));
            controller.enqueue(new Uint8Array(10));
          }
          controller.close();
        },
      }));
      expect(await ask(slow)).toMatchObject({ asked: 1, message: expect.stringContaining('not the file that Etoki expects') });
    });
  });

  it('are refused when they are not the file that was checked', async () => {
    vi.stubEnv('XDG_CACHE_HOME', work);
    vi.stubGlobal('fetch', async () => new Response('something else'));
    await expect(ensureLibrary(['midi'])).rejects.toThrow(/not the file that Etoki expects/);
    vi.stubGlobal('fetch', async () => new Response('', { status: 404 }));
    await expect(ensureLibrary(['midi'])).rejects.toThrow(/HTTP 404.*etoki setup/s);
    // And one that was changed on the disk.
    const [file] = recordingFiles('midi');
    const there = join(work, 'etoki/sound', file!.name);
    mkdirSync(dirname(there), { recursive: true });
    writeFileSync(there, 'changed');
    const library = await ensureLibrary(['midi']);
    expect(() => library.read(file!)).toThrow(/delete it/);
  });
});

describe('Sound effects', () => {
  it.each(['sfz', 'modal'] as const)('of the engine %s are at -21 LUFS while they are heard, a very short one up to 6 dB louder, with room above', (engine) => {
    const sounds = new EffectSounds(engine, decodeRecording);
    for (const name of SOUND_EFFECTS.filter((n) => hasEffect(engine, n))) {
      const sound = sounds.get(name);
      const peak = sound.reduce((most, side) => side.reduce((m, x) => Math.max(m, Math.abs(x)), most), 0);
      expect(toDb(highest(truePeaks(sound))), name).toBeLessThanOrEqual(-4);
      const loud = loudnessWhileHeard(sound, peak);
      expect(loud, name).toBeGreaterThan(-24);
      expect(loud, name).toBeLessThan(heardFor(sound) > 0.3 ? -18 : -14);
      // What people do takes its time, and a Cue can say how long.
      expect(sound[0].length / 48000, name).toBeLessThan(name === 'typing' || name === 'ring' ? 8 : 1.3);
    }
  });

  it('are in the package except the one that is always calculated', () => {
    for (const name of SOUND_EFFECTS) {
      const read = () => readFileSync(join(import.meta.dirname, `../src/sound/effects/${name}.wav`));
      if (EFFECTS[name].always) expect(read).toThrow();
      else expect(decodeRecording(read())[0].length).toBeGreaterThan(1000);
    }
  });
});
