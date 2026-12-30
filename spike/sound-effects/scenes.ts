/** What is compared: for every effect, the sentence it plays under, Etoki's own takes and the recordings beside them. */
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { addTo, resample } from '../../src/render/mix.ts';
import { small, type Sides } from '../../src/sound/ring.ts';
import { soundEffect, underNarration, type SoundEffectName } from '../../src/sound/effects.ts';
import { ERROR } from '../../src/sound/error.ts';
import { SUCCESS } from '../../src/sound/success.ts';
import { gain, integrated, loudest, onset } from './measure.ts';
import { RATE, readWav, type Stereo } from './wav.ts';

/** A sound and the moment in it, in seconds, that belongs on the Cue's word. */
export interface Sound { name: string; made: boolean; from: string; sound: Stereo; hit: number }
export interface Scene { effect: SoundEffectName; words: string[]; nth: number; speech: Stereo; at: number; level: number; sounds: Sound[] }

export const NARRATION = -16;
const floats = (s: Sides) => s.map((x) => Float32Array.from(x)) as Stereo;

/** A sentence from an example's speech cache, at -16 LUFS on both sides. */
function speech(root: string, example: string, key: string, word: number, from: number, to: number) {
  const base = join(root, 'examples', example, '.etoki/voice', key), entry = JSON.parse(readFileSync(`${base}.json`, 'utf8')) as { words: { text: string; start: number }[] }, bytes = readFileSync(`${base}.pcm`);
  const pcm = Float32Array.from({ length: bytes.length >> 1 }, (_, i) => bytes.readInt16LE(i * 2) / 32768), whole = resample(pcm, 24000, RATE, pcm.length * 2);
  const both = gain([whole, whole], 10 ** ((NARRATION - integrated([whole, whole])) / 20));
  const [a, b] = [Math.round(from * RATE), Math.round(to * RATE)];
  const said = entry.words.filter((w) => w.start >= from && w.start < to);
  return { speech: both.map((x) => x.slice(a, b)) as Stereo, at: entry.words[word]!.start - from, words: said.map((w) => w.text), nth: said.indexOf(entry.words[word]!) };
}

/**
 * A recording made ready as a sound designer would: cut to the sound, faded before its noise is heard, both sides equally
 * loud and free of rumble. `hit` is where in the file it strikes, `after` how long it is kept from there.
 */
function recording(folder: string, file: string, hit: number, before: number, after: number, fade: number): { sound: Stereo; hit: number } {
  const s = readWav(join(folder, `${file}.wav`)), a = Math.max(0, Math.round((hit - before) * RATE)), b = Math.min(s[0].length, Math.round((hit + after) * RATE));
  const cut = s.map((x) => Float64Array.from({ length: b - a }, (_, i) => x[a + i] ?? 0)) as Sides, n = b - a, tail = Math.round((b < s[0].length ? fade : Math.min(fade, 0.4 * (b / RATE - hit))) * RATE), head = Math.round(0.004 * RATE);
  small(cut, 60);
  const [l, r] = cut.map((x) => Math.sqrt(x.reduce((p, v) => p + v * v, 0))) as [number, number];
  cut.forEach((x, side) => { const even = Math.sqrt(l * r) / (side ? r : l); for (let i = 0; i < n; i++) x[i]! *= even * Math.min(1, i / head) * (i > n - tail ? 0.5 - 0.5 * Math.cos((Math.PI * (n - i)) / tail) : 1); });
  return { sound: floats(cut), hit: hit - a / RATE };
}

