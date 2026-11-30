/**
 * A voice engine for tests: deterministic word timings and a tone instead of speech, so
 * voiced timing can be tested without a browser or the model.
 */
import { VOICE_SAMPLE_RATE, type EngineWord, type SpeakRequest, type VoiceEngine } from './engine.ts';

export interface FakeVoiceOptions {
  /**
   * The timings to return for a request, seconds from the start of the speech (text
   * defaults to the request's words). By default each word takes 0.4 s after 0.1 s of
   * leading silence, with 0.1 s between words.
   */
  timings?: (request: SpeakRequest) => { text?: string; start: number; end: number | null }[];
  /** Silence after the last word, in seconds (default 0.2). */
  trailingSilence?: number;
}

const TONE_HZ = 440;

export function fakeVoiceEngine(options: FakeVoiceOptions = {}): VoiceEngine & { requests: SpeakRequest[] } {
  const requests: SpeakRequest[] = [];
  const trailing = options.trailingSilence ?? 0.2;
  return {
    name: 'fake',
    requests,
    async speak(request) {
      requests.push(request);
      const timed: { text?: string; start: number; end: number | null }[] =
        options.timings?.(request) ?? request.words.map((_, i) => ({ start: 0.1 + 0.5 * i, end: 0.5 + 0.5 * i }));
      const words: EngineWord[] = timed.map((w, i) => ({ text: w.text ?? request.words[i] ?? '', start: w.start, end: w.end }));
      // The tone sounds from each word's start to its end (or to the next word, when it has none).
      const ends = words.map((w, i) => w.end ?? words[i + 1]?.start ?? w.start + 0.4);
      const length = Math.max(0, ...ends) + trailing;
      const pcm = new Int16Array(Math.round(length * VOICE_SAMPLE_RATE));
      words.forEach((w, i) => {
        for (let s = Math.round(w.start * VOICE_SAMPLE_RATE); s < Math.round(ends[i]! * VOICE_SAMPLE_RATE); s++) {
          pcm[s] = Math.round(8000 * Math.sin((2 * Math.PI * TONE_HZ * s) / VOICE_SAMPLE_RATE)) || 1;
        }
      });
      return { pcm, words };
    },
    async close() {},
  };
}
