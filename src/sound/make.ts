/** Makes a project's sound: voice, Bed and Sound effects as samples on the timeline's clock. */
import { readFileSync } from 'node:fs';
import type { Project } from '../project/load.ts';
import { layBed, layVoice, resample } from '../render/mix.ts';
import { VOICE_SAMPLE_RATE } from '../voice/engine.ts';
import type { PreparedVoice } from '../voice/prepare.ts';
import { layVoiceTrack } from '../voice/track.ts';
import { playBed, repeatMusic } from './bed.ts';
import { mixInto, RATE, samplesIn, silence, type Stereo } from './dsp.ts';
import { cutTo, EffectSounds, heardFor } from './effects.ts';
import { footageSpans } from './footage.ts';
import { ensureLibrary, type Library } from './library.ts';
import { RecordingError, decodeRecording } from './recording.ts';
import { ProjectError } from '../project/problems.ts';
import { BED_LOUDNESS, recordingsFor } from './score.ts';
import { beginsAt, type Span } from './plan.ts';
import { unreadable, type ProjectBed } from './project.ts';

/** Seconds between two Sound effects for which the Bed does not come back. */
const SOON = 1.5;

/** Each as long as the timeline; undefined when the project has none. */
export interface MadeSound {
  voice?: Stereo;
  bed?: Stereo;
  effects?: Stereo;
}

export interface MakeOptions {
  voice?: PreparedVoice | undefined;
  /** Told about downloads. */
  log?: ((line: string) => void) | undefined;
  /** Given the Bed by itself, before it is set under the voice in place: what is wanted of it has to be taken then. */
  bedAlone?: ((bed: Stereo) => void) | undefined;
}

export const bedLibrary = (bed: ProjectBed | undefined, log?: (line: string) => void): Promise<Library> => ensureLibrary(bed?.score === undefined ? [] : recordingsFor(bed.score), log);

/** The Bed for `seconds`, before it is set under the voice. */
export async function rawBed(bed: ProjectBed, seconds: number, library: Library): Promise<Stereo> {
  if (bed.score !== undefined) return playBed(bed.score, bed.composition!, library, seconds);
  const from = beginsAt(bed.plan);
  const music = repeatMusic(readMusic(bed), Math.max(0, seconds - from));
  if (from === 0) return music;
  const late = silence(samplesIn(seconds));
  mixInto(late, music, samplesIn(from));
  return late;
}

/** The finished music that a Bed names. */
export function readMusic(bed: ProjectBed): Stereo {
  try {
    return decodeRecording(readFileSync(bed.music!));
  } catch (error) {
    if (!(error instanceof RecordingError)) throw error;
    throw new ProjectError([unreadable(bed.shown, error)]);
  }
}

/** Undefined for a project whose settings ask for no sound, or that has nothing to hear. */
export async function makeSound(project: Project, { voice, log, bedAlone }: MakeOptions = {}): Promise<MadeSound | undefined> {
  const { sound, timeline } = project;
  if (sound === undefined) return undefined;
  const length = samplesIn(timeline.duration);
  const made: MadeSound = {};
  if (voice !== undefined) {
    const beats = timeline.chapters.flatMap((c) => c.beats).flatMap((beat) => {
      const speech = voice.beats.get(beat.id);
      return speech === undefined ? [] : [{ start: beat.start, end: beat.end, pcm: speech.pcm }];
    });
    const track = layVoiceTrack(beats, 0, Math.ceil(timeline.duration * VOICE_SAMPLE_RATE), VOICE_SAMPLE_RATE);
    made.voice = layVoice(resample(track, VOICE_SAMPLE_RATE, RATE, length));
  }
  const spans: Span[] = [];
  if (sound.effects.length > 0) {
    made.effects = silence(length);
    const sounds = new EffectSounds(sound.engine, decodeRecording, sound.files);
    for (const { effect, time, seconds, semitones } of sound.effects) {
      const at = samplesIn(time);
      // One that would go on when the explainer ends dies away before that.
      const heard = cutTo(sounds.get(effect, semitones, seconds), length - at);
      mixInto(made.effects, heard, at);
      const [before, end] = [spans.at(-1), time + heardFor(heard)];
      // Between two that follow soon the Bed stays down, for coming up and going down again would be heard.
      if (before !== undefined && time - before.end < SOON) before.end = Math.max(before.end, end);
      else spans.push({ start: time, end });
    }
  }
  if (sound.bed !== undefined) {
    const library = await bedLibrary(sound.bed, log);
    made.bed = await rawBed(sound.bed, timeline.duration, library);
    bedAlone?.(made.bed);
    layBed(made.bed, sound.bed.plan, sound.bed.score?.loudness ?? BED_LOUDNESS, { voiced: voice !== undefined, bloom: sound.bed.score?.cadence.bloom ?? 0, effects: spans, ...footageSpans(project, sound.bed.plan) });
  }
  return Object.keys(made).length > 0 ? made : undefined;
}
