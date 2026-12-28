import type { FootageFrame } from '../components/footage.ts';
import { openSound, type FileSound } from './file-sound.ts';
import type { OpenPainter } from './painter.ts';
import { drawVideo, ROUNDING } from './video.ts';

/** While playing, a video this far (seconds) from the clock is moved there; nearer, it catches up by itself. */
const FAR = 1;
/** Nearer than this to the clock, a video plays at normal speed. */
const NEAR = 0.05;
/** WebKit draws only a video that is in the page and in the window. One pixel that nobody sees is enough. */
const UNSEEN = 'position:fixed;left:0;top:0;width:1px;height:1px;opacity:0;pointer-events:none';
/** Longest wait (milliseconds) for a browser to say that it presents the frame it moved to. */
const PRESENTED = 300;

/**
 * Footage in the Presentation: a `<video>` element that plays by itself while its Beat does, and
 * stands on the exact frame otherwise. Unlike the decoder the renderer uses, it works in every
 * browser, and on a file next to a page opened from disk, which scripts may show but not read.
 *
 * Its sound, if the Script wants it, is heard at `volume`, but not from the element, which stays muted:
 * on an iPad or iPhone a video that sounds pauses the voice, and stops again and again itself. Only
 * where the file cannot be read does the element sound, and such a page is never opened there.
 */
export const liveFootage =
  (urlOf: (file: string) => string, volume: number): OpenPainter<FootageFrame> =>
  async ({ file, fit, sound }) => {
    const video = document.createElement('video');
    video.muted = true;
    // For Safari, but set in every browser: it only says what happens to the pitch of the sound when the speed changes,
    // so a muted video looks the same in the others, and no browser has to be recognised.
    // Safari stops a video for a quarter of a second or more when its speed changes from or to normal, unless the pitch
    // may change with it (https://bugs.webkit.org/show_bug.cgi?id=331947). Each stop puts the video behind the clock,
    // which changes its speed again, so it would stop again and again.
    video.preservesPitch = false;
    video.volume = volume;
    video.playsInline = true;
    video.preload = 'auto';
    video.style.cssText = UNSEEN;
    video.setAttribute('aria-hidden', 'true');
    // For the debug view.
    video.dataset.etokiFootage = file.split('/').at(-1)!;
    document.body.append(video);
    const url = urlOf(file);
    let heard: FileSound | undefined;
    // Before the video has loaded, for a tap may already come then.
    if (sound) {
      openSound(url, volume).then(
        (opened) => (heard = opened),
        () => ([video.muted, video.preservesPitch] = [false, true]),
      );
    }
    await new Promise<void>((resolve, reject) => {
      video.addEventListener('loadedmetadata', () => resolve(), { once: true });
      video.addEventListener('error', () => reject(new Error(url.startsWith('blob:') ? `This browser cannot play "${file}"` : `Cannot play "${decodeURIComponent(url)}"; keep it next to this file`)), { once: true });
      video.src = url;
    });
    /** Where the video was last told to stand still. */
    let standing: number | undefined;

    /** A newer move takes over an older one, whose event may still come, so this looks again after each. */
    const seeked = async () => {
      while (video.seeking || video.readyState < HTMLMediaElement.HAVE_CURRENT_DATA) {
        await new Promise<void>((resolve) => {
          for (const event of ['seeked', 'loadeddata', 'canplay']) video.addEventListener(event, () => resolve(), { once: true });
        });
      }
    };
    const refresh = () => new Promise((resolve) => requestAnimationFrame(resolve));
    /** Settles once the frame last moved to can be drawn. */
    let presented: Promise<void> = Promise.resolve();

    const moveTo = (time: number) => {
      video.currentTime = Math.min(time + ROUNDING, video.duration);
      // `seeked` may come before the new frame can be drawn: drawing then gives nothing, or the
      // frame before. So wait for the browser to present a frame. One presented during the move is
      // mostly the new one, but may be left over from playing, so two screen refreshes follow it.
      presented = new Promise((resolve) => {
        setTimeout(resolve, PRESENTED);
        if (!('requestVideoFrameCallback' in video)) return;
        video.requestVideoFrameCallback(async () => {
          if (video.seeking) {
            await seeked();
            await refresh();
            await refresh();
          }
          resolve();
        });
      });
    };
    const pause = () => {
      heard?.stop();
      if (!video.paused) video.pause();
    };

    return {
      async ready({ time, playing }, running) {
        if (running && playing) {
          standing = undefined;
          heard?.follow(time);
          const behind = time - video.currentTime;
          if (Math.abs(behind) > FAR && !video.seeking) moveTo(time);
          const speed = Math.abs(behind) < NEAR ? 1 : 1 + Math.min(1, Math.max(-0.5, behind));
          if (video.playbackRate !== speed) video.playbackRate = speed;
          if (video.paused && !video.ended) {
            // One cut short by a pause is no problem; one the browser refuses because of its sound plays without.
            video.play().catch((error: unknown) => {
              if (error instanceof DOMException && error.name === 'NotAllowedError') [video.muted, video.preservesPitch] = [true, false];
            });
          }
        } else {
          pause();
          if (standing !== time) moveTo(time);
          standing = time;
        }
        // While it plays, the frames keep coming, so none is worth waiting for.
        const moved = running && playing ? undefined : presented;
        await seeked();
        await moved;
      },
      draw(ctx, box) {
        drawVideo(ctx, box, video, { width: video.videoWidth, height: video.videoHeight }, fit);
      },
      rest() {
        pause();
        standing = undefined;
      },
      close() {
        pause();
        video.removeAttribute('src');
        video.load();
        video.remove();
      },
    };
  };
