/**
 * The Bed of a Presentation that is stepped by hand: for each part of it a piece that goes round without a seam, for nobody knows
 * how long a presenter talks. All are one Score in one tempo, so that one can follow another on any beat.
 */
import { readMusic } from './make.ts';
import type { ProjectBed } from './project.ts';
import { compose, sectionFor } from './compose.ts';
import { rise, samplesIn, setLoudness, silence, type Stereo } from './dsp.ts';
import { playBed } from './bed.ts';
import { staying } from './lead.ts';
import type { Library } from './library.ts';
import type { BedPlan } from './plan.ts';
import { BED_LOUDNESS, beatsPerBar, roomOf, type Score } from './score.ts';

/** Seconds. A tablet has some of them in its memory at a time, 12 MB each when decoded. */
const LONGEST = 32;
/** A room and a last note ring for so long after the last bar. */
const TAIL = 5;

export interface Loop {
  section: string;
  /** All of the section, as on a Beat with much to say, or only what is left of the band before a reveal. */
  who: 'all' | 'thin' | 'few';
}

/** What a Presentation plays around each Beat: names of loops. */
export interface BeatLoops {
  /** From its start, or from its first word when it is a reveal. */
  loop: string;
  /** Before a reveal: what goes on until it, `at` seconds after the Beat's start. */
  reveal?: { before: string; at: number };
}

const nameOf = ({ section, who }: Loop): string => (who === 'all' ? section : `${section} ${who}`);

/** Which loops the Beats need. Finished music has one for all of them. */
export function loopsFor({ score, plan }: Pick<ProjectBed, 'score' | 'plan'>, beats: readonly { id: string; start: number; end: number }[]): { loops: Map<string, Loop>; beats: BeatLoops[] } {
  const loops = new Map<string, Loop>();
  const named = (loop: Loop) => {
    loops.set(nameOf(loop), loop);
    return nameOf(loop);
  };
  let before = '';
  return {
    beats: beats.map(({ id, start, end }) => {
      const section = score === undefined ? 'music' : sectionFor(score, plan.moods.find((m) => start + 0.05 < m.end) ?? plan.moods.at(-1)!);
      const thin = score !== undefined && plan.dense.reduce((sum, d) => sum + Math.max(0, Math.min(d.end, end) - Math.max(d.start, start)), 0) > (end - start) / 2;
      const reveal = score === undefined ? undefined : plan.reveals.find((r) => r.id === id);
      const music: BeatLoops = { loop: named({ section, who: thin ? 'thin' : 'all' }), ...(reveal !== undefined ? { reveal: { before: named({ section: before || section, who: 'few' }), at: reveal.at - start } } : {}) };
      before = section;
      return music;
    }),
    loops,
  };
}

/** The sound of each loop, as loud against the others as in the video. */
export async function playLoops(bed: ProjectBed, loops: ReadonlyMap<string, Loop>, library: Library): Promise<Map<string, Stereo>> {
  return bed.score !== undefined ? loopsOfScore(bed.score, bed.transpose, loops, library) : new Map([...loops.keys()].map((name) => [name, loopOfMusic(readMusic(bed))]));
}

/** One after the other in one go, for an instrument's level is that of all it plays. */
async function loopsOfScore(score: Score, transpose: number, loops: ReadonlyMap<string, Loop>, library: Library): Promise<Map<string, Stereo>> {
  const bar = (beatsPerBar(score.meter) * 60) / score.bpm;
  const tail = TAIL + (roomOf(score)?.seconds ?? 0);
  let at = 0;
  const places = [...loops].map(([name, { section, who }]) => {
    const { bars } = score.sections[section]!;
    const length = Math.max(1, Math.min(bars, Math.floor(LONGEST / bar))) * bar;
    const place = { name, section, who, start: at, length };
    at += length + Math.ceil(tail / bar) * bar;
    return place;
  });
  // No voice, no silence, and an ending that is never reached.
  const far = at + 60;
  const plan: BedPlan = {
    speech: [], pauses: [], silences: [], reveals: [], last: at, dense: places.filter((p) => p.who === 'thin').map(({ start, length }) => ({ start, end: start + length })),
    moods: places.map(({ name, section, start }, i) => ({ id: name, start, end: places[i + 1]?.start ?? far, mood: score.sections[section]!.moods[0]!, section })),
    lastWord: far, cadence: far, fadeStart: far + 2, silent: far + 4, end: far + 4,
  };
  const all = compose(score, plan, transpose);
  const few = staying(score);
  const within = (time: number, late: number) => places.find((p) => time >= p.start - 0.02 && time < p.start + p.length + late);
  const notes = all.notes.filter((n) => {
    const place = within(n.start, -0.02);
    return place !== undefined && (place.who !== 'few' || few.has(n.instrument));
  });
  const sound = await playBed(score, { notes, controls: all.controls.filter((c) => within(c.time, 0.01) !== undefined) }, library, at);
  setLoudness(sound, score.loudness);
  return new Map(places.map(({ name, start, length }, i) => {
    const end = places[i + 1]?.start ?? at;
    return [name, round([sound[0].subarray(samplesIn(start), samplesIn(end)), sound[1].subarray(samplesIn(start), samplesIn(end))], samplesIn(length))];
  }));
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
function loopOfMusic(music: Stereo): Stereo {
  const cross = Math.min(samplesIn(2), Math.floor(music[0].length / 4));
  const length = Math.min(samplesIn(LONGEST), music[0].length - cross);
  const loop = silence(length);
  music.forEach((side, s) => {
    for (let i = 0; i < length + cross; i++) {
      const gain = i < cross ? Math.sqrt(rise(i / cross)) : i >= length ? Math.sqrt(1 - rise((i - length) / cross)) : 1;
      loop[s]![i % length]! += side[i]! * gain;
    }
  });
  setLoudness(loop, BED_LOUDNESS);
  return loop;
}
