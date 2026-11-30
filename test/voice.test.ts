/**
 * Seam A for the voice: a voiced project loaded with the fake voice engine, observed
 * through its timeline (what frames, captions and the VTT are drawn from).
 */
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
import { loadProject } from '../src/project/load.ts';
import { ProjectError } from '../src/project/problems.ts';
import { fakeVoiceEngine } from '../src/voice/fake.ts';
import { headTtsEngineName } from '../src/voice/headtts.ts';
import { loadVoicedProject } from '../src/voice/project.ts';

const voicedOneBeat = join(import.meta.dirname, 'fixtures/voiced-one-beat/scripts/voiced-one-beat.yaml');

// "A {note appear} callout appears on cue." as a voice might say it: seconds from the start of the speech.
const spoken = [
  { start: 0.12, end: 0.2 },
  { start: 0.31, end: 0.9 }, // runs past the next word's start
  { start: 0.84, end: 1.3 }, // runs past the next word's start
  { start: 1.27, end: 1.4 },
  { start: 1.43, end: 1.82 },
];

describe('a voiced project', () => {
  it('fires a Cue at its word’s voiced start', async () => {
    const { project } = await loadVoicedProject(voicedOneBeat, { openEngine: async () => fakeVoiceEngine({ timings: () => spoken }) });
    const beat = project.timeline.chapters[0]!.beats[0]!;
    expect(beat.cues).toEqual([{ target: 'note', action: 'appear', args: [], time: 0.31, beatId: 'hello' }]);
  });

  it('ends each word no later than the next word starts', async () => {
    const { project } = await loadVoicedProject(voicedOneBeat, { openEngine: async () => fakeVoiceEngine({ timings: () => spoken }) });
    expect(project.timeline.chapters[0]!.beats[0]!.words).toEqual([
      { text: 'A', start: 0.12, end: 0.2 },
      { text: 'callout', start: 0.31, end: 0.84 },
      { text: 'appears', start: 0.84, end: 1.27 },
      { text: 'on', start: 1.27, end: 1.4 },
      { text: 'cue.', start: 1.43, end: 1.82 },
    ]);
  });

  it('lasts as long as its speech plus its hold', async () => {
    const { project } = await loadVoicedProject(voicedOneBeat, { openEngine: async () => fakeVoiceEngine({ timings: () => spoken }) });
    const beat = project.timeline.chapters[0]!.beats[0]!;
    // The last word ends at 1.82 s; the Script's hold is 1 s.
    expect(beat).toMatchObject({ start: 0, narrationEnd: 1.82, end: 2.82 });
    expect(project.timeline.duration).toBe(2.82);
  });

  it('ends a last word the engine gives no end at the end of its speech, trailing silence trimmed', async () => {
    const lastOpen = spoken.map((w, i) => (i === spoken.length - 1 ? { start: w.start, end: null } : w));
    // The fake sounds a word without an end until 0.4 s after its start, then 0.5 s of silence.
    const engine = fakeVoiceEngine({ timings: () => lastOpen, trailingSilence: 0.5 });
    const { project } = await loadVoicedProject(voicedOneBeat, { openEngine: async () => engine });
    const beat = project.timeline.chapters[0]!.beats[0]!;
    expect(beat.words.at(-1)).toEqual({ text: 'cue.', start: 1.43, end: 1.83 });
    expect(beat.end).toBe(2.83);
  });

  it('reports the Beat when the engine returns a different number of words than Etoki counted', async () => {
    const engine = fakeVoiceEngine({ timings: () => spoken.slice(0, 4) });
    const loading = loadVoicedProject(voicedOneBeat, { openEngine: async () => engine });
    await expect(loading).rejects.toThrow(ProjectError);
    await expect(loading).rejects.toThrow(/beat "hello": the voice spoke 4 words where the narration has 5/);
  });

  it('sends the engine the Beat’s words, without Cues, with the voice settings', async () => {
    const engine = fakeVoiceEngine();
    await loadVoicedProject(voicedOneBeat, { openEngine: async () => engine });
    expect(engine.requests).toEqual([{ words: ['A', 'callout', 'appears', 'on', 'cue.'], voice: 'af_heart', speed: 1 }]);
  });
});

