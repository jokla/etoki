/** Sounds and Scores that a project or its Plugins bring: found by name, played as they are, and in the place of Etoki's when asked. */
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
import { loadProject } from '../src/project/load.ts';
import { directorNotes } from '../src/project/notes.ts';
import { samplesIn, silence, type Stereo } from '../src/sound/dsp.ts';
import { EffectSounds, loudnessWhileHeard } from '../src/sound/effects.ts';
import { soundFiles } from '../src/sound/files.ts';
import { recordingsWanted } from '../src/sound/project.ts';
import { decodeRecording, encodeWav } from '../src/sound/recording.ts';
import { problemsOf, writeProject } from './support/project.ts';

const work = mkdtempSync(join(tmpdir(), 'etoki-own-sounds-'));
afterAll(() => rmSync(work, { recursive: true, force: true }));

/** A tone that begins after `wait` seconds of silence. */
function tone(wait = 0, hertz = 440, level = 0.05): Uint8Array {
  const sound = silence(samplesIn(wait + 0.5));
  for (const side of sound) for (let i = samplesIn(wait); i < side.length; i++) side[i] = level * Math.cos((2 * Math.PI * hertz * i) / 48000);
  return encodeWav(sound);
}

const script = (cue: string, text = 'component: callout, params: { text: First }', id = 'a') => `
etoki: 1
title: Own sounds
stage:
  - { id: ${id}, area: { height: 0.5 }, ${text} }
chapters:
  - id: one
    beats:
      - { id: first, say: "Here is {${id} appear} ${cue} the first of all of our notes." }
`;
let count = 0;
type Files = Record<string, string | Uint8Array>;
const project = (settings: string, cue: string, files: Files = {}) => writeProject(join(work, String(++count)), { script: script(cue), settings, files });
const ON = 'sound: { effects: {} }';

function plugin(name: string, files: Files): string {
  const folder = join(work, `plugin-${++count}`);
  const all: Files = { 'package.json': JSON.stringify({ name: `etoki-plugin-${name}`, etoki: {} }), 'plugin.ts': `import { definePlugin } from 'etoki';\nexport default definePlugin({ name: '${name}' });\n`, 'DIRECTOR.md': `# ${name}\n`, ...files };
  for (const [file, text] of Object.entries(all)) {
    mkdirSync(dirname(join(folder, file)), { recursive: true });
    writeFileSync(join(folder, file), text);
  }
  return folder;
}
const placed = (path: string) => loadProject(path).sound!.effects.map((e) => e.effect);
const shown = (path: string) => Object.fromEntries([...loadProject(path).sound!.files].map(([name, f]) => [name, f.shown]));
const SCORE = 'etoki-score: 1\nname: dawn\ndescription: One pad.\nbpm: 100\nkey: D major\ninstruments:\n  - { id: pad, sound: analog-pad, role: pad }\nsections:\n  all: { moods: [calm, curious, tense, bright, resolve], bars: 2, chords: [D, G], tracks: { pad: { pattern: sustained-chords, octave: 3 } } }\ncadence: { chords: [G, D], decaySeconds: 3 }\n';

