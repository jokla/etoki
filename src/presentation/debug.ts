/**
 * The debug view of the Presentation: how smoothly it runs on the device it is opened on, which no
 * other machine can tell. The D key shows and hides it, and `#debug` at the end of the address
 * shows it from the start, for a tablet or phone without keys.
 *
 * It says how many frames a second there are and how long the slowest took, how long the page itself
 * worked on each, how often each picture on the stage was drawn and with how many pixels, and how many new
 * pictures a second each playing video gave: one of 30 is seen to jump beside what moves with the screen, however quick the page is. Below that, the same for each
 * Beat that has played, so that one can play a Script through and read afterwards where it was slow.
 * A video can also stop, for a moment or for good, while the page goes on at full speed, so its stops are counted by themselves.
 * While it is hidden, nothing is measured.
 */
import type { PictureStats } from './pictures.ts';

/** Milliseconds between frames from which one is late: a screen of 60 frames a second has then missed one. */
export const LATE = 25;
/** Milliseconds between two updates of what it says, as writing it takes time too. */
const EVERY = 500;
/** Milliseconds without a frame from which the page was hidden, or the device asleep, which says nothing about how it runs. */
const AWAY = 2000;

/** Milliseconds that a playing video shows the same picture from which it has stopped: even one of 10 pictures a second is quicker. */
const STOPPED = 110;

/** The times a video stopped while it should have played. */
export class Stops {
  private count = 0;
  private time = 0;
  private longest = 0;

  /** A picture was on screen for `stayed` ms before the next one came, or before the video was told to stand still. */
  add(stayed: number): void {
    if (stayed < STOPPED) return;
    this.count++;
    this.time += stayed;
    this.longest = Math.max(this.longest, stayed);
  }

  /** Empty while there were none. */
  toString(): string {
    return this.count === 0 ? '' : ` · video stopped ${this.count}×, ${(this.time / 1000).toFixed(1)} s in all, longest ${Math.round(this.longest)} ms`;
  }
}

/** What the frames of a Beat, or of the last moment, came to. */
export class FrameTimes {
  frames = 0;
  late = 0;
  slowest = 0;
  /** Milliseconds: all of the time, and how much of it the page itself worked. */
  private time = 0;
  private work = 0;

  /** A frame came `passed` ms after the one before, which the page had worked on for `work` ms. */
  add(passed: number, work: number): void {
    this.frames++;
    this.time += passed;
    this.work += work;
    if (passed > LATE) this.late++;
    this.slowest = Math.max(this.slowest, passed);
  }

  toString(): string {
    if (this.frames === 0) return '–';
    return `${Math.round((this.frames * 1000) / this.time)} fps · ${this.late} of ${this.frames} late · slowest ${Math.round(this.slowest)} ms · work ${(this.work / this.frames).toFixed(1)} ms`;
  }
}

/** What a playing video shows: the same picture `since` then, in milliseconds, and the Beat that was playing. */
interface Showing {
  since: number;
  beat: string | undefined;
  /** No picture has come yet since it was told to play, so `since` says when that was. */
  starting: boolean;
}

/** One picture's line: what it did in the `seconds` between two looks at it. */
export function pictureLine({ instance, state, width, height, draws }: PictureStats, before: number, seconds: number): string {
  const drawn = Math.round((draws - before) / seconds);
  return `${instance}: ${drawn <= 0 ? 'at rest' : `drawn ${drawn}×/s`} · ${width}×${height}${state === 'true' ? '' : ` · ${state}`}`;
}

export class DebugView {
  private readonly box = document.createElement('pre');
  private readonly pictures: () => PictureStats[];
  private shown = false;
  private lately = new FrameTimes();
  private readonly beats = new Map<string, { times: FrameTimes; stops: Stops }>();
  private playing: string | undefined;
  /** What each video that is followed shows; undefined where it stands still because it was told to, or has only just been told to play. */
  private readonly showing = new WeakMap<HTMLVideoElement, Showing | undefined>();
  private readonly drawsBefore = new Map<string, number>();
  private last: number | undefined;
  private work = 0;
  private wroteAt = 0;
  /** Its message comes once the browser has done all that belongs to a frame: scripts, also those that waited for a picture, layout and painting. */
  private readonly done = new MessageChannel();
  private readonly videoFrames = new WeakMap<HTMLVideoElement, VideoPlaybackQuality>();

  constructor(pictures: () => PictureStats[]) {
    this.pictures = pictures;
    this.box.id = 'debug';
    this.box.hidden = true;
    document.body.append(this.box);
    this.done.port1.onmessage = ({ data: began }: MessageEvent<number>) => (this.work = performance.now() - began);
    const asked = () => location.hash === '#debug';
    if (asked()) this.toggle();
    // Added to the address of a page that is open already, it does not load it again.
    addEventListener('hashchange', () => {
      if (asked() !== this.shown) this.toggle();
    });
    // A page that nobody sees gets no new pictures, which is no stop. What came before is one.
    document.addEventListener('visibilitychange', () => {
      for (const video of document.querySelectorAll('video')) this.shownUntil(video, document.hidden ? performance.now() : undefined);
    });
  }