describe('pronunciations', () => {
  const work = mkdtempSync(join(tmpdir(), 'etoki-voice-pronounce-'));
  afterAll(() => rmSync(work, { recursive: true, force: true }));
  let counter = 0;

  /** A temporary voiced project whose Beats say `first` and `second`, with `pronounce` as YAML lines. */
  function project(pronounce: string[], first = 'Run kubectl, then MP4 {note appear} plays.', second = 'Nothing special here.') {
    const root = join(work, `p${counter++}`);
    mkdirSync(join(root, 'scripts'), { recursive: true });
    const write = (lines: string[]) =>
      writeFileSync(join(root, 'etoki.yaml'), ['etoki: 1', 'voice:', '  pronounce:', ...lines.map((l) => `    ${l}`), ''].join('\n'));
    write(pronounce);
    const script = join(root, 'scripts/s.yaml');
    writeFileSync(
      script,
      ['etoki: 1', 'title: T', 'stage:', '  - id: note', '    component: callout', '    params:', '      text: x', 'chapters:', '  - id: c', '    beats:', '      - id: a', `        say: ${JSON.stringify(first)}`, '      - id: b', `        say: ${JSON.stringify(second)}`, ''].join('\n'),
    );
    return { root, script, write };
  }

  async function load(script: string) {
    const fake = fakeVoiceEngine();
    const loaded = await loadVoicedProject(script, { openEngine: async () => fake, engineName: 'fake' });
    return { ...loaded, requests: fake.requests };
  }

  it('keeps one timing and the written word, with its punctuation, in the timeline', async () => {
    const { script } = project(['kubectl: cube control', 'MP4: /ɛm pˈi fˈɔɹ/']);
    const { project: loaded } = await load(script);
    const beat = loaded.timeline.chapters[0]!.beats[0]!;
    expect(beat.words.map((w) => w.text)).toEqual(['Run', 'kubectl,', 'then', 'MP4', 'plays.']);
    expect(beat.cues).toHaveLength(1);
  });

  it('asks the engine to say the pronunciation for the written word, matching case-sensitively past punctuation', async () => {
    const { script } = project(['kubectl: cube control', 'MP4: /ɛm pˈi fˈɔɹ/', 'plays: nope']);
    const { requests } = await load(script);
    expect(requests[0]).toMatchObject({ words: ['Run', 'kubectl,', 'then', 'MP4', 'plays.'], pronounce: { kubectl: 'cube control', MP4: '/ɛm pˈi fˈɔɹ/', plays: 'nope' } });
    const { script: s2 } = project(['Kubectl: x', 'mp4: y']);
    expect((await load(s2)).requests[0]!.pronounce).toBeUndefined();
  });

  it('sends a Beat only the pronunciations its words use, and accepts entries no Script uses', async () => {
    const { script } = project(['kubectl: cube control', 'unused: whatever']);
    const { requests } = await load(script);
    expect(requests[0]!.pronounce).toEqual({ kubectl: 'cube control' });
    expect(requests[1]!.pronounce).toBeUndefined();
  });

  it('speaks again only the Beats that use a changed pronunciation', async () => {
    const { script, write } = project(['kubectl: cube control']);
    await load(script);
    write(['kubectl: cube cuddle']);
    const after = await load(script);
    expect(after.requests.map((r) => r.words[1])).toEqual(['kubectl,']);
    expect(after.voice).toMatchObject({ spoken: 1, cached: 1 });
    write(['kubectl: cube cuddle', 'unused: x']);
    expect((await load(script)).requests).toEqual([]);
  });
});

describe('the speech cache', () => {
  const work = mkdtempSync(join(tmpdir(), 'etoki-voice-cache-'));
  afterAll(() => rmSync(work, { recursive: true, force: true }));
  let counter = 0;

  /** A temporary voiced project with two Beats; returns its Script path and a way to rewrite it. */
  function twoBeatProject() {
    const root = join(work, `p${counter++}`);
    mkdirSync(join(root, 'scripts'), { recursive: true });
    const script = join(root, 'scripts/s.yaml');
    const write = (o: { voice?: string; first?: string; second?: string; text?: string } = {}) => {
      writeFileSync(join(root, 'etoki.yaml'), `etoki: 1\nvoice: ${o.voice ?? '{}'}\n`);
      writeFileSync(
        script,
        [
          'etoki: 1',
          'title: Two Voiced Beats',
          'stage:',
          '  - id: note',
          '    component: callout',
          '    params:',
          `      text: ${o.text ?? 'A note.'}`,
          'chapters:',
          '  - id: intro',
          '    beats:',
          '      - id: first',
          `        say: ${o.first ?? 'A {note appear} callout appears.'}`,
          '      - id: second',
          `        say: ${o.second ?? 'Then it stays.'}`,
          '',
        ].join('\n'),
      );
    };
    write();
    return { root, script, write };
  }

  /** Load with a fresh fake engine named `engine`; returns what it was asked to speak. */
  async function load(script: string, engine = 'fake') {
    const fake = fakeVoiceEngine();
    const { project, voice } = await loadVoicedProject(script, { openEngine: async () => fake, engineName: engine });
    return { project, voice: voice!, spokenWords: fake.requests.map((r) => r.words.join(' ')) };
  }

  it('speaks every Beat once, then takes them all from the cache, with the same timeline', async () => {
    const { script } = twoBeatProject();
    const first = await load(script);
    expect(first.spokenWords).toEqual(['A callout appears.', 'Then it stays.']);
    expect(first.voice).toMatchObject({ spoken: 2, cached: 0 });
    const second = await load(script);
    expect(second.spokenWords).toEqual([]);
    expect(second.voice).toMatchObject({ spoken: 0, cached: 2 });
    expect(second.project.timeline).toEqual(first.project.timeline);
    expect([...second.voice.beats.values()]).toEqual([...first.voice.beats.values()]);
  });

  it('keeps the cache in the project, in .etoki/voice', async () => {
    const { root, script } = twoBeatProject();
    await load(script);
    expect(existsSync(join(root, '.etoki/voice'))).toBe(true);
    expect(readdirSync(join(root, '.etoki/voice')).length).toBeGreaterThan(0);
  });

  it('hits the cache for every Beat after a visual-only edit', async () => {
    const { script, write } = twoBeatProject();
    await load(script);
    write({ text: 'Another note.', first: 'A callout {note appear +0.2s} appears.' });
    expect((await load(script)).spokenWords).toEqual([]);
  });

  it('speaks only the Beat whose narration changed', async () => {
    const { script, write } = twoBeatProject();
    await load(script);
    write({ second: 'Then it goes.' });
    const after = await load(script);
    expect(after.spokenWords).toEqual(['Then it goes.']);
    expect(after.voice).toMatchObject({ spoken: 1, cached: 1 });
  });

  it('speaks every Beat again for another voice, speed or engine', async () => {
    const { script, write } = twoBeatProject();
    await load(script);
    write({ voice: '{ name: am_adam }' });
    expect((await load(script)).spokenWords).toHaveLength(2);
    write({ voice: '{ name: am_adam, speed: 1.2 }' });
    expect((await load(script)).spokenWords).toHaveLength(2);
    expect((await load(script, 'fake 2')).spokenWords).toHaveLength(2);
    expect((await load(script, 'fake 2')).spokenWords).toHaveLength(0);
  });

  it('records the voice as the timing source', async () => {
    const { script } = twoBeatProject();
    const { project } = await load(script);
    expect(project.timeline.timing).toEqual({ source: 'voice', name: 'af_heart', speed: 1, engine: 'fake' });
  });
});