describe('a sound of the project', () => {
  it('is named by its file, and begins on its Cue', () => {
    const { sound, timeline } = loadProject(project(ON, '{sound door-bell}', { 'sounds/door-bell.wav': tone() }));
    const cue = timeline.chapters[0]!.beats[0]!.cues[0]!;
    expect(sound!.effects).toEqual([{ effect: 'door-bell', beatId: 'first', time: cue.time, semitones: 0 }]);
    const plan = JSON.parse(soundFiles(sound!).get('sound/audio-plan.json') as string);
    expect(plan.effects.files).toEqual({ 'door-bell': 'sounds/door-bell.wav' });
  });

  it('is heard at once and as loud as the others, whatever the file has at its start, and its pitch stays', () => {
    const file = join(work, 'late.wav');
    writeFileSync(file, tone(0.4));
    const played: Stereo = new EffectSounds('modal', decodeRecording, new Map([['late', { file, shown: 'late.wav' }]])).get('late');
    const most = Math.max(...played[0].map(Math.abs));
    expect(played[0].findIndex((x) => Math.abs(x) > most / 4)).toBeLessThan(samplesIn(0.005));
    expect(played[0].length).toBeCloseTo(samplesIn(0.502), -1);
    expect(loudnessWhileHeard(played, most)).toBeCloseTo(-21, 0);
    const turns = played[0].reduce((n, x, i, all) => n + (i > 0 && all[i - 1]! < 0 && x >= 0 ? 1 : 0), 0);
    expect(Math.abs(turns - 220)).toBeLessThanOrEqual(2);
  });

  it('is as loud as the others when its two sides are opposite, and cannot be used when it is only a click of a few samples', () => {
    const wave = decodeRecording(tone(0, 440, 0.3))[0];
    const play = (left: Float32Array, right: Float32Array): Stereo => {
      const file = join(work, `sides-${++count}.wav`);
      writeFileSync(file, encodeWav([left, right]));
      return new EffectSounds('sfz', decodeRecording, new Map([['x', { file, shown: 'x' }]])).get('x');
    };
    const loud = (sound: Stereo) => loudnessWhileHeard(sound, Math.max(...sound[0].map(Math.abs)));
    const [same, opposite] = [play(wave, wave), play(wave, wave.map((x) => -x))];
    expect(opposite.every((side) => side.every(Number.isFinite))).toBe(true);
    expect(loud(opposite)).toBeCloseTo(loud(same), 1);
    expect(() => play(new Float32Array([0.5, 0.5]), new Float32Array([0.5, 0.5]))).toThrow(/nothing to hear/);
  });

  it('takes the place of the one of Etoki with its name, and does not follow the key of the Bed', () => {
    const bed = 'sound: { bed: { score: cinematic-orchestral }, effects: {} }';
    expect(loadProject(project(bed, '{sound success}')).sound!.effects[0]!.semitones).not.toBe(0);
    const own = project(bed, '{sound success}', { 'sounds/success.wav': tone() });
    expect(loadProject(own).sound!.effects[0]!.semitones).toBe(0);
    expect(shown(own)).toEqual({ success: 'sounds/success.wav' });
  });

  it('that cannot be used says why, once a Cue asks for it', () => {
    const files = { 'sounds/gong.mp3': 'x', 'sounds/Door Bell.wav': tone(), 'sounds/pulse.wav': tone(), 'sounds/empty.wav': encodeWav(silence(4800)), 'sounds/broken.wav': 'RIFF', 'sounds/bell.wav': tone() };
    const why = (cue: string) => problemsOf(project(ON, cue, files)).join('\n');
    expect(why('{sound bell}')).toBe('');
    expect(why('{sound gong}')).toMatch(/sounds\/gong\.mp3 is not a WAV file; convert it with: ffmpeg -i "sounds\/gong\.mp3" .* "sounds\/gong\.wav"/);
    expect(why('{sound door-bell}')).toMatch(/sounds\/Door Bell\.wav needs a name of lowercase.*"door-bell\.wav"/);
    expect(why('{sound pulse}')).toMatch(/sounds\/pulse\.wav has the name of a Cue action/);
    expect(why('{sound empty}')).toMatch(/sounds\/empty\.wav cannot be played: there is nothing to hear in it/);
    expect(why('{sound broken}')).toMatch(/sounds\/broken\.wav cannot be played/);
    expect(why('{sound bel}')).toMatch(/no Sound effect "bel"; did you mean "bell"\?.*sounds\/<name>\.wav/);
  });
});

