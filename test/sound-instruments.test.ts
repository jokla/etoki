/** What plays the notes of a Bed: conditioned recordings and the General MIDI synthesizer. Also the Director's guide, and the notices of what is shipped. */
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { BasicSoundBank } from 'spessasynth_core';
import { describe, expect, it } from 'vitest';
import { compose } from '../src/sound/compose.ts';
import type { Stereo } from '../src/sound/dsp.ts';
import { recordingFiles } from '../src/sound/library.ts';
import { lintBed } from '../src/sound/lint.ts';
import { midiTracks, writeMidi } from '../src/sound/midi.ts';
import { SOUND_EFFECTS } from '../src/sound/names.ts';
import type { BedPlan } from '../src/sound/plan.ts';
import { readScore } from '../src/sound/project.ts';
import { recordingsFor, starterScores } from '../src/sound/score.ts';
import { playMidi, readBank } from '../src/sound/soundfont.ts';
import { condition, namedNote } from '../src/sound/sampler.ts';
import { DOWNLOADED, SHIPPED } from '../src/sound/sources.ts';

const root = join(import.meta.dirname, '..');
const peak = (side: Float32Array) => side.reduce((most, x) => Math.max(most, Math.abs(x)), 0);

describe('a recording', () => {
  const tone = (gain: number, sign: number): Stereo => [0, 1].map((side) => Float32Array.from({ length: 4800 }, (_, i) => gain * (side === 1 ? sign : 1) * Math.sin(i / 20))) as unknown as Stereo;

  it('whose sides are opposite is turned round, so that it does not cancel out on one speaker', () => {
    const [left, right] = condition(tone(0.2, -1));
    expect(right).toEqual(left);
    const [l, r] = condition(tone(0.2, 1));
    expect(r).toEqual(l);
  });

  it('has the same peak whatever its velocity layer was recorded at', () => {
    expect(peak(condition(tone(0.05, 1))[0])).toBeCloseTo(peak(condition(tone(0.9, 1))[0]), 5);
  });

  it('gives its note by its name', () => {
    expect(namedNote('vsco2/Player_dyn1_rr1_C4.wav')).toBe(60);
    expect(namedNote('x/Vibes_F#3_v1.wav')).toBe(54);
    expect(namedNote('x/kick.wav')).toBeUndefined();
  });
});

const guide = readFileSync(join(root, '.claude/skills/director/composing.md'), 'utf8');
const plan: BedPlan = {
  speech: [{ start: 0.2, end: 40 }], pauses: [], silences: [], dense: [{ start: 20, end: 26 }],
  reveals: [], last: 32, moods: [{ id: 'a', start: 0, end: 16, mood: 'calm' }, { id: 'b', start: 16, end: 32, mood: 'bright' }, { id: 'c', start: 32, end: 41, mood: 'resolve' }],
  lastWord: 40, cadence: 40.25, fadeStart: 42.25, silent: 43.75, end: 44.15,
};

describe("the Director's guide to composing", () => {
  const problems: string[] = [];
  const score = readScore(/```yaml\n(etoki-score: 1[\s\S]*?)```/.exec(guide)![1]!, 'composing.md', problems);

  it('has a Score that is right, and in which nothing is found', () => {
    expect(problems).toEqual([]);
    expect(lintBed(score!, compose(score!, plan), plan)).toEqual({ problems: [], advice: [] });
  });

  it('says what each starter downloads', () => {
    const rows = [...guide.matchAll(/^\| `([a-z-]+)` \|.*\| (none|\d+ MB) \|$/gm)];
    expect(rows).toHaveLength(starterScores().length);
    for (const [, name, said] of rows) {
      const starter = readScore(readFileSync(join(root, `src/sound/scores/${name}.yaml`), 'utf8'), name!, [])!;
      const bytes = recordingsFor(starter).flatMap(recordingFiles).reduce((sum, f) => sum + f.bytes, 0);
      expect(bytes === 0 ? 'none' : `${Math.round(bytes / 1e6)} MB`, name).toBe(said);
    }
  });
});

describe('the General MIDI synthesizer', () => {
  it('begins at the start of the file and plays the same samples each time', async () => {
    // The synthesizer's own small bank: the real one is a download.
    const bank = readBank(new Uint8Array(BasicSoundBank.getSampleSoundBankFile()));
    const instruments = [{ id: 'a', sound: 'midi', program: 0, pan: 0 }];
    const midi = writeMidi(120, 4, midiTracks(instruments), { notes: [{ instrument: 'a', pitch: 69, velocity: 90, start: 0.5, end: 1 }], controls: [] } as never);
    const [first, second] = [await playMidi(midi, bank, 72000), await playMidi(midi, bank, 72000)];
    expect(peak(first[0].subarray(0, 23900))).toBeLessThan(1e-4);
    expect(peak(first[0].subarray(24000, 48000))).toBeGreaterThan(0.001);
    expect(Buffer.from(first[0].buffer).equals(Buffer.from(second[0].buffer))).toBe(true);
    expect(Buffer.from(first[1].buffer).equals(Buffer.from(second[1].buffer))).toBe(true);
  });
});

describe('the notices', () => {
  const notices = readFileSync(join(root, 'dist/THIRD-PARTY-NOTICES.md'), 'utf8');

  it('name every recording in the package and every collection that is downloaded, with their licences', () => {
    for (const name of SOUND_EFFECTS) expect(SHIPPED.some((s) => s.file === `effects/${name}.wav`), name).toBe(existsSync(join(root, `src/sound/effects/${name}.wav`)));
    for (const { title, home, licence } of [...SHIPPED, ...DOWNLOADED]) {
      expect(licence).toMatch(/^(CC0-1\.0|MIT)/);
      expect(notices).toContain(title);
      expect(notices).toContain(home);
    }
    expect(notices).toContain('CC0 1.0 Universal');
    expect(notices).toContain('Frank Wen');
    expect(notices).toMatch(/^## spessasynth_core 4\.4\.16$/m);
    expect(notices).toMatch(/^## stb-vorbis /m);
  });
});
