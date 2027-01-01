/**
 * The Bed and Sound effects of a Presentation, played with Web Audio beside the voice. The Bed goes round for as long as the
 * presenter talks, comes up in a Pause and between Beats, and goes down under the voice; a Sound effect plays as the Beat's clock
 * passes it. One context for all, woken by the presenter's first tap or key (file-sound.ts).
 */
import { awaitPresenter, presenterContext } from '../picture/file-sound.ts';
import type { PresentationSound } from '../sound/presentation.ts';

export interface EmbeddedSound extends PresentationSound {
  /** Base64: the Bed as AAC in an .m4a, and every Sound effect as WAV, by name. */
  loop?: string;
  sounds: Record<string, string>;
}

export interface Moment {
  beatId: string;
  /** Seconds on the timeline's clock, and into the Beat. */
  time: number;
  elapsed: number;
  /** Whether the Beat's clock runs, and whether its voice is on. */
  running: boolean;
  voice: boolean;
  /** Whether the presenter holds the Beat in the middle. */
  paused: boolean;
  /** Whether the presenter has started, and whether the Script is over. */
  begun: boolean;
  over: boolean;
}

/** Seconds that the Bed takes to be silent when it is turned off, or the page is hidden. */
const OFF = 0.3;
/** Seconds that a silence before a reveal takes to come and to go. */
const [GONE, BACK] = [0.4, 0.15];

const within = (spans: readonly { start: number; end: number }[], time: number) => spans.some((s) => time >= s.start && time < s.end);

/** How loud the Bed is, how much it gives way (0 to 1), and how fast it goes there. */
export function bedAt(bed: NonNullable<PresentationSound['bed']>, { time, running, voice, paused, begun, over }: Omit<Moment, 'beatId' | 'elapsed'>, on: boolean, hidden: boolean): { level: number; away: number; seconds: number } {
  const { duck, speech, silences, footage, alone, aloneFades, ends, fade } = bed;
  if (!begun || !on || hidden) return { level: 0, away: 0, seconds: OFF };
  if (over || time >= ends) return { level: 0, away: 0, seconds: fade };
  if (running && within(silences, time)) return { level: 0, away: 0, seconds: GONE };
  // Held in the middle, such a video goes on without music too.
  if ((running || paused) && alone.some((s) => time >= s.start - aloneFades.gone && time < s.end)) return { level: 0, away: 0, seconds: aloneFades.gone };
  // It goes down a little before the voice comes, as in the video.
  const spoken = running && voice && speech.some((s) => time >= s.start - duck.down && time < s.end);
  const back = running && silences.some((s) => time >= s.end && time < s.end + 2 * BACK);
  const level = (spoken ? 1 : duck.lift) * (running && within(footage, time) ? duck.footage : 1);
  return { level, away: spoken ? 1 : 0, seconds: back ? BACK : spoken ? duck.down : duck.up };
}

/** The Sound effects that the clock passes between two moments of the same Beat. */
export function passed<T extends { at: number }>(effects: readonly T[], from: number, to: number): T[] {
  return effects.filter(({ at }) => at >= from && at < to);
}

/** So many seconds late, a Sound effect is still played when the browser let the page play sound only after its Cue. */
const LATE = 0.25;

/**
 * From where in its Beat a frame plays Sound effects, up to `elapsed`: from where they had got to `before`, or from the start of a
 * Beat that has just begun or goes back there. `waited`: the browser allowed no sound until now, so what is long past is left out.
 */
export function playsFrom(before: { beatId: string; elapsed: number } | undefined, { beatId, elapsed }: Pick<Moment, 'beatId' | 'elapsed'>, waited: boolean): number {
  const from = before !== undefined && before.beatId === beatId && before.elapsed <= elapsed ? before.elapsed : 0;
  return waited ? Math.max(from, elapsed - LATE) : from;
}

/** Seconds that a Sound effect takes to be silent when what it belongs to is left. */
const LEFT = 0.25;

