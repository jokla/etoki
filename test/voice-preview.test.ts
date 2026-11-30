/**
 * `etoki preview` of a voiced project: a real server and render browser, with the fake
 * voice engine (so the Kokoro model is not needed), observed through the served page and
 * the preview's log.
 */
import { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { startPreview, type Preview } from '../src/preview/server.ts';
import { fakeVoiceEngine } from '../src/voice/fake.ts';

const repo = join(import.meta.dirname, '..');
const work = mkdtempSync(join(tmpdir(), 'etoki-voice-preview-'));
const project = join(work, 'project');
const script = join(project, 'scripts/voiced-commands.yaml');
const engine = fakeVoiceEngine();
const engineCalls = { opened: 0, closed: 0 };
const log: string[] = [];
let preview: Preview | undefined;

beforeAll(async () => {
  cpSync(join(import.meta.dirname, 'fixtures/voiced-commands'), project, { recursive: true });
  preview = await startPreview(script, {
    pageScript: readFileSync(join(repo, 'dist/presentation.js'), 'utf8'),
    renderPageScript: readFileSync(join(repo, 'dist/page.js'), 'utf8'),
    port: 0,
    log: (line) => log.push(line),
    voice: {
      openEngine: async () => {
        engineCalls.opened++;
        return { ...engine, close: async () => void engineCalls.closed++ };
      },
      engineName: 'fake',
    },
  });
}, 60_000);

afterAll(async () => {
  await preview?.close();
  rmSync(work, { recursive: true, force: true });
});

const get = async (path = '') => (await fetch(`${preview!.url}${path}`)).text();

/** The data the served Presentation plays: its Scene and, when voiced, each Beat's speech. */
function presentationData(html: string): { scene: { timeline: { chapters: { beats: { id: string; end: number }[] }[] } }; voice?: Record<string, string> } {
  const json = /<script type="application\/json" id="etoki-data">([\s\S]*?)<\/script>/.exec(html);
  expect(json, 'no Presentation data in the page').not.toBeNull();
  return JSON.parse(json![1]!);
}

describe('etoki preview of a voiced project', () => {
  it('plays the voice, on the voiced timeline', async () => {
    const html = await get();
    expect(html).not.toContain('data-etoki-problems'); // read at the Script's fast reading speed, its first Cue would not fit
    const data = presentationData(html);
    expect(Object.keys(data.voice ?? {})).toEqual(['build', 'rest']);
    // The fake voice ends the eight words of "build" at 4 s; the hold is 0.5 s.
    expect(data.scene.timeline.chapters[0]!.beats[0]).toMatchObject({ id: 'build', end: 4.5 });
    expect(log.filter((l) => l.startsWith('Spoke'))).toEqual([expect.stringMatching(/^Spoke 2 Beats with af_heart, 0 from the cache, in [\d.]+ s$/)]);
  }, 60_000);

  it('does not reload the page when it writes the speech cache', async () => {
    const before = await get('__etoki/version');
    writeFileSync(script, `${readFileSync(script, 'utf8')}\n# touched\n`);
    const touched = await get('__etoki/version');
    expect(touched).not.toBe(before);
    await get();
    expect(await get('__etoki/version')).toBe(touched);
  }, 60_000);

  it('speaks only the edited Beat after a narration edit', async () => {
    engine.requests.length = 0;
    writeFileSync(script, readFileSync(script, 'utf8').replace('And the note stays on the stage.', 'And the note stays right there.'));
    const data = presentationData(await get());
    expect(engine.requests.map((r) => r.words.join(' '))).toEqual(['And the note stays right there.']);
    expect(log.at(-1)).toMatch(/^Spoke 1 Beat with af_heart, 1 from the cache, in [\d.]+ s$/);
    expect(Object.keys(data.voice ?? {})).toEqual(['build', 'rest']);
  }, 60_000);

  it('keeps one voice engine open across edits, and closes it with the preview', async () => {
    expect(engineCalls).toEqual({ opened: 1, closed: 0 });
    await preview!.close();
    preview = undefined;
    expect(engineCalls).toEqual({ opened: 1, closed: 1 });
  }, 60_000);
});