export function scenes(root: string, folder: string): Scene[] {
  const real = (name: string, from: string, r: { sound: Stereo; hit: number }): Sound => ({ name, made: false, from, ...r });
  const made = (effect: SoundEffectName): Sound[] => [0, 1, 2].map((take) => { const { sides, lands } = soundEffect(effect, take); return { name: `Etoki ${effect}, take ${take + 1}`, made: true, from: `src/sound/${effect}.ts`, sound: floats(sides), hit: lands }; });
  const click = (file: string, hit: number, what: string) => real(what, `${file}.wav, Ben Burnes`, recording(folder, file, hit, 0.03, 0.26, 0.12));
  const swish = (file: string, hit: number, what: string) => real(what, `${file}.wav, Ben Burnes`, recording(folder, file, hit, hit, 0.26, 0.16));
  /** The same two notes, at the same distance, from single strokes of a studio marimba. */
  const marimba = (how: 'med' | 'soft') => {
    const [low, high] = ['C4', 'G4'].map((note) => recording(folder, `Marimba_hit_Outrigger_${note}_${how}_01`, note === 'C4' ? 0.0045 : 0.004, 0.004, 1.6, 0.5));
    const sound = [0, 1].map((s) => { const x = new Float32Array(Math.round(1.75 * RATE)); addTo(x, low!.sound[s]!, 0); addTo(x, high!.sound[s]!, Math.round(SUCCESS.apart * RATE), 1.12); return x; }) as Stereo;
    return real(`Studio marimba, ${how === 'med' ? 'medium' : 'soft'} strokes`, `Marimba_hit_Outrigger_{C4,G4}_${how}_01.wav, Versilian Studios`, { sound, hit: low!.hit });
  };
  /** Where a recording begins to sound, found by the same rule for all, so that nobody had to look at them. */
  const found = (file: string) => onset(readWav(join(folder, `${file}.wav`))) / RATE;
  const tap = (file: string, who: string, what: string) => real(what, `${file}.wav, ${who}`, recording(folder, file, found(file), 0.03, 0.26, 0.12));
  /** Two strokes as Etoki's error has them: as far apart, the second as much softer, and stopped in the same way. */
  const falling = (high: string, low: string, what: string) => {
    const n = Math.round(0.9 * RATE), end = Math.round(0.6 * RATE), [a, b] = [high, low].map((file) => recording(folder, file, found(file), 0.004, 0.95, 0.02));
    const sound = [0, 1].map((s) => { const x = new Float32Array(n); addTo(x, a!.sound[s]!, 0); addTo(x, b!.sound[s]!, Math.round(ERROR.apart * RATE), 0.9); for (let i = 0; i < end; i++) { const w = i / end; x[n - 1 - i]! *= w * w * (3 - 2 * w); } return x; }) as Stereo;
    return real(what, `${high}.wav and ${low}.wav, Versilian Studios`, { sound, hit: a!.hit });
  };
  return [
    { effect: 'pop', ...speech(root, 'how-a-camera-sees', readKey(root, 'how-a-camera-sees', '9eaa5bcb'), 24, 8.1, 10.7), level: underNarration('pop'),
      sounds: [...made('pop'), tap('clean-mouth-pop', 'SoundKit', 'Mouth pop'), tap('pop-lip-cork', 'SoundKit', 'Lip pop'), tap('magic-potion-cork-pop', 'SoundKit', 'Cork')] },
    { effect: 'tick', ...speech(root, 'retry-storm', readKey(root, 'retry-storm', '3c869750'), 19, 5.2, 7.6), level: underNarration('tick'),
      sounds: [...made('tick'), tap('wood_click_pp_rr2', 'Versilian Studios', 'Woodblock'), tap('wood_click3_vl1', 'Versilian Studios', 'Woodblock, another'), tap('claves_pp1', 'Versilian Studios', 'Claves')] },
    { effect: 'error', ...speech(root, 'retry-storm', readKey(root, 'retry-storm', '524f7a22'), 13, 4.1, 6.9), level: underNarration('error'),
      sounds: [...made('error'), falling('Marimba_hit_Outrigger_F3_soft_01', 'Marimba_hit_Outrigger_B2_soft_01', 'Studio marimba'), falling('LogDrumHi_MedM_v2_rr1_Sum', 'LogDrumLo_MedM_v2_rr1_Sum', 'Log drum')] },
    { effect: 'switch', ...speech(root, 'quieter-alerts', readKey(root, 'quieter-alerts', '9030e061'), 7, 0.2, 4.4), level: underNarration('switch'),
      sounds: [...made('switch'), click('Model_D_-_Switch_5', 0.3328, 'Synthesizer switch'), click('Model_D_-_Switch_2', 1.7378, 'Synthesizer switch, another'), click('Click_Button_4', 0.1543, 'Push button')] },
    { effect: 'transition', ...speech(root, 'retry-storm', readKey(root, 'retry-storm', '6da93894'), 8, 1.6, 7.3), level: underNarration('transition'),
      sounds: [...made('transition'), swish('Classic_Swish_2', 0.049, 'Stick through air'), swish('Swish_2', 0.042, 'Stick through air, slower'), swish('Swish_6', 0.038, 'Stick through air, another')] },
    { effect: 'success', ...speech(root, 'retry-storm', readKey(root, 'retry-storm', 'c10877be'), 15, 2.2, 6.6), level: underNarration('success'),
      sounds: [...made('success'), marimba('med'), marimba('soft')] },
  ];
}
/** The cache of an example's speech is not in git: making its MP4 or HTML fills it. */
function readKey(root: string, example: string, start: string): string {
  const folder = join(root, 'examples', example, '.etoki/voice'), file = existsSync(folder) ? readdirSync(folder).find((f) => f.startsWith(start) && f.endsWith('.json')) : undefined;
  if (file === undefined) throw new Error(`There is no speech ${start} in ${folder}. Render the example ${example} first; if its narration has changed, choose another sentence in scenes.ts.`);
  return file.slice(0, -5);
}

/** The effect alone on the sentence's clock, at `level` LUFS (its loudest 0.4 s), and padded to `length` samples. */
export function placed(scene: Scene, sound: Sound, level: number, length = scene.speech[0].length): Stereo {
  const g = 10 ** ((level - loudest(sound.sound)) / 20), at = Math.round((scene.at - sound.hit) * RATE);
  return sound.sound.map((x) => { const y = new Float32Array(length); addTo(y, x, at, g); return y; }) as Stereo;
}
