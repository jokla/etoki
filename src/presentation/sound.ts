/**
 * The Bed and Sound effects of a Presentation, played with Web Audio beside the voice. What the Bed plays is in music.ts; here it
 * comes up in a Pause and between Beats, and goes down under the voice and under a Sound effect, which plays as the Beat's clock
 * passes it. One context for all, woken by the presenter's first tap or key (file-sound.ts).
 */
import { awaitPresenter, presenterContext } from '../picture/file-sound.ts';
import type { PresentationSound } from '../sound/presentation.ts';
import { JOIN, Loops, musicAt, Shelf, Track } from './music.ts';
import type { Phase } from './player.ts';

export interface EmbeddedSound extends PresentationSound {
  /** Base64: the Bed's loops and the pieces of its track as AAC in an .m4a each, and every Sound effect as WAV, by name. */
  music?: { loops: Record<string, string>; track: string[] };
  sounds: Record<string, string>;
}

export interface Moment {
  /** The Beat's place among all, and its id. */
  beat: number;
  beatId: string;
  phase: Phase;
  /** Seconds on the timeline's clock: where the picture is, which for a settled Beat is its end, and how far the Beat has got. */
  time: number;
  clock: number;
  /** Seconds into the Beat. */
  elapsed: number;
  /** Whether the Beat's clock runs, and whether its voice is on. */
  running: boolean;
  voice: boolean;
  /** Whether the presenter holds the Beat in the middle. */
  paused: boolean;
  /** Whether the presenter has started, and whether Autoplay is on. */
  begun: boolean;
  autoplaying: boolean;
}

/** Seconds that the Bed takes to be silent when it is turned off, or the page is hidden. */
const OFF = 0.3;
/** Seconds that a silence takes to come and to go. */
const [GONE, BACK] = [0.4, 0.15];

/** Beats and silences that meet are not further apart than this, in seconds. */
const EDGE = 0.01;

const within = (spans: readonly { start: number; end: number }[], time: number) => spans.some((s) => time >= s.start && time < s.end);

