/**
 * Seam A for the voice: a voiced project loaded with the fake voice engine, observed
 * through its timeline (what frames, captions and the VTT are drawn from).
 */
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { loadProject } from '../src/project/load.ts';
import { ProjectError } from '../src/project/problems.ts';
import { fakeVoiceEngine } from '../src/voice/fake.ts';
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

describe('a project without a voice', () => {
  it('never opens a voice engine and keeps the reading-speed timing', async () => {
    const oneBeat = join(import.meta.dirname, 'fixtures/one-beat/scripts/one-beat.yaml');
    const { project, voice } = await loadVoicedProject(oneBeat, { openEngine: async () => expect.fail('opened a voice engine') });
    expect(voice).toBeUndefined();
    expect(project.timeline).toEqual(loadProject(oneBeat).timeline);
  });
});
