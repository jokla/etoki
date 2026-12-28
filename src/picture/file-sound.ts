/** A video's own sound, played beside its picture through Web Audio. */

/**
 * Further than this (seconds) from the clock, the sound is started again where the clock is, which can be heard. A voice that
 * a phone is late to start, also after a Pause, holds the Beat's clock back by up to `TOLD` and `ASTRAY` of
 * presentation/page.ts together, 0.27 s, and must not cause that.
 */
const ASTRAY = 0.3;
/** Further than this from the clock, the sound is played this share faster or slower, which nobody hears, until it is with it again. */
const OFF = 0.05;
const WITH = 0.01;
const CATCH_UP = 0.01;
/** Seconds that the sound takes to come and go, so that a start or a stop in the middle of it does not click. */
const EDGE = 0.005;
/** What a browser may take as asked for by the presenter. */
const ASKED = ['pointerup', 'touchend', 'click', 'keydown'] as const;

export interface FileSound {
  /** Call for each frame while it is to be heard: plays from `time` (seconds into the file), and stays with it. Does nothing while the browser allows no sound yet. */
  follow(time: number): void;
  stop(): void;
}

/** Plays decoded sound with a context that is there once the presenter has touched the page. */
export function soundPlayer(buffer: AudioBuffer, volume: number, context: () => AudioContext | undefined): FileSound {
  let playing: { source: AudioBufferSourceNode; gain: GainNode; from: number; since: number; speed: number; at: AudioContext } | undefined;
  const stop = () => {
    if (playing === undefined) return;
    const { source, gain, at } = playing;
    playing = undefined;
    const now = at.currentTime;
    gain.gain.cancelScheduledValues(now);
    gain.gain.setValueAtTime(volume, now);
    gain.gain.linearRampToValueAtTime(0, now + EDGE);
    source.stop(now + EDGE);
  };
  return {
    stop,
    follow(time) {
      const at = context();
      // Its clock stands still while it may not play, so what was started then would come late.
      if (at?.state !== 'running') return stop();
      const now = at.currentTime;
      if (playing !== undefined) {
        const { from, since, speed, source } = playing;
        const stands = from + (now - since) * speed;
        const ahead = stands - time;
        if (Math.abs(ahead) <= ASTRAY) {
          const wanted = Math.abs(ahead) > OFF ? 1 - Math.sign(ahead) * CATCH_UP : Math.abs(ahead) < WITH ? 1 : speed;
          if (wanted === speed) return;
          source.playbackRate.setValueAtTime(wanted, now);
          Object.assign(playing, { from: stands, since: now, speed: wanted });
          return;
        }
      }
      stop();
      if (time < 0 || time >= buffer.duration) return;
      const [source, gain] = [at.createBufferSource(), at.createGain()];
      source.buffer = buffer;
      gain.gain.setValueAtTime(0, now);
      gain.gain.linearRampToValueAtTime(volume, now + EDGE);
      source.connect(gain).connect(at.destination);
      source.start(now, time);
      playing = { source, gain, from: time, since: now, speed: 1, at };
    },
  };
}

let shared: AudioContext | undefined;
let listening = false;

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

/** Reads the sound of the file at `url`. Fails where it may not be read, as next to a page opened from disk, or not decoded. */
export async function openSound(url: string, volume: number): Promise<FileSound> {
  if (!listening) for (const type of ASKED) document.addEventListener(type, wake, true);
  listening = true;
  const response = await fetch(url);
  if (!response.ok) throw new Error(`Cannot read "${url}"`);
  // One that only decodes needs no leave from the presenter, so the sound is ready before it is asked for.
  const buffer = await new OfflineAudioContext(2, 1, 48000).decodeAudioData(await response.arrayBuffer());
  return soundPlayer(buffer, volume, () => shared);
}
