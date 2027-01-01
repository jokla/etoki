/**
 * A Beat's speech in a Presentation with sound, played with Web Audio like the Bed and the Sound effects. An audio element would
 * do, but on an iPad it begins some 0.2 s after it is told to. The Beat's clock waits for it and the music does not, so after a few
 * Beats the music had to go back to the clock, and was heard twice. Here they have one clock and begin together.
 */
import { presenterContext } from '../picture/file-sound.ts';

/** What the page asks of a Beat's speech. An audio element has all of it too. */
export type Spoken = Pick<HTMLAudioElement, 'paused' | 'ended' | 'currentTime' | 'duration' | 'play' | 'pause'>;

/** Seconds that it takes to come and go in the middle of a word, so that it does not click. */
const EDGE = 0.005;

export class Speech implements Spoken {
  paused = true;
  ended = false;
  readonly #read: () => Promise<AudioBuffer>;
  readonly #context: () => AudioContext | undefined;
  #reading: Promise<void> | undefined;
  #buffer: AudioBuffer | undefined;
  /** Where it is, or was at `since`, on the context's clock, if it is heard. */
  #at = 0;
  #heard: { source: AudioBufferSourceNode; gain: GainNode; context: AudioContext; since: number } | undefined;

  constructor(read: () => Promise<AudioBuffer>, context: () => AudioContext | undefined = presenterContext) {
    [this.#read, this.#context] = [read, context];
  }

  /** Whether it is wanted soon. It is decoded then, and given up again later: all of them would be too much for a tablet. */
  near(wanted: boolean): void {
    if (wanted) {
      const reading = (this.#reading ??= this.#read().then(
        (buffer) => {
          if (this.#reading !== reading) return;
          this.#buffer = buffer;
          this.#begin();
        },
        // Whoever reads it has said so. The Beat goes on without it.
        () => undefined,
      ));
    } else if (this.paused) [this.#reading, this.#buffer] = [undefined, undefined];
  }

  get duration(): number {
    return this.#buffer?.duration ?? NaN;
  }

  /** Asked for in every frame while it is to be heard, so it begins here too, once the browser allows sound. */
  get currentTime(): number {
    this.#begin();
    if (this.#heard === undefined) return this.#at;
    return Math.min(this.duration, this.#at + this.#heard.context.currentTime - this.#heard.since);
  }

  set currentTime(time: number) {
    this.#silence();
    [this.#at, this.ended] = [time, false];
  }

  play(): Promise<void> {
    [this.paused, this.ended] = [false, false];
    this.near(true);
    this.#begin();
    return Promise.resolve();
  }

  pause(): void {
    this.#at = this.currentTime;
    this.paused = true;
    this.#silence();
  }

  #begin(): void {
    const context = this.#context();
    if (this.paused || this.#heard !== undefined || this.#buffer === undefined || context?.state !== 'running') return;
    const [source, gain, since] = [context.createBufferSource(), context.createGain(), context.currentTime];
    source.buffer = this.#buffer;
    if (this.#at > 0) {
      gain.gain.setValueAtTime(0, since);
      gain.gain.linearRampToValueAtTime(1, since + EDGE);
    }
    source.connect(gain).connect(context.destination);
    source.addEventListener('ended', () => {
      gain.disconnect();
      if (this.#heard?.source !== source) return;
      [this.#at, this.#heard] = [this.duration, undefined];
      [this.paused, this.ended] = [true, true];
    });
    source.start(since, this.#at);
    this.#heard = { source, gain, context, since };
  }

  #silence(): void {
    if (this.#heard === undefined) return;
    const { source, gain, context } = this.#heard;
    this.#heard = undefined;
    const now = context.currentTime;
    gain.gain.cancelScheduledValues(now);
    gain.gain.setValueAtTime(1, now);
    gain.gain.linearRampToValueAtTime(0, now + EDGE);
    source.stop(now + EDGE);
  }
}
