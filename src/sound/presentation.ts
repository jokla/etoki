/** What a Presentation's page needs to make a project's sound itself, at the presenter's pace. */
import type { Project } from '../project/load.ts';
import { ALONE, DUCK, GIVE_WAY, PAUSE_LIFT, VOICE_LOUDNESS, UNDER_FOOTAGE } from '../render/mix.ts';
import type { PreparedVoice } from '../voice/prepare.ts';
import { fromDb, limit, loudness, mixInto, RATE, silence, type Stereo } from './dsp.ts';
import { EffectSounds, traitsOf } from './effects.ts';
import { footageSpans } from './footage.ts';
import { bedLibrary } from './make.ts';
import { loopOf } from './loop.ts';
import { LAST_FADE, type Span } from './plan.ts';
import { decodeRecording, encodeWav } from './recording.ts';

/** Times are seconds on the timeline's clock. */
export interface PresentationSound {
  bed?: {
    /** Seconds of the encoded sound that go round. */
    from: number;
    to: number;
    /** How the Bed gives way to the voice: `mix.ts` has the same numbers for the video. */
    duck: { down: number; up: number; lift: number; under: { frequency: number; q: number; gain: number }; footage: number };
    speech: Span[];
    silences: Span[];
    footage: Span[];
    /** Where Footage plays without the Bed, and the seconds that the Bed takes to go and to come back. */
    alone: Span[];
    aloneFades: { gone: number; back: number };
    /** From here on it fades, over `fade` seconds. */
    ends: number;
    fade: number;
  };
  /** By Beat id, `at` seconds after its start. `rate` is how fast its sound is played. */
  effects: Record<string, { sound: string; at: number; rate: number }[]>;
}

export interface MadePresentationSound {
  data: PresentationSound;
  /** The loop with a little more of itself at either end, so that no encoder's edge is ever heard. Undefined without a Bed. */
  loop?: Stereo;
  /** WAV files by the name that `effects` gives them. */
  sounds: Map<string, Uint8Array>;
}

const MARGIN = 0.25;
/** So long before a Beat's end, in seconds: its clock stops there, and would not pass a later one. */
const AT_THE_LATEST = 0.1;

export async function makePresentationSound(project: Project, log?: (line: string) => void): Promise<MadePresentationSound | undefined> {
  const { sound, timeline } = project;
  if (sound === undefined) return undefined;
  const made: MadePresentationSound = { data: { effects: {} }, sounds: new Map() };
  const sounds = new EffectSounds(sound.engine, decodeRecording, sound.files);
  const beats = new Map(timeline.chapters.flatMap((c) => c.beats).map((b) => [b.id, b]));
  for (const { effect, beatId, time, seconds, semitones } of sound.effects) {
    // What follows the key is embedded in that key, for one that is calculated stays as long. The others are played a little faster or slower.
    const inKey = traitsOf(effect, sound.files).key !== undefined;
    const name = seconds === undefined ? effect : `${effect} ${seconds}s`;
    if (!made.sounds.has(name)) made.sounds.set(name, encodeWav(sounds.get(effect, inKey ? semitones : 0, seconds)));
    const { start, end } = beats.get(beatId)!;
    (made.data.effects[beatId] ??= []).push({ sound: name, at: Math.max(0, Math.min(time, end - AT_THE_LATEST) - start), rate: inKey ? 1 : 2 ** (semitones / 12) });
  }
  const { bed } = sound;
  if (bed === undefined) return made;
  const once = await loopOf(bed, await bedLibrary(bed, log));
  const [length, margin] = [once[0].length, Math.round(MARGIN * RATE)];
  made.loop = silence(length + 2 * margin);
  for (const at of [margin - length, margin, margin + length]) mixInto(made.loop, once, at);
  made.data.bed = {
    from: margin / RATE,
    to: (margin + length) / RATE,
    duck: { down: DUCK.down, up: DUCK.up, lift: fromDb(PAUSE_LIFT), under: GIVE_WAY, footage: fromDb(UNDER_FOOTAGE) },
    speech: bed.plan.speech,
    silences: bed.plan.silences,
    ...footageSpans(project, bed.plan),
    aloneFades: ALONE,
    ends: bed.plan.cadence,
    fade: LAST_FADE,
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
