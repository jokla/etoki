/** The Bed of a Presentation: a piece of up to 32 s that goes round without a seam, for nobody knows how long a presenter talks. */
import type { ProjectBed } from './project.ts';
import { compose, sectionFor } from './compose.ts';
import { rise, samplesIn, setLoudness, silence, type Stereo } from './dsp.ts';
import { playBed } from './bed.ts';
import type { Library } from './library.ts';
import { readFileSync } from 'node:fs';
import { decodeRecording } from './recording.ts';
import type { BedPlan } from './plan.ts';
import { beatsPerBar, roomOf, type Score } from './score.ts';

/** Seconds. All of it is in a tablet's memory, 12 MB decoded. */
const LONGEST = 32;
/** A room and a last note ring for so long after the last bar. */
const TAIL = 5;

export async function loopOf(bed: ProjectBed, library: Library): Promise<Stereo> {
  const loop = bed.score !== undefined ? await loopOfScore(bed.score, bed.plan, bed.transpose, library) : loopOfMusic(readFileSync(bed.music!));
  setLoudness(loop, bed.score?.loudness ?? -26);
  return loop;
}

/** The section that the explainer hears most, as often as it fits. */
async function loopOfScore(score: Score, { chapters }: BedPlan, transpose: number, library: Library): Promise<Stereo> {
  const heard = new Map<string, number>();
  for (const chapter of chapters) {
    const name = sectionFor(score, chapter);
    heard.set(name, (heard.get(name) ?? 0) + chapter.end - chapter.start);
  }
  const section = [...heard].reduce((most, one) => (one[1] > most[1] ? one : most))[0];
  const bar = (beatsPerBar(score.meter) * 60) / score.bpm;
  const { bars } = score.sections[section]!;
  const length = bars * bar <= LONGEST ? Math.floor(LONGEST / (bars * bar)) * bars * bar : Math.floor(LONGEST / bar) * bar;
  // No voice, no silence, and an ending that is never reached.
  const far = length + 60;
  const plan: BedPlan = { speech: [], pauses: [], silences: [], chapters: [{ id: section, start: 0, end: far, mood: score.sections[section]!.moods[0] ?? 'calm', section }], dense: [], lastWord: far, cadence: far, fadeStart: far + 2, silent: far + 4, end: far + 4 };
  const all = compose(score, plan, transpose);
  const composition = { notes: all.notes.filter((n) => n.start < length - 0.02), controls: all.controls.filter((c) => c.time <= length + 0.01) };
  const tail = TAIL + (roomOf(score)?.seconds ?? 0);
  return round(await playBed(score, composition, library, length + tail), samplesIn(length));
}

/** What rings after the end is laid over the beginning. */
function round(sound: Stereo, length: number): Stereo {
  return sound.map((side) => {
    const loop = side.slice(0, length);
    for (let i = length; i < side.length; i++) loop[(i - length) % length]! += side[i]!;
    return loop;
  }) as [Float32Array, Float32Array];
}

/** Finished music has no bars that Etoki knows of, so its end fades into its beginning. */
function loopOfMusic(bytes: Uint8Array): Stereo {
  const music = decodeRecording(bytes);
  const cross = Math.min(samplesIn(2), Math.floor(music[0].length / 4));
  const length = Math.min(samplesIn(LONGEST), music[0].length - cross);
  const loop = silence(length);
  music.forEach((side, s) => {
    for (let i = 0; i < length + cross; i++) {
      const gain = i < cross ? Math.sqrt(rise(i / cross)) : i >= length ? Math.sqrt(1 - rise((i - length) / cross)) : 1;
      loop[s]![i % length]! += side[i]! * gain;
    }
  });
  return loop;
}