/** How loud a loop of the Bed is, how much it gives way (0 to 1), and how fast it goes there. */
export function bedAt(bed: NonNullable<PresentationSound['bed']>, { time, running, voice, paused, begun }: Pick<Moment, 'time' | 'running' | 'voice' | 'paused' | 'begun'>, on: boolean): { level: number; away: number; seconds: number } {
  const { duck, speech, silences, footage, alone, aloneFades } = bed;
  if (!begun || !on) return { level: 0, away: 0, seconds: OFF };
  // After a silent Beat the presenter waits without music too, and before one it goes on, until they step. Before one that opens the explainer there is none to go on.
  if (running ? within(silences, time) : silences.some((s) => (time > s.start + EDGE || s.start <= EDGE) && time < s.end + EDGE)) return { level: 0, away: 0, seconds: GONE };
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

/** Whether the presenter has left what was being played: held it, gone back, or skipped some of it. A Beat that settles, and the one after it that plays, is going on. */
export function leaves(before: Pick<Moment, 'beat' | 'elapsed' | 'running'>, { beat, elapsed, phase, paused }: Pick<Moment, 'beat' | 'elapsed' | 'phase' | 'paused'>): boolean {
  if (paused) return true;
  if (beat === before.beat) return elapsed < before.elapsed - 0.05 || (before.running && elapsed > before.elapsed + 0.5);
  return beat !== before.beat + 1 || phase === 'ready';
}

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

/** A Sound effect that is heard: `from` is the second of it that was played at `at`, on the context's clock, and `lasts` how many seconds from there on are loud enough for the Bed to stay down. */
interface Heard {
  gain: GainNode;
  buffer: AudioBuffer;
  rate: number;
  from: number;
  at: number;
  lasts: number;
}
type Held = Pick<Heard, 'buffer' | 'rate' | 'from' | 'lasts'>;
/** With less of it left than this, in seconds, a Sound effect is over. */
const OVER = 0.01;

interface Nodes {
  context: AudioContext;
  /** All of the Bed: on or off. */
  music: GainNode;
  /** A loop's way: room for the voice, its level, and down under a Sound effect. */
  under: BiquadFilterNode;
  level: GainNode;
  dip: GainNode;
  effects: GainNode;
  loops?: Loops;
  track?: Track;
}

class Player {
  on = true;
  readonly #data: EmbeddedSound;
  readonly #loops: Shelf;
  readonly #track: Shelf;
  readonly #sounds = new Map<string, AudioBuffer>();
  #nodes: Nodes | undefined;
  #aim = '';
  /** Whether the Bed is stepped by hand and in a silence. */
  #silent = false;
  #last: Moment | undefined;
  /** The ending has been heard from where the presenter came to it: what is left of it plays by itself. */
  #closing = false;
  /** Until when the Bed stays down for Sound effects, on the context's clock. */
  #downUntil = 0;
  /** The Sound effects that are heard now. */
  readonly #heard = new Map<AudioBufferSourceNode, Heard>();
  /** Those that a Pause has stopped, each from where it goes on. */
  #held: { beatId: string; effects: Held[] } | undefined;
  /** How far Sound effects have got, and whether the Beat has run on since without the browser allowing any. */
  #before: { beatId: string; elapsed: number } | undefined;
  #waited = false;

  constructor(data: EmbeddedSound, decode: (base64: string) => Uint8Array<ArrayBuffer>, failed: () => void) {
    this.#data = data;
    awaitPresenter();
    // A hidden page draws no frames, so nothing else would tell the Bed.
    document.addEventListener('visibilitychange', () => this.#open());
    // One that only decodes needs no leave from the presenter, so everything is ready before it is asked for.
    const reader = new OfflineAudioContext(2, 1, 48000);
    const read = (base64: string) => reader.decodeAudioData(decode(base64).buffer).catch((error: unknown) => {
      failed();
      throw error;
    });
    const { bed, music } = data;
    this.#loops = new Shelf(async (name) => {
      const buffer = await read(music!.loops[name]!);
      const { from, to } = bed!.loops[name]!;
      closeLoop([buffer.getChannelData(0), buffer.getChannelData(buffer.numberOfChannels - 1)], from * buffer.sampleRate, to * buffer.sampleRate);
      return buffer;
    });
    this.#track = new Shelf((name) => read(music!.track[Number(name)]!));
    for (const [name, base64] of Object.entries(data.sounds)) read(base64).then((buffer) => this.#sounds.set(name, buffer), () => undefined);
  }

  /** Call for every frame. */
  follow(moment: Moment): void {
    const { beatId, elapsed, running } = moment;
    const last = this.#last;
    const left = last !== undefined && leaves(last, moment);
    if (left) {
      const heard = this.#hush();
      if (heard.length > 0 && moment.paused && last.beatId === beatId) this.#held = { beatId, effects: heard };
    }
    this.#last = moment;
    this.#fetch(moment);
    const nodes = this.#open();
    if (nodes === undefined) {
      // Safari takes a few frames to begin after the presenter's first tap, and the first Beat runs already.
      this.#waited ||= running;
      return;
    }
    const from = playsFrom(this.#before, moment, this.#waited);
    this.#before = { beatId, elapsed };
    this.#waited = false;
    this.#turn(nodes, moment, last);
    if (!moment.paused && this.#held !== undefined) {
      // Whoever goes on after a Pause hears the rest of it. Whoever goes elsewhere does not.
      if (this.#held.beatId === beatId && last?.paused === true && running) for (const effect of this.#held.effects) this.#play(nodes, effect);
      this.#held = undefined;
    }
    // In the frame in which a Beat settles by itself, its clock has passed something too.
    const settling = !left && last?.running === true && last.beatId === beatId && moment.phase === 'settled';
    if ((!running && !settling) || !this.on) return;
    for (const { sound, rate, heard } of passed(this.#data.effects[beatId] ?? [], from, elapsed)) {
      const buffer = this.#sounds.get(sound);
      if (buffer === undefined) continue;
      this.#play(nodes, { buffer, rate, from: 0, lasts: heard });
    }
  }

  /** Plays a Sound effect, or the rest of one: then it comes in softly, for it may begin anywhere in a wave. The Bed goes down for it. */
  #play(nodes: Nodes, { buffer, rate, from, lasts }: Held): void {
    const { context, effects } = nodes;
    const source = context.createBufferSource();
    source.buffer = buffer;
    source.playbackRate.value = rate;
    const gain = context.createGain();
    if (from > 0) {
      gain.gain.value = 0;
      gain.gain.setTargetAtTime(1, context.currentTime, LEFT / 5);
    }
    source.connect(gain).connect(effects);
    this.#heard.set(source, { gain, buffer, rate, from, lasts, at: context.currentTime });
    source.addEventListener('ended', () => {
      this.#heard.delete(source);
      gain.disconnect();
    });
    source.start(0, from);
    if (lasts > 0) this.#dip(nodes, lasts);
  }

  /** The Sound effects that are heard now go out. Returns what is left of each. In a Pause this is asked for in every frame, mostly with none. */
  #hush(): Held[] {
    if (this.#heard.size === 0) return [];
    const stopped: Held[] = [];
    for (const [source, { gain, buffer, rate, from, at, lasts }] of this.#heard) {
      const now = gain.context.currentTime;
      const got = from + (now - at) * rate;
      if (got < buffer.duration - OVER) stopped.push({ buffer, rate, from: got, lasts: Math.max(0, lasts - (now - at)) });
      gain.gain.setTargetAtTime(0, now, LEFT / 5);
      source.stop(now + LEFT);
    }
    this.#heard.clear();
    this.#downUntil = 0;
    if (this.#nodes !== undefined) this.#dip(this.#nodes, LEFT);
    return stopped;
  }

  /** The Bed goes down while a Sound effect is heard. The video's own Bed does so already. */
  #dip({ dip, context }: Nodes, seconds: number): void {
    const { bed } = this.#data;
    if (bed === undefined) return;
    const { gain, down, up } = bed.duck.effect;
    const now = context.currentTime;
    this.#downUntil = Math.max(this.#downUntil, now + seconds);
    dip.gain.cancelScheduledValues(now);
    dip.gain.setTargetAtTime(gain, now, down / 3);
    dip.gain.setTargetAtTime(1, this.#downUntil, up / 3);
  }

  toggle(): void {
    this.on = !this.on;
    // What is sounding stops too.
    if (this.#nodes !== undefined) this.#nodes.effects.gain.setTargetAtTime(this.on ? 1 : 0, this.#nodes.context.currentTime, 0.02);
    this.#open();
  }

  /** What is played in this Beat and the next one is read before it is wanted. */
  #fetch({ beat, clock, autoplaying }: Moment): void {
    const { bed } = this.#data;
    if (bed === undefined) return;
    const near = [beat, beat + 1].flatMap((i) => bed.beats[i] ?? []);
    this.#loops.keep(autoplaying && bed.track.length > 0 ? [] : [...new Set(near.flatMap(({ loop, reveal }) => (reveal === undefined ? [loop] : [reveal.before, loop])))]);
    const ending = beat >= bed.beats.length - 2;
    if (bed.track.length === 0) return;
    this.#track.keep(autoplaying ? Track.around(bed.track, clock).map(String) : ending ? [...new Set([...Track.around(bed.track, bed.ending), ...Track.around(bed.track, Math.max(clock, bed.ending))])].map(String) : []);
  }

  /** The sound's nodes, once the presenter has let the page play sound. */
  #open(): Nodes | undefined {
    const context = presenterContext();
    if (context === undefined || context.state !== 'running') return undefined;
    const { bed } = this.#data;
    if (this.#nodes === undefined) {
      const [music, level, dip, effects] = [context.createGain(), context.createGain(), context.createGain(), context.createGain()];
      const under = context.createBiquadFilter();
      level.gain.value = 0;
      under.type = 'peaking';
      under.gain.value = 0;
      if (bed !== undefined) [under.frequency.value, under.Q.value] = [bed.duck.under.frequency, bed.duck.under.q];
      under.connect(level).connect(dip).connect(music).connect(context.destination);
      effects.connect(context.destination);
      this.#nodes = { context, music, level, under, dip, effects, ...(bed !== undefined ? { loops: new Loops(context, under, bed, this.#loops), track: new Track(context, music, bed, this.#track) } : {}) };
    }
    this.#nodes.music.gain.setTargetAtTime(this.on && !document.hidden ? 1 : 0, context.currentTime, OFF / 3);
    return this.#nodes;
  }

  #turn({ context, loops, track, level: loud, under }: Nodes, moment: Moment, last: Moment | undefined): void {
    const { bed } = this.#data;
    if (bed === undefined || loops === undefined || track === undefined) return;
    const { level, away, seconds } = bedAt(bed, moment, this.on && !document.hidden);
    const what = musicAt(bed, moment);
    const shown = !moment.begun ? 'none' : 'track' in what ? 'video' : what.loop;
    if (document.body.dataset.etokiMusic !== shown) document.body.dataset.etokiMusic = shown;
    if ('track' in what) {
      loops.stop();
      if (moment.paused || !moment.begun) track.stop();
      else if (moment.beat === bed.beats.length - 1 && moment.phase === 'settled') {
        // The presenter has come to the end, and the music goes on to its own.
        if (last?.phase !== 'settled' || last.beat !== moment.beat) this.#closing = false;
        track.follow(this.#closing ? undefined : moment.clock);
        this.#closing ||= track.playing;
      } else track.follow(moment.clock);
    } else {
      track.stop();
      // Out of a silence the new part comes in by itself. What was played before it would else be heard again until the next beat.
      if (level > 0 && this.#silent && loops.name !== what.loop) loops.stop(JOIN);
      if (level > 0) loops.play(what.loop, what.landing);
      this.#silent = level === 0;
    }
    const aim = `${level} ${away}`;
    if (aim === this.#aim) return;
    this.#aim = aim;
    document.body.dataset.etokiBed = level === 0 ? 'silent' : away > 0 ? 'under' : 'up';
    // Three of these constants are 95% of the way.
    loud.gain.setTargetAtTime(level, context.currentTime, seconds / 3);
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
