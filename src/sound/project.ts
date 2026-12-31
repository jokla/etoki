/** A project's sound as far as it is known before any is made: its Bed's notes and its Sound effects. Part of loading a project. */
import { existsSync, readFileSync } from 'node:fs';
import { relative, resolve } from 'node:path';
import { parse as parseYaml, YAMLParseError } from 'yaml';
import { loadPlugins } from '../plugins/load.ts';
import { closest } from '../project/closest.ts';
import type { BedSettings, ProjectSettings, SoundSettings } from '../project/settings.ts';
import { SETTINGS_FILE } from '../project/settings.ts';
import type { Script } from '../script/schema.ts';
import type { Stage } from '../stage/stage.ts';
import type { Timeline } from '../timing/compile.ts';
import { RATE } from './dsp.ts';
import { EffectSounds, type EffectEngine } from './effects.ts';
import { compose, keyHeard, transposition, type Composition } from './compose.ts';
import type { RecordingSet } from './instruments.ts';
import { lintBed } from './lint.ts';
import { parseKey, type Key } from './notation.ts';
import { placeEffects, type PlacedEffect } from './place-effects.ts';
import { findPluginMusic, isPluginName, type OwnFile, type SoundBook, type SoundPlugin } from './own.ts';
import { holdUntil, planBed, tidy, type BedPlan } from './plan.ts';
import { checkRecording, decodeRecording, RecordingError } from './recording.ts';
import { recordingsFor, ScoreSchema, starterScoreFile, starterScores, type Score } from './score.ts';

/** A Bed as its files have it. */
export interface BedSource {
  /** The Score, or the finished music in its place. */
  score?: Score;
  music?: string;
  /** How messages show its file. */
  shown: string;
  transpose: number;
  key: Key | undefined;
}

export interface ProjectBed extends BedSource {
  plan: BedPlan;
  /** The notes of a Score. */
  composition?: Composition;
}

/** Present in a project whose settings have `sound`. */
export interface ProjectSound {
  bed?: ProjectBed;
  effects: PlacedEffect[];
  engine: EffectEngine;
  /** Those of `effects` that are the project's or a Plugin's, by the name that a Cue gives them. */
  files: ReadonlyMap<string, OwnFile>;
}

/** How long finished music rings after the last word, in seconds. */
const MUSIC_DECAY = 3.5;

const TO_WAV = 'convert it with: ffmpeg -i <file> -ar 48000 -c:a pcm_s16le <file>.wav';

/** What is wrong with finished music that cannot be read. */
export const unreadable = (shown: string, error: RecordingError): string => `${SETTINGS_FILE}: sound.bed.file: "${shown}" cannot be read: ${error.message}; ${TO_WAV}`;

/** Finished music as a Bed, once it is known that it can be played. */
function musicBed(music: string, shown: string, key: Key | undefined, problems: string[]): BedSource | undefined {
  try {
    checkRecording(readFileSync(music));
  } catch (error) {
    if (!(error instanceof RecordingError)) throw error;
    problems.push(unreadable(shown, error));
    return undefined;
  }
  return { music, shown, transpose: 0, key };
}

/** Read what the settings' `bed` names; undefined when there is a problem. */
export function readBed(root: string, bed: BedSettings, plugins: readonly SoundPlugin[], problems: string[]): BedSource | undefined {
  const where = `${SETTINGS_FILE}: sound.bed`;
  let key: Key | undefined;
  if (bed.key !== 'auto') {
    try {
      key = parseKey(bed.key);
    } catch (error) {
      problems.push(`${where}.key: ${(error as Error).message}`);
      return undefined;
    }
  }
  const named = bed.score ?? bed.file!;
  const fromPlugin = isPluginName(named) ? findPluginMusic(named, bed.score !== undefined ? 'yaml' : 'wav', plugins) : undefined;
  if (fromPlugin !== undefined && 'wrong' in fromPlugin) {
    problems.push(`${where}.${bed.score !== undefined ? 'score' : 'file'}: "${named}": ${fromPlugin.wrong}`);
    return undefined;
  }
  if (bed.file !== undefined) {
    if (fromPlugin !== undefined) return musicBed(fromPlugin.file, fromPlugin.shown, key, problems);
    const music = resolve(root, bed.file);
    if (!/\.wav$/i.test(music)) problems.push(`${where}.file: "${bed.file}" is not a WAV file; ${TO_WAV}`);
    else if (!existsSync(music)) problems.push(`${where}.file: "${bed.file}" not found (looked for ${relative(root, music)} in the project folder)`);
    else return musicBed(music, bed.file, key, problems);
    return undefined;
  }
  const name = bed.score!;
  const own = /\.ya?ml$/i.test(name);
  const file = fromPlugin?.file ?? (own ? resolve(root, name) : starterScoreFile(name));
  if (!existsSync(file)) {
    const starters = starterScores();
    const near = closest(name, starters);
    problems.push(own ? `${where}.score: Score file "${name}" not found (looked for ${relative(root, file)} in the project folder)` : `${where}.score: no Score "${name}"${near !== undefined ? `; did you mean "${near}"?` : ''} (Etoki's own: ${starters.join(', ')}; for one of the project, name its file, e.g. "music/${name}.yaml")`);
    return undefined;
  }
  const shown = fromPlugin?.shown ?? (own ? relative(root, file) : `Score "${name}"`);
  const score = readScore(readFileSync(file, 'utf8'), shown, problems);
  if (score === undefined) return undefined;
  const written = parseKey(score.key);
  if (key !== undefined && written === undefined) problems.push(`${where}.key: ${shown} has no key ("none"), so it cannot be played in ${bed.key}; leave key out`);
  else if (key !== undefined && key.mode !== written!.mode) problems.push(`${where}.key: ${shown} is in ${score.key}, and a ${written!.mode} Score cannot be played in a ${key.mode} key; choose a ${written!.mode} key`);
  else return { score, shown, transpose: transposition(score, bed.key), key: keyHeard(score, bed.key) };
  return undefined;
}