describe('a Sound effect with a length', () => {
  const rain = Float32Array.from({ length: samplesIn(8) }, (_, i) => 0.1 * Math.sin(i / 17));
  const long = { 'sounds/rain.wav': encodeWav([rain, rain]) };

  it('is heard for that long and dies away', () => {
    const file = join(work, 'rain.wav');
    writeFileSync(file, long['sounds/rain.wav']);
    const [left] = new EffectSounds('sfz', decodeRecording, new Map([['rain', { file, shown: 'rain.wav' }]])).get('rain', 0, 2);
    const loudest = (from: number, to: number) => Math.max(...left.subarray(samplesIn(from), samplesIn(to)).map(Math.abs));
    expect(left.length).toBe(samplesIn(2));
    expect(loudest(1.4, 1.5)).toBeCloseTo(loudest(0.1, 0.2), 2);
    expect(loudest(1.7, 1.8)).toBeLessThan(loudest(0.1, 0.2) * 0.75);
    expect(loudest(1.99, 2)).toBeLessThan(loudest(0.1, 0.2) * 0.01);
  });

  it('holds the last picture until it is over, in what everything is made from, and only where it is heard', () => {
    const plain = loadProject(project('', '')).timeline;
    const path = (settings: string, cue: string) => loadProject(project(settings, cue, long));
    const { sound, timeline, scene } = path(ON, '{sound rain 6s}');
    const { time, seconds } = sound!.effects[0]!;
    expect(seconds).toBe(6);
    expect(timeline.duration).toBeCloseTo(time + 6, 3);
    expect(timeline.duration).toBeGreaterThan(plain.duration);
    expect(scene.timeline.duration).toBe(timeline.duration);
    expect(path(ON, '{sound rain}').timeline.duration).toBe(plain.duration);
    expect(path('', '{sound rain 6s}').timeline.duration).toBe(plain.duration);
    expect(path('sound: { effects: { engine: none } }', '{sound rain 6s}').timeline.duration).toBe(plain.duration);
    expect(path('sound: { effects: { engine: modal } }', '{sound typing 5s}').timeline.duration).toBe(plain.duration);
    // The Bed still ends with the last words.
    const bed = 'sound: { bed: { score: analog-synth-pulse }, effects: {} }';
    expect(path(bed, '{sound rain 8s}').sound!.bed!.plan.silent).toBe(path(bed, '').sound!.bed!.plan.silent);
  });

  it('is heard for all of it when its Cue waits until the stage is clear', () => {
    const cleared = script('').replace('Here is {a appear}', '{a appear} Here is').replace('of our notes.', 'of our {all hide 0.5s} {b appear} {sound rain 6s} notes.').replace('chapters:', '  - { id: b, component: callout, params: { text: Second } }\nchapters:');
    const { sound, timeline, scene } = loadProject(writeProject(join(work, String(++count)), { script: cleared, settings: ON, files: long }));
    const { time, seconds } = sound!.effects[0]!;
    const cue = timeline.chapters[0]!.beats[0]!.cues.find((c) => c.target === 'b')!;
    expect(time).toBeCloseTo(cue.time + 0.5, 3);
    expect(timeline.duration).toBeCloseTo(time + seconds!, 3);
    expect(scene.timeline).toBe(timeline);
  });

  it('cannot be longer than its recording, or be written otherwise', () => {
    const wrong = (cue: string) => problemsOf(project(ON, cue, long)).join();
    expect(wrong('{sound rain 9s}')).toMatch(/lasts only 8 s; write less/);
    expect(wrong('{sound pop 2s}')).toMatch(/lasts only 0\.\d s/);
    for (const cue of ['{sound rain loud}', '{sound rain 0s}', '{sound rain 2s 3s}']) expect(wrong(cue), cue).toMatch(/takes only how long it is heard.*\{sound rain 2s \+0\.2s\}/);
    expect(wrong('{sound rain 2s +0.2s}')).toBe('');
  });
});