/** Whether the presenter has left what was being played: held it, gone back, or skipped some of it. From one Beat's end to the next one's start is going on. */
export const leaves = (before: number, { time, paused }: Pick<Moment, 'time' | 'paused'>): boolean => paused || time < before - 0.05 || time > before + 0.5;

/** Samples over which the end of the loop turns into what comes before its beginning. */
const SEAM = 2400;

/**
 * Coding changes the two ends of a loop differently, which could tick each time round. So the end turns into what was coded
 * just before the beginning, and the beginning then follows on from itself. In place.
 */
export function closeLoop(sides: readonly Float32Array[], from: number, to: number): void {
  const [first, last] = [Math.round(from), Math.round(to)];
  const count = Math.min(SEAM, first);
  for (const side of new Set(sides)) {
    for (let i = 1; i <= count; i++) {
      const share = 1 - (i - 1) / count;
      side[last - i] = side[last - i]! * (1 - share) + side[first - i]! * share;
    }
  }
}

interface Nodes {
  context: AudioContext;
  gain: GainNode;
  under: BiquadFilterNode;
  effects: GainNode;
}

class Player {
  on = true;
  readonly #data: EmbeddedSound;
  #loop: AudioBuffer | undefined;
  readonly #sounds = new Map<string, AudioBuffer>();
  #nodes: Nodes | undefined;
  #aim = '';
  #last: Moment | undefined;
  /** The Sound effects that are heard now. */
  readonly #heard = new Map<AudioBufferSourceNode, GainNode>();
  /** How far Sound effects have got, and whether the Beat has run on since without the browser allowing any. */
  #before: { beatId: string; elapsed: number } | undefined;
  #waited = false;

