/** Makes a project's sound: voice, Bed and Sound effects as samples on the timeline's clock. */
import { readFileSync } from 'node:fs';
import { soundRuns } from '../frame/sound.ts';
import type { Project } from '../project/load.ts';
import { layBed, layVoice, resample } from '../render/mix.ts';
import { VOICE_SAMPLE_RATE } from '../voice/engine.ts';
import type { PreparedVoice } from '../voice/prepare.ts';
import { layVoiceTrack } from '../voice/track.ts';
import { playBed, repeatMusic } from './bed.ts';
import { mixInto, samplesIn, silence, type Stereo } from './dsp.ts';
import { EffectSounds } from './effects.ts';
import { ensureLibrary, type Library } from './library.ts';
import { RecordingError, decodeRecording } from './recording.ts';
import { ProjectError } from '../project/problems.ts';
import { recordingsFor } from './score.ts';
import type { ProjectBed } from './project.ts';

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
}

export const bedLibrary = (bed: ProjectBed | undefined, log?: (line: string) => void): Promise<Library> => ensureLibrary(bed?.score === undefined ? [] : recordingsFor(bed.score), log);

/** The Bed for `seconds`, before it is set under the voice. */
export async function rawBed(bed: ProjectBed, seconds: number, library: Library): Promise<Stereo> {
  if (bed.score !== undefined) return playBed(bed.score, bed.composition!, library, seconds);
  try {
    return repeatMusic(readFileSync(bed.music!), seconds);
  } catch (error) {
    if (!(error instanceof RecordingError)) throw error;
    throw new ProjectError([`etoki.yaml: sound.bed.file: "${bed.shown}" cannot be read: ${error.message}; convert it with: ffmpeg -i <file> -ar 48000 -c:a pcm_s16le <file>.wav`]);
  }
}

/** Undefined for a project whose settings ask for no sound, or that has nothing to hear. */
export async function makeSound(project: Project, { voice, log }: MakeOptions = {}): Promise<MadeSound | undefined> {
  const { sound, timeline, scene, components } = project;
  if (sound === undefined) return undefined;
  const length = samplesIn(timeline.duration);
  const made: MadeSound = {};
  if (voice !== undefined) {
    const beats = timeline.chapters.flatMap((c) => c.beats).flatMap((beat) => {
      const speech = voice.beats.get(beat.id);
      return speech === undefined ? [] : [{ start: beat.start, end: beat.end, pcm: speech.pcm }];
    });
    const track = layVoiceTrack(beats, 0, Math.ceil(timeline.duration * VOICE_SAMPLE_RATE), VOICE_SAMPLE_RATE);
    made.voice = layVoice(resample(track, VOICE_SAMPLE_RATE, 48000, length));
  }
  if (sound.bed !== undefined) {
    const library = await bedLibrary(sound.bed, log);
    made.bed = await rawBed(sound.bed, timeline.duration, library);
    const footage = soundRuns(scene, components).map((run) => ({ start: run.time, end: run.time + run.duration }));
    layBed(made.bed, sound.bed.plan, sound.bed.score?.loudness ?? -26, { bloom: sound.bed.score?.cadence.bloom ?? 0, footage });
  }
  if (sound.effects.length > 0) {
    made.effects = silence(length);
    const sounds = new EffectSounds(sound.engine, decodeRecording);
    for (const { effect, time, semitones } of sound.effects) mixInto(made.effects, sounds.get(effect, semitones), samplesIn(time));
  }
  return Object.keys(made).length > 0 ? made : undefined;
}
