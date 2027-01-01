/**
 * The voice engine interface: every call to a speech engine goes through it, so the
 * real engine (HeadTTS in the render browser, ADR 0005) and the fake one for tests are
 * interchangeable.
 */

import type { Mood } from '../sound/names.ts';

/** Every engine speaks 16-bit mono PCM at this rate (Kokoro's own). */
export const VOICE_SAMPLE_RATE = 24000;

export interface SpeakRequest {
  /** The Beat's Etoki words, in order; the engine must return exactly one timing for each. */
  words: readonly string[];
  /** A Kokoro voice id, such as `af_heart`. */
  voice: string;
  /** 1 is the voice's natural pace. */
  speed: number;
  /** How it is to sound (mood.ts); absent for the voice as it is. Its pace is in `speed` already. */
  mood?: Mood;
  /**
   * What to say instead of a written word: plain words, or Kokoro phonemes between
   * slashes. Only the entries whose word is in `words`; absent when there are none, so
   * the cache key changes only for Beats that use a pronunciation.
   */
  pronounce?: Record<string, string>;
}

/** One word as the engine timed it, in seconds from the start of its speech. */
export interface EngineWord {
  text: string;
  start: number;
  /** Missing when the engine gives no end (HeadTTS, for the last word of a line). */
  end: number | null;
}

export interface Speech {
  /** 16-bit mono PCM at VOICE_SAMPLE_RATE, leading silence included. */
  pcm: Int16Array;
  words: EngineWord[];
}

export interface VoiceEngine {
  /** Names the engine, model, backend and precision: everything that changes the audio bytes. */
  readonly name: string;
  speak(request: SpeakRequest): Promise<Speech>;
  close(): Promise<void>;
}
