/** What a Presentation's page needs to make a project's sound itself, at the presenter's pace. */
import type { Project } from '../project/load.ts';
import { ALONE, DUCK, GIVE_WAY, PAUSE_LIFT, UNDER_EFFECT, UNDER_FOOTAGE, VOICE_LOUDNESS } from '../render/mix.ts';
import type { PreparedVoice } from '../voice/prepare.ts';
import { fromDb, limit, loudness, mixInto, RATE, silence, type Stereo } from './dsp.ts';
import { EffectSounds, heardFor, traitsOf } from './effects.ts';
import { footageSpans } from './footage.ts';
import { loopsFor, playLoops, type BeatLoops } from './loop.ts';
import { bedLibrary, makeSound, type MakeOptions } from './make.ts';
import type { Span } from './plan.ts';
import { decodeRecording, encodeWav } from './recording.ts';

/** Seconds of an encoded sound that are heard: it has a little more at either end, so that no encoder's edge ever is. */
interface Part {
  from: number;
  to: number;
}

/** Times are seconds on the timeline's clock. */
export interface PresentationSound {
  bed?: {
    /** What goes round while the presenter steps by hand, by name, and what each Beat has of it, in order. */
    loops: Record<string, Part>;
    beats: BeatLoops[];
    /** Seconds of one beat of the music, on which a loop gives way to the next; 0 when nobody knows. */
    beat: number;
    /** The video's own Bed, one piece after the other, for Autoplay and for the last Beat: `start` is when a piece begins. */
    track: (Part & { start: number })[];
    /** Where the last Beat begins. */
    ending: number;
    /** How the Bed gives way to the voice: `mix.ts` has the same numbers for the video. */
    duck: { down: number; up: number; lift: number; under: { frequency: number; q: number; gain: number }; footage: number; effect: { gain: number; down: number; up: number } };
    speech: Span[];
    silences: Span[];
    footage: Span[];
    /** Where Footage plays without the Bed, and the seconds that the Bed takes to go and to come back. */
    alone: Span[];
    aloneFades: { gone: number; back: number };
  };
  /** By Beat id, `at` seconds after its start. `rate` is how fast its sound is played, and `heard` for how many seconds it is. */
  effects: Record<string, { sound: string; at: number; rate: number; heard: number }[]>;
}

export interface MadePresentationSound {
  data: PresentationSound;
  /** The Bed's sounds: its loops by name, and the pieces of its track in order. Empty without a Bed. */
  loops: Map<string, Stereo>;
  track: Stereo[];
  /** WAV files by the name that `effects` gives them. */
  sounds: Map<string, Uint8Array>;
}

const MARGIN = 0.25;
/** Seconds of each piece of the track. Only two or three of them are in a tablet's memory at a time. */
const PIECE = 20;
/** So long before a Beat's end, in seconds: its clock stops there, and would not pass a later one. */
const AT_THE_LATEST = 0.1;

/** `bed`: the Bed as the video has it, when that is made already; `false` for a preview, which is made anew with every edit, and then plays its loops throughout. */
export type PresentationSoundOptions = Pick<MakeOptions, 'voice' | 'log'> & { bed?: Stereo | false | undefined };

/** The loops of the last Bed, for a preview: an edit of the text seldom changes them. */
let lately: { key: string; loops: Map<string, Stereo> } | undefined;

