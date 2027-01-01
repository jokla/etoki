/**
 * Prepare voice: the async step before loading a voiced project. It speaks every
 * narrated Beat and returns a word timer that has them by Beat, so the
 * timing compiler and project loader stay synchronous and pure.
 */
import { CueSyntaxError, parseNarration } from '../script/cues.ts';
import type { Script } from '../script/schema.ts';
import type { VoiceSettings } from '../project/settings.ts';
import { ProjectError } from '../project/problems.ts';
import type { WordTimer, WordTiming } from '../timing/word-timer.ts';
import type { SpeechCache } from './cache.ts';
import { VOICE_MOODS } from './mood.ts';
import { pronunciationsUsed } from './pronounce.ts';
import { VOICE_SAMPLE_RATE, type SpeakRequest, type Speech, type VoiceEngine } from './engine.ts';

/** One Beat's speech: its audio and its word timings, in seconds from the Beat's start. */
export interface BeatSpeech {
  beatId: string;
  /** 16-bit mono PCM at VOICE_SAMPLE_RATE, starting at the Beat's start. */
  pcm: Int16Array;
  words: WordTiming[];
}

export interface PreparedVoice {
  settings: VoiceSettings;
  /** The engine's name: the cache's, or the opened engine's; undefined when neither is known. */
  engine?: string;
  /** Word timings for the timing compiler. */
  timer: WordTimer;
  /** Each narrated Beat's speech, by Beat id. */
  beats: Map<string, BeatSpeech>;
  /** How many Beats the engine spoke. */
  spoken: number;
  /** How many Beats came from the speech cache. */
  cached: number;
}

export interface PrepareVoiceOptions {
  /** Opens the engine; called only when a Beat has to be spoken, and closed afterwards. */
  openEngine: () => Promise<VoiceEngine>;
  /** Prefixes problems, such as the Script's file name. */
  source?: string;
  /** Speech already spoken; Beats found here are not spoken again, and new speech is added. */
  cache?: SpeechCache;
}

/**
 * Speak every narrated Beat of `script` with `settings`. Throws ProjectError naming the
 * Beat when the engine's words do not match Etoki's. Beats whose narration does not parse
 * are skipped: loading the project reports them.
 */
export async function prepareVoice(script: Script, settings: VoiceSettings, options: PrepareVoiceOptions): Promise<PreparedVoice> {
  const beats = new Map<string, BeatSpeech>();
  let engine: VoiceEngine | undefined;
  const problems: string[] = [];
  let spoken = 0;
  let cached = 0;
  try {
    for (const chapter of script.chapters) {
      let told = chapter.music?.mood;
      for (const beat of chapter.beats) {
        // Also where nothing is said: the Beats after it go on in that mood.
        if (beat.music?.mood !== undefined) told = beat.music.mood;
        let words: string[];
        try {
          words = parseNarration(beat.say ?? '').words;
        } catch (error) {
          if (error instanceof CueSyntaxError) continue;
          throw error;
        }
        if (words.length === 0) continue;
        const pronounce = pronunciationsUsed(words, settings.pronounce);
        const mood = beat.voice?.mood ?? (settings.moods ? told : undefined);
        const speed = settings.speed * (beat.voice?.speed ?? 1) * (mood === undefined ? 1 : VOICE_MOODS[mood].pace);
        const request: SpeakRequest = { words, voice: settings.name, speed: Math.round(speed * 1000) / 1000, ...(mood !== undefined ? { mood } : {}), ...(pronounce !== undefined ? { pronounce } : {}) };
        let speech = options.cache?.get(request);
        if (speech !== undefined) {
          cached++;
        } else {
          engine ??= await options.openEngine();
          speech = await engine.speak(request);
          spoken++;
          if (speech.words.length === words.length) options.cache?.set(request, speech);
        }
        if (speech.words.length !== words.length) {
          problems.push(
            `${options.source !== undefined ? `${options.source}: ` : ''}beat "${beat.id}": the voice spoke ${speech.words.length} words where the narration has ${words.length} ` +
              `(voice: ${speech.words.map((w) => w.text).join(' ')}); rephrase the narration, or report this with the narration`,
          );
          continue;
        }
        const timings = voicedTimings(speech);
        beats.set(beat.id, { beatId: beat.id, pcm: speech.pcm, words: timings });
      }
    }
  } finally {
    await engine?.close();
  }
  if (problems.length > 0) throw new ProjectError(problems);
  const engineName = options.cache?.engine ?? engine?.name;
  const timer: WordTimer = {
    ...(engineName !== undefined ? { source: { kind: 'voice', name: settings.name, speed: settings.speed, engine: engineName } } : {}),
    time(words, beatId = '') {
      if (words.length === 0) return [];
      const found = beats.get(beatId)?.words;
      if (found === undefined) throw new Error(`no speech prepared for "${words.join(' ')}"`);
      return found;
    },
  };
  return { settings, ...(engineName !== undefined ? { engine: engineName } : {}), timer, beats, spoken, cached };
}

/** Below this level (of 32768) a sample counts as silence when trimming the end of speech. */
const SILENCE = 128;

/**
 * Word timings as Etoki uses them: starts as the engine gives them; each end capped at the
 * next word's start; a last word without an end ends where the speech does, trailing
 * silence trimmed.
 */
function voicedTimings(speech: Speech): WordTiming[] {
  const { words } = speech;
  return words.map((w, i) => {
    const next = words[i + 1];
    let end = next !== undefined ? Math.min(w.end ?? next.start, next.start) : (w.end ?? speechEnd(speech.pcm));
    end = Math.max(end, w.start);
    return { text: w.text, start: w.start, end };
  });
}

function speechEnd(pcm: Int16Array): number {
  let last = pcm.length - 1;
  while (last >= 0 && Math.abs(pcm[last]!) < SILENCE) last--;
  return (last + 1) / VOICE_SAMPLE_RATE;
}