export function readScore(text: string, shown: string, problems: string[]): Score | undefined {
  let data: unknown;
  try {
    data = parseYaml(text);
  } catch (error) {
    if (!(error instanceof YAMLParseError)) throw error;
    problems.push(`${shown}: ${error.message}`);
    return undefined;
  }
  const result = ScoreSchema.safeParse(data);
  if (result.success) return result.data;
  problems.push(...result.error.issues.map((issue) => `${shown}: ${issue.path.length > 0 ? issue.path.map(String).join('.') : '(top level)'}: ${issue.message}`));
  return undefined;
}

/** Plan a Bed for a timeline, and give the timeline that has room for its ending. */
export function fitBed(source: BedSource, script: Script, timeline: Timeline, { scriptShown, voiced }: { scriptShown: string; voiced: boolean }, found: { problems: string[]; advice: string[] }): { bed: ProjectBed; timeline: Timeline } {
  const { score, shown } = source;
  const { plan, advice } = planBed(script, timeline, score?.cadence.decaySeconds ?? MUSIC_DECAY, voiced);
  found.advice.push(...advice.map((a) => `${scriptShown}: ${a}`));
  if (score === undefined) return { bed: { ...source, plan }, timeline: holdUntil(timeline, plan.end) };
  const sections = Object.keys(score.sections);
  for (const { id, section } of plan.chapters) {
    if (section === undefined || sections.includes(section)) continue;
    const near = closest(section, sections);
    found.problems.push(`${scriptShown}: chapter "${id}": music.section: ${shown} has no section "${section}"${near !== undefined ? `; did you mean "${near}"?` : ''} (sections: ${sections.join(', ')})`);
  }
  if (found.problems.length > 0) return { bed: { ...source, plan }, timeline };
  const composition = compose(score, plan, source.transpose);
  const lint = lintBed(score, composition, plan);
  found.problems.push(...lint.problems.map((p) => `${shown}: ${p}`));
  found.advice.push(...lint.advice.map((a) => `${shown}: ${a}`));
  return { bed: { ...source, plan, composition }, timeline: holdUntil(timeline, plan.end) };
}

/** Places the Sound effects, and reads the files of those that are the project's or a Plugin's, for one that cannot be played is a problem. */
export function fitEffects(settings: SoundSettings, bed: ProjectBed | undefined, timeline: Timeline, stage: Stage, book: SoundBook, problems: string[]): { sound: ProjectSound; advice: string[] } {
  const { effects: wanted } = settings;
  const engine = wanted?.engine === 'modal' ? 'modal' : 'sfz';
  const { effects, advice } = wanted === undefined || wanted.engine === 'none' ? { effects: [], advice: [] } : placeEffects(timeline, stage, { engine, key: bed?.key, files: book.files });
  const files = new Map([...new Set(effects.map((e) => e.effect))].sort().flatMap((name) => (book.files.has(name) ? [[name, book.files.get(name)!] as const] : [])));
  const sounds = new EffectSounds(engine, decodeRecording, files);
  const unplayable = new Set<string>();
  for (const [name, { shown }] of files) {
    try {
      sounds.get(name);
    } catch (error) {
      if (!(error instanceof RecordingError)) throw error;
      unplayable.add(name);
      problems.push(`${shown} cannot be played: ${error.message}`);
    }
  }
  for (const { effect, beatId, seconds } of effects) {
    if (seconds === undefined || unplayable.has(effect)) continue;
    const lasts = sounds.get(effect)[0].length / RATE;
    if (seconds > lasts + 0.05) problems.push(`beat "${beatId}": {sound ${effect} ${seconds}s}: this sound lasts only ${Math.floor(lasts * 10) / 10} s; write less, or leave the length out`);
  }
  return { sound: { ...(bed !== undefined ? { bed } : {}), effects, engine, files }, advice };
}

/** The timeline, whose last Beat is held until every Sound effect with a length has been heard for that long. They are placed by then, for only the stage knows when a Cue really fires. */
export const holdForEffects = (effects: readonly PlacedEffect[], timeline: Timeline): Timeline =>
  holdUntil(timeline, tidy(Math.max(0, ...effects.map(({ time, seconds }) => (seconds === undefined ? 0 : time + seconds)))));

/** The recorded instruments that settings ask for, for `etoki setup`: none for a Score that has problems, which `etoki check` reports. */
export function recordingsWanted(root: string, { sound, plugins }: ProjectSettings): RecordingSet[] {
  if (sound?.bed === undefined) return [];
  const source = readBed(root, sound.bed, isPluginName(sound.bed.score ?? '') ? loadPlugins(root, plugins, SETTINGS_FILE, []) : [], []);
  return source?.score === undefined ? [] : recordingsFor(source.score);
}
