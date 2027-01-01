/**
 * The Bed of a Presentation. Stepped by hand, it is a loop that goes round for as long as the presenter talks, and gives way to
 * another on the next beat when the story's mood changes. With Autoplay, and in the last Beat, nobody waits for anybody: then it
 * is the video's own Bed, which stays with the Beat's clock.
 */
import type { PresentationSound } from '../sound/presentation.ts';
import type { Moment } from './sound.ts';

type Bed = NonNullable<PresentationSound['bed']>;

/** What is played at a moment: the video's Bed, or a loop by its name. */
export function musicAt({ beats, track }: Pick<Bed, 'beats' | 'track'>, { beat, phase, elapsed, autoplaying }: Pick<Moment, 'beat' | 'phase' | 'elapsed' | 'autoplaying'>): { track: true } | { loop: string; landing: boolean } {
  // A preview has only the loops.
  if (track.length > 0 && (autoplaying || (beat === beats.length - 1 && phase !== 'ready'))) return { track: true };
  const { loop, reveal } = beats[beat]!;
  // While the presenter waits before a reveal, the music does too, and it lands on the Beat's first word.
  if (phase === 'settled') return { loop: beats[beat + 1]?.reveal?.before ?? loop, landing: false };
  if (reveal === undefined) return { loop, landing: false };
  return phase === 'ready' || elapsed < reveal.at ? { loop: reveal.before, landing: false } : { loop, landing: true };
}

/** When a loop that began at `begun` comes to its next beat, a moment after `now`: there the next one takes over. */
export const nextBeat = (begun: number, now: number, beat: number): number => (beat === 0 ? now : begun + Math.ceil((now + 0.02 - begun) / beat) * beat);

/** Two loops of one section are the same music, with fewer playing in one. */
const sectionOf = (name: string) => name.split(' ')[0];

/** How far the track may be from the Beat's clock, in seconds: further, and it starts again where the clock is; less, and it is played this share faster or slower, which nobody hears. */
const ASTRAY = 0.35;
const OFF = 0.04;
const WITH = 0.01;
const CATCH_UP = 0.01;
/** How fast to play what is `off` seconds behind the clock. */
export const speedFor = (off: number, speed: number): number => (Math.abs(off) > OFF ? 1 + Math.sign(off) * CATCH_UP : Math.abs(off) < WITH ? 1 : speed);

/** Seconds: one loop goes out as the next comes in, one piece of the track turns into the next, and the track comes and goes. */
const CROSS = 0.25;
export const JOIN = 0.01;
const COME = 0.3;
/** So long before its end, a piece of the track is followed by the next, and no longer played faster or slower. */
const AHEAD = 2;

interface Playing {
  source: AudioBufferSourceNode;
  gain: GainNode;
  /** When it begins to come in, on the context's clock, and how many seconds that takes. */
  comes: number;
  fade: number;
}

/** Decoded sounds, of which only those in use are kept: all of them would be too much for a tablet. */
export class Shelf {
  readonly #read: (name: string) => Promise<AudioBuffer>;
  readonly #held = new Map<string, AudioBuffer | undefined>();
  constructor(read: (name: string) => Promise<AudioBuffer>) {
    this.#read = read;
  }