  toggle(): void {
    this.shown = !this.shown;
    this.box.hidden = !this.shown;
    this.last = undefined;
    this.forgetVideos();
    this.lately = new FrameTimes();
    this.wroteAt = performance.now();
    this.box.textContent = 'Measuring…';
  }

  /** A frame begins, at `now`, while this Beat is playing, if one is. */
  frame(now: number, playing: string | undefined): void {
    if (!this.shown) return;
    this.playing = playing;
    const passed = this.last === undefined ? 0 : now - this.last;
    if (passed >= AWAY) this.forgetVideos();
    this.watchVideos(now);
    if (passed > 0 && passed < AWAY) {
      this.lately.add(passed, this.work);
      if (playing !== undefined) {
        this.beat(playing).times.add(passed, this.work);
      }
    }
    this.last = now;
    if (now - this.wroteAt >= EVERY) this.write(now, playing);
    this.done.port2.postMessage(performance.now());
  }

  private beat(id: string) {
    const beat = this.beats.get(id) ?? { times: new FrameTimes(), stops: new Stops() };
    this.beats.set(id, beat);
    return beat;
  }

  /** Follow each new picture of the videos, from when they play until this is hidden. */
  private watchVideos(now: number): void {
    for (const video of document.querySelectorAll('video')) {
      if (video.paused || !('requestVideoFrameCallback' in video)) continue;
      const followed = this.showing.has(video);
      // Also where no picture ever comes, it is known since when.
      if (this.showing.get(video) === undefined) this.showing.set(video, { since: now, beat: this.playing, starting: true });
      if (followed) continue;
      // Told to stand still, it may have stopped long before.
      const pause = () => this.shownUntil(video, performance.now());
      video.addEventListener('pause', pause);
      const next = (now: number) => {
        if (!this.shown) {
          video.removeEventListener('pause', pause);
          this.showing.delete(video);
          return;
        }
        // Every video takes a moment to start, which is no stop.
        this.shownUntil(video, this.showing.get(video)?.starting === false ? now : undefined);
        if (!video.paused && !document.hidden) this.showing.set(video, { since: now, beat: this.playing, starting: false });
        video.requestVideoFrameCallback(next);
      };
      video.requestVideoFrameCallback(next);
    }
  }

  /** What the videos have shown until now says nothing of how they run. */
  private forgetVideos(): void {
    for (const video of document.querySelectorAll('video')) this.shownUntil(video, undefined);
  }

  /** A video no longer shows what it did: count how long it had, up to `now`, as a stop if it was one. Without `now`, that says nothing. */
  private shownUntil(video: HTMLVideoElement, now: number | undefined): void {
    const before = this.showing.get(video);
    if (before === undefined) return;
    this.showing.set(video, undefined);
    // Without a frame for as long, it was not the video that stopped.
    const away = now === undefined || this.last === undefined || now - this.last >= AWAY;
    if (!away && before.beat !== undefined) this.beat(before.beat).stops.add(now - before.since);
  }

  private write(now: number, playing: string | undefined): void {
    const seconds = (now - this.wroteAt) / 1000;
    const pictures = this.pictures().map((picture) => {
      // Not seen before, it has done nothing yet that would belong to this moment.
      const line = pictureLine(picture, this.drawsBefore.get(picture.instance) ?? picture.draws, seconds);
      this.drawsBefore.set(picture.instance, picture.draws);
      return `  ${line}`;
    });
    this.box.textContent = [
      `Now: ${this.lately}`,
      `Window ${innerWidth}×${innerHeight} at ${devicePixelRatio}×`,
      ...pictures,
      ...this.videos(seconds),
      ...(this.beats.size > 0 ? ['Beats played:'] : []),
      ...[...this.beats].map(([id, { times, stops }]) => `${id === playing ? '▶' : ' '} ${id}: ${times}${stops}`),
    ].join('\n');
    this.lately = new FrameTimes();
    this.wroteAt = now;
  }

  /** The videos that play, which are Footage. */
  private videos(seconds: number): string[] {
    return [...document.querySelectorAll('video')].flatMap((video) => {
      const before = this.videoFrames.get(video);
      const quality = video.getVideoPlaybackQuality();
      this.videoFrames.set(video, quality);
      if (video.paused || before === undefined) return [];
      const count = (of: 'totalVideoFrames' | 'droppedVideoFrames') => Math.max(0, quality[of] - before[of]);
      return [`  video ${video.dataset.etokiFootage ?? ''}: ${Math.round(count('totalVideoFrames') / seconds)} new pictures/s · ${count('droppedVideoFrames')} dropped · speed ${video.playbackRate.toFixed(2)}×`];
    });
  }
}
