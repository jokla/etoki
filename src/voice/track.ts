/**
 * The voice track: every Beat's speech laid at the Beat's start on one mono track. Runs in
 * the render page; a Chapter clip lays the same track for its own time range.
 */

/**
 * One Beat's speech on the video's clock. Its PCM is 16-bit mono at the track's sample
 * rate: samples, or their little-endian bytes in base64 on the way into the render page.
 */
export interface TrackBeat<Pcm = Int16Array> {
  /** Seconds from the start of the video. */
  start: number;
  end: number;
  pcm: Pcm;
}

/** Speech that runs past its Beat's end is cut with a fade this long. */
const FADE_SECONDS = 0.01;

/**
 * `samples` samples of the track starting at `from` seconds, as floats. Speech runs from its
 * Beat's start (leading silence included) and is cut at its Beat's end, so a Beat never
 * sounds over the next one.
 */
export function layVoiceTrack(beats: readonly TrackBeat[], from: number, samples: number, sampleRate: number): Float32Array {
  const track = new Float32Array(samples);
  const first = Math.round(from * sampleRate);
  const fade = Math.round(FADE_SECONDS * sampleRate);
  for (const beat of beats) {
    const start = Math.round(beat.start * sampleRate);
    const room = Math.round(beat.end * sampleRate) - start;
    const length = Math.min(beat.pcm.length, room);
    const cut = beat.pcm.length > room;
    for (let i = Math.max(0, first - start); i < length; i++) {
      const at = start + i - first;
      if (at >= samples) break;
      const gain = cut && i >= length - fade ? (length - i) / fade : 1;
      track[at] = (beat.pcm[i]! / 32768) * gain;
    }
  }
  return track;
}