export async function makePresentationSound(project: Project, { voice, log, bed: laid }: PresentationSoundOptions = {}): Promise<MadePresentationSound | undefined> {
  const { sound, timeline } = project;
  if (sound === undefined) return undefined;
  const made: MadePresentationSound = { data: { effects: {} }, loops: new Map(), track: [], sounds: new Map() };
  const sounds = new EffectSounds(sound.engine, decodeRecording, sound.files);
  const beats = timeline.chapters.flatMap((c) => c.beats);
  const byId = new Map(beats.map((b) => [b.id, b]));
  for (const { effect, beatId, time, seconds, semitones } of sound.effects) {
    // What follows the key is embedded in that key, for one that is calculated stays as long. The others are played a little faster or slower.
    const inKey = traitsOf(effect, sound.files).key !== undefined;
    const name = seconds === undefined ? effect : `${effect} ${seconds}s`;
    const samples = sounds.get(effect, inKey ? semitones : 0, seconds);
    if (!made.sounds.has(name)) made.sounds.set(name, encodeWav(samples, { smallest: true }));
    const { start, end } = byId.get(beatId)!;
    (made.data.effects[beatId] ??= []).push({ sound: name, at: Math.max(0, Math.min(time, end - AT_THE_LATEST) - start), rate: inKey ? 1 : 2 ** (semitones / 12), heard: heardFor(samples) });
  }
  const { bed } = sound;
  if (bed === undefined) return made;
  const margin = Math.round(MARGIN * RATE);
  const wanted = loopsFor(bed, beats);
  const loops: Record<string, Part> = {};
  const key = JSON.stringify([bed.score ?? bed.music, bed.transpose, [...wanted.loops]]);
  const played = lately?.key === key ? lately.loops : await playLoops(bed, wanted.loops, await bedLibrary(bed, log));
  if (laid === false) lately = { key, loops: played };
  for (const [name, once] of played) {
    const length = once[0].length;
    const loop = silence(length + 2 * margin);
    for (const at of [margin - length, margin, margin + length]) mixInto(loop, once, at);
    made.loops.set(name, loop);
    loops[name] = { from: MARGIN, to: (margin + length) / RATE };
  }
  const whole = laid === false ? silence(0) : laid ?? (await makeSound(project, { voice, log }))!.bed!;
  const track: NonNullable<PresentationSound['bed']>['track'] = [];
  for (let from = 0; from < whole[0].length; from += PIECE * RATE) {
    const length = Math.min(PIECE * RATE, whole[0].length - from);
    const piece = silence(length + 2 * margin);
    mixInto(piece, [whole[0].subarray(Math.max(0, from - margin), from + length + margin), whole[1].subarray(Math.max(0, from - margin), from + length + margin)], Math.max(0, margin - from));
    made.track.push(piece);
    track.push({ start: from / RATE, from: MARGIN, to: (margin + length) / RATE });
  }
  made.data.bed = {
    loops,
    beats: wanted.beats,
    beat: bed.score === undefined ? 0 : 60 / bed.score.bpm,
    track,
    ending: bed.plan.last,
    duck: { down: DUCK.down, up: DUCK.up, lift: fromDb(PAUSE_LIFT), under: GIVE_WAY, footage: fromDb(UNDER_FOOTAGE), effect: { ...UNDER_EFFECT, gain: fromDb(UNDER_EFFECT.gain) } },
    speech: bed.plan.speech,
    silences: bed.plan.silences,
    ...footageSpans(project, bed.plan),
    aloneFades: ALONE,
  };
  return made;
}

/** The voice of a project with sound, at the loudness that it has in the video: every Beat raised by as much. */
export function voiceAtLoudness(voice: PreparedVoice, sampleRate: number, order: readonly string[]): PreparedVoice {
  const spoken = order.flatMap((id) => voice.beats.get(id) ?? []);
  const track = new Float32Array(spoken.reduce((sum, { pcm }) => sum + pcm.length, 0));
  let at = 0;
  for (const { pcm } of spoken) {
    for (let i = 0; i < pcm.length; i++) track[at + i] = pcm[i]! / 32768;
    at += pcm.length;
  }
  // Loudness is measured at 48 kHz, which is twice the rate of the voice: every sample counts twice.
  const wide = new Float32Array(Math.round((track.length * RATE) / sampleRate));
  for (let i = 0; i < wide.length; i++) {
    const place = (i * sampleRate) / RATE;
    const before = Math.floor(place);
    wide[i] = track[before]! + ((track[before + 1] ?? 0) - track[before]!) * (place - before);
  }
  const now = loudness([wide, wide]);
  if (now === undefined) return voice;
  const gain = fromDb(VOICE_LOUDNESS - now);
  const beats = new Map([...voice.beats].map(([id, speech]) => {
    const side = Float32Array.from(speech.pcm, (x) => (x / 32768) * gain);
    // One side is enough for the limiter, which wants two.
    const pair: Stereo = [side, new Float32Array(side.length)];
    limit(pair);
    return [id, { ...speech, pcm: Int16Array.from(side, (x) => Math.round(Math.max(-1, Math.min(1, x)) * 32767)) }];
  }));
  return { ...voice, beats };
}