  constructor(data: EmbeddedSound, decode: (base64: string) => Uint8Array<ArrayBuffer>, failed: () => void) {
    this.#data = data;
    awaitPresenter();
    // A hidden page draws no frames, so nothing else would tell the Bed.
    document.addEventListener('visibilitychange', () => {
      if (this.#nodes !== undefined && this.#last !== undefined) this.#turn(this.#nodes, this.#last);
    });
    // One that only decodes needs no leave from the presenter, so everything is ready before it is asked for.
    const reader = new OfflineAudioContext(2, 1, 48000);
    const read = (base64: string) => reader.decodeAudioData(decode(base64).buffer);
    if (data.loop !== undefined) read(data.loop).then((buffer) => {
      if (data.bed !== undefined) closeLoop([buffer.getChannelData(0), buffer.getChannelData(buffer.numberOfChannels - 1)], data.bed.from * buffer.sampleRate, data.bed.to * buffer.sampleRate);
      this.#loop = buffer;
    }, failed);
    for (const [name, base64] of Object.entries(data.sounds)) read(base64).then((buffer) => this.#sounds.set(name, buffer), failed);
  }

  /** Call for every frame. */
  follow(moment: Moment): void {
    const { beatId, elapsed, running } = moment;
    if (this.#last !== undefined && leaves(this.#last.time, moment)) this.#hush();
    this.#last = moment;
    const nodes = this.#open();
    if (nodes === undefined) {
      // Safari takes a few frames to begin after the presenter's first tap, and the first Beat runs already.
      this.#waited ||= running;
      return;
    }
    const from = playsFrom(this.#before, moment, this.#waited);
    this.#before = { beatId, elapsed };
    this.#waited = false;
    this.#turn(nodes, moment);
    if (!running || !this.on) return;
    for (const { sound, rate } of passed(this.#data.effects[beatId] ?? [], from, elapsed)) {
      const buffer = this.#sounds.get(sound);
      if (buffer === undefined) continue;
      const source = nodes.context.createBufferSource();
      source.buffer = buffer;
      source.playbackRate.value = rate;
      const gain = nodes.context.createGain();
      source.connect(gain).connect(nodes.effects);
      this.#heard.set(source, gain);
      source.addEventListener('ended', () => {
        this.#heard.delete(source);
        gain.disconnect();
      });
      source.start();
    }
  }

  /** The Sound effects that are heard now go out. */
  #hush(): void {
    for (const [source, gain] of this.#heard) {
      const now = gain.context.currentTime;
      gain.gain.setTargetAtTime(0, now, LEFT / 5);
      source.stop(now + LEFT);
    }
    this.#heard.clear();
  }

  toggle(): void {
    this.on = !this.on;
    // What is sounding stops too.
    if (this.#nodes !== undefined) this.#nodes.effects.gain.setTargetAtTime(this.on ? 1 : 0, this.#nodes.context.currentTime, 0.02);
  }

  /** The Bed's nodes, once the presenter has let the page play sound. */
  #open(): Nodes | undefined {
    const context = presenterContext();
    if (context === undefined || context.state !== 'running') return undefined;
    if (this.#nodes === undefined) {
      const [gain, under, effects] = [context.createGain(), context.createBiquadFilter(), context.createGain()];
      gain.gain.value = 0;
      under.type = 'peaking';
      under.gain.value = 0;
      under.connect(gain).connect(context.destination);
      effects.connect(context.destination);
      this.#nodes = { context, gain, under, effects };
    }
    return this.#nodes;
  }

  /** The Bed goes round from its first bar when it is first heard, and from then on. */
  #begin({ context, under }: Nodes, bed: NonNullable<PresentationSound['bed']>): void {
    if (this.#loop === undefined) return;
    const source = context.createBufferSource();
    source.buffer = this.#loop;
    source.loop = true;
    [source.loopStart, source.loopEnd] = [bed.from, bed.to];
    under.frequency.value = bed.duck.under.frequency;
    under.Q.value = bed.duck.under.q;
    source.connect(under);
    source.start(0, bed.from);
    // Started once; it needs no more of us.
    this.#loop = undefined;
  }

  #turn(nodes: Nodes, moment: Moment): void {
    const { context, gain, under } = nodes;
    const { bed } = this.#data;
    if (bed === undefined) return;
    const { level, away, seconds } = bedAt(bed, moment, this.on, document.hidden);
    if (level > 0) this.#begin(nodes, bed);
    const aim = `${level} ${away}`;
    if (aim === this.#aim) return;
    this.#aim = aim;
    document.body.dataset.etokiBed = level === 0 ? 'silent' : away > 0 ? 'under' : 'up';
    // Three of these constants are 95% of the way.
    gain.gain.setTargetAtTime(level, context.currentTime, seconds / 3);
    under.gain.setTargetAtTime(away * bed.duck.under.gain, context.currentTime, seconds / 3);
  }
}

let player: Player | undefined;
let failed = false;

/** Whether this browser could not read some of it. */
export const soundFailed = (): boolean => failed;

/** Get the sound ready, with its button among the `toggles` and its key, B. On from the start. */
export function startSound(data: EmbeddedSound, decode: (base64: string) => Uint8Array<ArrayBuffer>, toggles: HTMLElement): void {
  const started = new Player(data, decode, () => (failed = true));
  player = started;
  const button = document.createElement('button');
  button.id = 'sound';
  button.className = 'autoplay';
  button.title = 'Music and Sound effects (B)';
  const show = () => {
    button.textContent = started.on ? '♫ Sound on' : '♫ Sound off';
    button.setAttribute('aria-pressed', String(started.on));
    document.body.dataset.etokiSound = String(started.on);
  };
  const toggle = () => {
    started.toggle();
    show();
  };
  button.addEventListener('click', () => {
    toggle();
    button.blur();
  });
  document.addEventListener('keydown', (event) => {
    if (event.ctrlKey || event.metaKey || event.altKey || event.key.toLowerCase() !== 'b') return;
    event.preventDefault();
    toggle();
  });
  show();
  toggles.append(button);
}

/** Call for every frame. */
export const followSound = (moment: Moment): void => player?.follow(moment);
