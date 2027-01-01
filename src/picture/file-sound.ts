/** A video's own sound, played beside its picture through Web Audio. */

/**
 * Further ahead of the clock than this (seconds), the sound waits until the clock is where it stopped, so that nothing is heard twice;
 * further behind, it goes on where the clock is. Both can be heard. On a phone the voice is often a little behind the Beat's clock,
 * which then goes slowly to stay with it: by up to `TOLD` and `ASTRAY` of presentation/page.ts together, 0.27 s. That must not cause either.
 */
const ASTRAY = 0.3;
/** Further than this from the clock, the sound is played this share faster or slower, which nobody hears, until it is with it again. */
const OFF = 0.05;
const WITH = 0.01;
const CATCH_UP = 0.01;
/** So many seconds late, a sound still seems to belong to its picture. Rather that, at its start, than leave out its beginning. */
const LATE = 0.12;
/** No loudspeaker is later than this (seconds), whatever a browser says. */
const LATEST = 0.5;
/** Seconds that the sound takes to come and go, so that a start or a stop in the middle of it does not click. */
const EDGE = 0.005;
/** What a browser may take as asked for by the presenter. */
const ASKED = ['pointerup', 'touchend', 'click', 'keydown'] as const;

export interface FileSound {
  /**
   * Call for each frame while it is to be heard: plays from `time` (seconds into the file), and stays with it. It comes in once
   * that moves on, for the Beat's clock may still wait for the voice. Does nothing while the browser allows no sound yet.
   */
  follow(time: number): void;
  /** Call while the clock stands still, though the Beat runs, as when it waits for the voice. */
  wait(): void;
  stop(): void;
}

/** Plays decoded sound, which begins `begins` seconds into the file, with a context that is there once the presenter has touched the page. */
export function soundPlayer(buffer: AudioBuffer, begins: number, volume: number, context: () => AudioContext | undefined): FileSound {
  /** `from` is where in the file it was at `since`, on the context's clock. */
  let playing: { source: AudioBufferSourceNode; gain: GainNode; from: number; since: number; speed: number; at: AudioContext } | undefined;
  /** Where the clock was last. */
  let before: number | undefined;
  /** What comes before this was heard already. */
  let heardTo = -Infinity;
  const silence = () => {
    if (playing === undefined) return;
    const { source, gain, at } = playing;
    playing = undefined;
    const now = at.currentTime;
    gain.gain.cancelScheduledValues(now);
    gain.gain.setValueAtTime(volume, now);
    gain.gain.linearRampToValueAtTime(0, now + EDGE);
    source.stop(now + EDGE);
  };
  const stop = () => {
    silence();
    [before, heardTo] = [undefined, -Infinity];
  };
  const follow = (time: number) => {
    // Another start, as when the Beat is played over again.
    if (before !== undefined && time < before) stop();
    const last = before;
    before = time;
    const at = context();
    // Its clock stands still while it may not play, so what was started then would come late.
    if (at?.state !== 'running') return silence();
    const now = at.currentTime;
    // What is played now is heard later, with a Bluetooth loudspeaker much later. Not every browser says so.
    const later = Math.min(LATEST, at.outputLatency || 0);
    if (playing !== undefined) {
      const { from, since, speed, source } = playing;
      const stands = from + (now - since) * speed;
      const ahead = stands - later - time;
      if (Math.abs(ahead) <= ASTRAY) {
        const wanted = Math.abs(ahead) > OFF ? 1 - Math.sign(ahead) * CATCH_UP : Math.abs(ahead) < WITH ? 1 : speed;
        if (wanted === speed) return;
        source.playbackRate.setValueAtTime(wanted, now);
        Object.assign(playing, { from: stands, since: now, speed: wanted });
        return;
      }
      silence();
      if (ahead > 0) heardTo = stands - later;
    }
    if (last === undefined || time <= last || time < heardTo) return;
    const from = time - last + later <= LATE && last >= heardTo ? last : time + later;
    const into = from - begins;
    if (into >= buffer.duration) return;
    const [source, gain] = [at.createBufferSource(), at.createGain()];
    source.buffer = buffer;
    gain.gain.setValueAtTime(0, now);
    gain.gain.linearRampToValueAtTime(volume, now + EDGE);
    source.connect(gain).connect(at.destination);
    source.start(now + Math.max(0, -into), Math.max(0, into));
    playing = { source, gain, from, since: now, speed: 1, at };
  };
  return {
    follow,
    wait() {
      if (playing !== undefined && before !== undefined) follow(before);
    },
    stop,
  };
}

let shared: AudioContext | undefined;

/** The page's one context. Made, and woken again after a call or another app has silenced it, when the presenter touches the page: browsers want that. */
function wake(): void {
  if (navigator.userActivation?.isActive === false) return;
  if (shared === undefined) {
    // Safari would else keep it silent while a phone's ringer is off, unlike the sound of a video.
    const { audioSession } = navigator as { audioSession?: { type: string } };
    if (audioSession !== undefined) audioSession.type = 'playback';
    shared = new AudioContext();
  }
  if (shared.state !== 'running') shared.resume().catch(() => undefined);
}

/** The page's one context, once the presenter has touched the page. */
export const presenterContext = (): AudioContext | undefined => shared;

/** Call as the page starts, if it has sound to play: a tap that comes before the sound is there counts too. */
export function awaitPresenter(): void {
  for (const type of ASKED) document.addEventListener(type, wake, true);
}

/**
 * Reads the sound of the file at `url`, which begins `begins` seconds into it. Fails where it may not be read, as next to a page opened from disk, or not decoded.
 * All of it stays in memory, about 23 MB per minute of stereo, for each instance: too much for long Footage on a phone.
 */
export async function openSound(url: string, begins: number, volume: number): Promise<FileSound> {
  const response = await fetch(url);
  if (!response.ok) throw new Error(`Cannot read "${url}"`);
  // One that only decodes needs no leave from the presenter, so the sound is ready before it is asked for.
  const buffer = await new OfflineAudioContext(2, 1, 48000).decodeAudioData(await response.arrayBuffer());
  return soundPlayer(buffer, begins, volume, () => shared);
}