  /** Keep these and no others, and read those that are missing. */
  keep(names: readonly string[]): void {
    for (const name of [...this.#held.keys()]) if (!names.includes(name)) this.#held.delete(name);
    for (const name of names) {
      if (this.#held.has(name)) continue;
      this.#held.set(name, undefined);
      void this.#read(name).then((buffer) => {
        if (this.#held.has(name)) this.#held.set(name, buffer);
      }, () => undefined);
    }
  }

  get(name: string): AudioBuffer | undefined {
    return this.#held.get(name);
  }
}

function play(context: AudioContext, buffer: AudioBuffer, to: AudioNode, at: number, from: number, fade: number): Playing {
  const [source, gain] = [context.createBufferSource(), context.createGain()];
  source.buffer = buffer;
  gain.gain.setValueAtTime(0, 0);
  gain.gain.setValueAtTime(0, at);
  gain.gain.linearRampToValueAtTime(1, at + fade);
  source.connect(gain).connect(to);
  source.start(at, from);
  source.addEventListener('ended', () => gain.disconnect());
  return { source, gain, comes: at, fade };
}

function stop({ source, gain, comes, fade: coming }: Playing, at: number, fade: number): void {
  const share = Math.max(0, Math.min(1, (at - comes) / coming));
  gain.gain.cancelScheduledValues(at);
  // One that still comes in goes out from as loud as it has become.
  if (share < 1) gain.gain.linearRampToValueAtTime(share, at);
  else gain.gain.setValueAtTime(1, at);
  gain.gain.linearRampToValueAtTime(0, at + fade);
  source.stop(at + fade);
}

/** Plays one loop after the other. */
export class Loops {
  readonly #context: AudioContext;
  readonly #to: AudioNode;
  readonly #bed: Bed;
  readonly #shelf: Shelf;
  /** Heard from `starts` on, as if its first bar had begun at `begun`. */
  #now: (Playing & { name: string; starts: number; begun: number }) | undefined;

  constructor(context: AudioContext, to: AudioNode, bed: Bed, shelf: Shelf) {
    [this.#context, this.#to, this.#bed, this.#shelf] = [context, to, bed, shelf];
  }

  /** `landing`: at once, for the story turns now. */
  play(name: string, landing: boolean): void {
    const before = this.#now;
    if (before?.name === name) return;
    const buffer = this.#shelf.get(name);
    if (buffer === undefined) return;
    const now = this.#context.currentTime;
    // The one that came last has not begun yet: it must not be cut off in the middle of nothing.
    if (before !== undefined && now < before.starts) return;
    const { from, to } = this.#bed.loops[name]!;
    const at = before === undefined || landing ? now : nextBeat(before.begun, now, this.#bed.beat);
    const same = before !== undefined && !landing && sectionOf(before.name) === sectionOf(name);
    const into = same ? (at - before.begun) % (to - from) : 0;
    const next = play(this.#context, buffer, this.#to, at, from + into, same || before === undefined ? CROSS : JOIN);
    [next.source.loop, next.source.loopStart, next.source.loopEnd] = [true, from, to];
    if (before !== undefined) stop(before, at, CROSS);
    this.#now = { ...next, name, starts: at, begun: at - into };
  }

  get name(): string | undefined {
    return this.#now?.name;
  }

  stop(fade = CROSS): void {
    const now = this.#context.currentTime;
    if (this.#now !== undefined) {
      if (now < this.#now.starts) this.#now.source.stop();
      else stop(this.#now, now, fade);
    }
    this.#now = undefined;
  }
}

/** Plays the video's Bed, piece by piece, where the clock is. */
export class Track {
  readonly #context: AudioContext;
  readonly #to: AudioNode;
  readonly #pieces: Bed['track'];
  readonly #shelf: Shelf;
  /** `from` is where on the timeline it was at `since`, on the context's clock. */
  #now: (Playing & { piece: number; from: number; since: number; speed: number }) | undefined;
  #next: (Playing & { at: number }) | undefined;
  /** Where the clock was last. */
  #clock: number | undefined;

  constructor(context: AudioContext, to: AudioNode, { track }: Bed, shelf: Shelf) {
    [this.#context, this.#to, this.#pieces, this.#shelf] = [context, to, track, shelf];
  }

  get playing(): boolean {
    return this.#now !== undefined;
  }

  /** The pieces that are heard from a time on, by their place. */
  static around(pieces: Bed['track'], time: number): number[] {
    const at = Math.max(0, pieces.findLastIndex(({ start }) => start <= time));
    return [at, at + 1].filter((i) => i < pieces.length);
  }

  #endOf(piece: number): number {
    const { start, from, to } = this.#pieces[piece]!;
    return start + to - from;
  }

  #position(): number {
    const { from, since, speed } = this.#now!;
    return from + (this.#context.currentTime - since) * speed;
  }

  /** Call for every frame. `clock`: where it is to be; left out, it plays on to its end by itself. */
  follow(clock?: number): void {
    const now = this.#context.currentTime;
    // While the clock waits, as for a voice that is late, the music goes on: going back to it again and again would be heard.
    const waits = clock !== undefined && clock === this.#clock;
    this.#clock = clock;
    if (this.#now !== undefined && this.#next !== undefined && now >= this.#next.at) {
      const piece = this.#now.piece + 1;
      this.#now = { ...this.#next, piece, from: this.#pieces[piece]!.start, since: this.#next.at, speed: this.#now.speed };
      this.#next = undefined;
    }
    if (this.#now !== undefined && this.#position() >= this.#endOf(this.#now.piece)) this.#now = undefined;
    if (clock !== undefined && (this.#now === undefined || (!waits && Math.abs(clock - this.#position()) > ASTRAY))) this.#start(clock);
    if (this.#now === undefined) return;
    // Nobody waits for the ending, so its last chords are heard at their own pitch.
    if (clock === undefined && this.#next === undefined) this.#pace(1);
    const left = (this.#endOf(this.#now.piece) - this.#position()) / this.#now.speed;
    if (left < AHEAD) this.#queue(now + left);
    else if (clock !== undefined && !waits) this.#pace(speedFor(clock - this.#position(), this.#now.speed));
  }

  #start(clock: number): void {
    const [piece] = Track.around(this.#pieces, clock);
    const buffer = this.#shelf.get(String(piece));
    if (piece === undefined || buffer === undefined || clock >= this.#endOf(piece) - JOIN) return;
    const again = this.playing;
    this.stop(again ? CROSS / 2 : 0);
    const { start, from } = this.#pieces[piece]!;
    const now = this.#context.currentTime;
    this.#now = { ...play(this.#context, buffer, this.#to, now, from + clock - start, clock < 0.1 ? JOIN : again ? CROSS / 2 : COME), piece, from: clock, since: now, speed: 1 };
  }

  #queue(at: number): void {
    const { piece, speed } = this.#now!;
    const buffer = this.#shelf.get(String(piece + 1));
    if (this.#next !== undefined || buffer === undefined) return;
    // Both have the same there, so that one turning into the other is not heard.
    const early = Math.max(this.#context.currentTime, at - JOIN);
    const next = play(this.#context, buffer, this.#to, early, this.#pieces[piece + 1]!.from - (at - early) * speed, at - early);
    next.source.playbackRate.value = speed;
    stop(this.#now!, early, at - early);
    this.#next = { ...next, at };
  }

  #pace(speed: number): void {
    const now = this.#now!;
    if (speed === now.speed) return;
    [now.from, now.since, now.speed] = [this.#position(), this.#context.currentTime, speed];
    // Slowly, for a step in pitch is heard sooner than a slide.
    now.source.playbackRate.setTargetAtTime(speed, now.since, 0.2);
  }

  stop(fade = COME): void {
    const now = this.#context.currentTime;
    // One that is about to follow goes too, or goes out in its place when it has just begun.
    const followed = this.#next !== undefined && now >= this.#next.at;
    if (this.#next !== undefined && !followed) this.#next.source.stop();
    const heard = followed ? this.#next : this.#now;
    if (heard !== undefined) stop(heard, now, fade);
    [this.#now, this.#next] = [undefined, undefined];
  }
}