describe('the fun Plugin', () => {
  const fun = join(import.meta.dirname, '../plugins/fun');
  const names = readdirSync(join(fun, 'sounds')).map((f) => f.slice(0, -4));

  it('says of every sound where it is from, and what it is for', () => {
    expect(names.length).toBeGreaterThan(0);
    const [notices, notes] = ['THIRD-PARTY-NOTICES.md', 'DIRECTOR.md'].map((f) => readFileSync(join(fun, f), 'utf8')) as [string, string];
    const listed = (text: string, pattern: RegExp) => [...text.matchAll(pattern)].map((m) => m[1]!).sort();
    expect(listed(notices, /^\| `sounds\/([a-z-]+)\.wav` \| \[/gm)).toEqual([...names].sort());
    expect(listed(notes, /^\| `\{sound fun\/([a-z-]+)\}`/gm)).toEqual([...names].sort());
  });

  it('is heard in a project that lists it', () => {
    const { sound } = loadProject(project(`${ON}\nplugins: [${JSON.stringify(fun)}]`, '{sound fun/applause 3s}'));
    expect(sound!.effects).toMatchObject([{ effect: 'fun/applause', seconds: 3 }]);
  });
});

describe('a sound of a Plugin', () => {
  it('has the name of the Plugin before its own', () => {
    const acme = plugin('acme', { 'sounds/chime.wav': tone(), 'sounds/pulse.wav': tone() });
    const settings = `plugins: [${JSON.stringify(acme)}]\n${ON}`;
    const path = project(settings, '{sound acme/chime} {sound acme/pulse +0.1s}');
    expect(placed(path)).toEqual(['acme/chime', 'acme/pulse']);
    expect(shown(path)).toEqual({ 'acme/chime': 'Plugin "acme": sounds/chime.wav', 'acme/pulse': 'Plugin "acme": sounds/pulse.wav' });
    expect(problemsOf(project(settings, '{sound acme/chine}')).join()).toMatch(/did you mean "acme\/chime"/);
    expect(problemsOf(project(settings, '{sound other/chime}')).join()).toMatch(/no Plugin "other" in this project \(Plugins: acme\)/);
    expect(problemsOf(project(ON, '{a acme/chime}')).join()).toMatch(/must be a lowercase word/);
  });

  it('replaces one of Etoki only where etoki.yaml says so', () => {
    const acme = plugin('acme', { 'sounds/chime.wav': tone(), 'sounds/success.wav': tone() });
    const settings = (replace: string) => `plugins: [${JSON.stringify(acme)}]\nsound: { effects: { ${replace} } }`;
    const bell = { 'sounds/success.wav': tone() };
    expect(shown(project(settings(''), '{sound success}'))).toEqual({});
    expect(shown(project(settings('replace: { success: acme/chime }'), '{sound success}', bell))).toEqual({ success: 'Plugin "acme": sounds/chime.wav' });
    const wrong = (replace: string) => problemsOf(project(settings(replace), '{sound pop}')).join();
    expect(wrong('replace: { success: acme/gong }')).toMatch(/sound\.effects\.replace\.success: no Sound effect "acme\/gong"/);
    expect(wrong('replace: { success: pop }')).toMatch(/"pop" is one of Etoki's/);
    expect(wrong('replace: { hooray: acme/chime }')).toMatch(/pop, switch, success/);
  });
});

describe('music of a Plugin', () => {
  it('is a Score or finished music, by name', () => {
    const acme = plugin('acme', { 'music/dawn.yaml': SCORE, 'music/theme.wav': tone() });
    const settings = (bed: string) => `plugins: [${JSON.stringify(acme)}]\nsound: { bed: { ${bed} } }`;
    const { sound } = loadProject(project(settings('score: acme/dawn'), ''));
    expect(sound!.bed!.score!.name).toBe('dawn');
    expect(loadProject(project(settings('file: acme/theme'), '')).sound!.bed!.shown).toBe('Plugin "acme": music/theme.wav');
    expect(problemsOf(project(settings('score: acme/down'), '')).join()).toMatch(/has no music\/down\.yaml; did you mean "acme\/dawn"\?/);
    expect(problemsOf(project('sound: { bed: { score: acme/dawn } }', '')).join()).toMatch(/no Plugin "acme".*list it under "plugins"/);
  });
});

describe('without sound in etoki.yaml', () => {
  it('files in sounds/ change nothing and are not read', () => {
    const plain = loadProject(project('', ''));
    const { sound, timeline } = loadProject(project('', '{sound broken}', { 'sounds/broken.wav': 'RIFF' }));
    expect(sound).toBeUndefined();
    expect({ ...timeline, chapters: timeline.chapters.map((c) => ({ ...c, beats: c.beats.map(({ sounds: _, ...beat }) => beat) })) }).toEqual(plain.timeline);
  });

  it('nor do they take the Cues of an element that is called sound', () => {
    const path = writeProject(join(work, String(++count)), { script: script('{sound hide} {sound appear +0.3s}', undefined, 'sound'), files: { 'sounds/hide.wav': tone(), 'sounds/appear.wav': tone() } });
    const [beat] = loadProject(path).timeline.chapters[0]!.beats;
    expect(beat!.cues.map((c) => c.action)).toEqual(['appear', 'hide', 'appear']);
    expect(beat!.sounds).toBeUndefined();
  });
});

describe('etoki notes', () => {
  it('lists what the project can name, and stays silent about sound where there is none', () => {
    const acme = plugin('acme', { 'sounds/chime.wav': tone(), 'music/dawn.yaml': SCORE });
    const notes = directorNotes(project(`plugins: [${JSON.stringify(acme)}]\nsound: { effects: { replace: { success: acme/chime } } }`, '', { 'sounds/door-bell.wav': tone() }));
    expect(notes).toMatch(/`\{sound door-bell\}`: door-bell, acme\/chime\./);
    expect(notes).toMatch(/Another sound is heard here for: `success` \(Plugin "acme": sounds\/chime\.wav\)/);
    expect(notes).toMatch(/Scores of Plugins.*acme\/dawn/);
    expect(directorNotes(project('', ''))).not.toMatch(/## Sound/);
  });
});

describe('the example of a brand', () => {
  const settings = `plugins: [${JSON.stringify(join(import.meta.dirname, '../examples/brand-plugin'))}]\nsound: { bed: { score: acme/morning }, effects: { replace: { success: acme/chime, error: acme/low-chime } } }`;

  it('has a Score without anything to improve, and three sounds', () => {
    const { sound, advice } = loadProject(project(settings, '{sound acme/signature} {sound success +0.1s} {sound error +0.2s}'));
    expect([...sound!.files.keys()]).toEqual(['acme/signature', 'error', 'success']);
    expect(advice.filter((a) => !/outside the project folder/.test(a))).toEqual([]);
  });

  it('etoki setup finds the recordings that its Score needs', () => {
    const { root, settings: read } = loadProject(project(settings, ''));
    expect(recordingsWanted(root, read)).toEqual(['midi']);
  });
});