describe('checking a voiced project', () => {
  const work = mkdtempSync(join(tmpdir(), 'etoki-voice-check-'));
  afterAll(() => rmSync(work, { recursive: true, force: true }));

  it('reports a Cue that fits the reading-speed estimate but falls outside the voiced Beat, naming the Cue', async () => {
    const root = join(work, 'slow-reading');
    mkdirSync(join(root, 'scripts'), { recursive: true });
    const script = join(root, 'scripts/s.yaml');
    writeFileSync(
      script,
      [
        'etoki: 1',
        'title: Slow Reading',
        'stage:',
        '  - id: note',
        '    component: callout',
        '    params:',
        '      text: A note.',
        'timing:',
        '  wordsPerMinute: 60',
        '  hold: 1s',
        'chapters:',
        '  - id: intro',
        '    beats:',
        '      - id: hello',
        '        say: A {note appear +3s} callout appears on cue.',
        '',
      ].join('\n'),
    );
    // Read at 60 words a minute, the Beat lasts over 5 s: the Cue fits.
    writeFileSync(join(root, 'etoki.yaml'), 'etoki: 1\n');
    expect(loadProject(script).timeline.chapters[0]!.beats[0]!.cues).toHaveLength(1);
    // The fake voice says the five words in 2.5 s, so the Beat lasts 3.5 s and the Cue (3.6 s) falls outside.
    writeFileSync(join(root, 'etoki.yaml'), 'etoki: 1\nvoice: {}\n');
    const loading = loadVoicedProject(script, { openEngine: async () => fakeVoiceEngine() });
    await expect(loading).rejects.toThrow(ProjectError);
    await expect(loading).rejects.toThrow(/Cue \{note appear \+3s\} would fire at 3\.60s, outside the Beat \(0–3\.50s\)/);
  });
});

describe('a project without a voice', () => {
  it('records the reading speed as the timing source', () => {
    const oneBeat = join(import.meta.dirname, 'fixtures/one-beat/scripts/one-beat.yaml');
    expect(loadProject(oneBeat).timeline.timing).toEqual({ source: 'reading-speed', wordsPerMinute: expect.any(Number) });
  });

  it('never opens a voice engine and keeps the reading-speed timing', async () => {
    const oneBeat = join(import.meta.dirname, 'fixtures/one-beat/scripts/one-beat.yaml');
    const { project, voice } = await loadVoicedProject(oneBeat, { openEngine: async () => expect.fail('opened a voice engine') });
    expect(voice).toBeUndefined();
    expect(project.timeline).toEqual(loadProject(oneBeat).timeline);
  });
});

describe('the real engine’s name, part of every speech cache key', () => {
  it('names the transformers.js and ONNX Runtime versions, so upgrading either speaks again', () => {
    const version = (pkg: string) => JSON.parse(readFileSync(join(import.meta.dirname, '../node_modules', pkg, 'package.json'), 'utf8')).version as string;
    const name = headTtsEngineName();
    expect(name).toContain(`transformers.js ${version('@huggingface/transformers')}`);
    expect(name).toContain(`onnxruntime-web ${version('onnxruntime-web')}`);
  });
});
