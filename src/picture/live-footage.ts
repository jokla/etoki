import type { FootageFrame } from '../components/footage.ts';
import type { OpenPainter } from './painter.ts';
import { drawVideo, ROUNDING } from './video.ts';

/** While playing, a video this far (seconds) from the clock is moved there; nearer, it catches up by itself. */
const FAR = 1;
/** Nearer than this to the clock, a video plays at normal speed. */
const NEAR = 0.05;

/**
 * Footage in the Presentation: a `<video>` element that plays by itself while its Beat does, and
 * stands on the exact frame otherwise. Unlike the decoder the renderer uses, it works in every
 * browser, and on a file next to a page opened from disk, which scripts may show but not read.
 */
export const liveFootage =
  (urlOf: (file: string) => string): OpenPainter<FootageFrame> =>
  async ({ file, fit }) => {
    const video = document.createElement('video');
    video.muted = true;
    video.playsInline = true;
    video.preload = 'auto';
    const url = urlOf(file);
    await new Promise<void>((resolve, reject) => {
      video.addEventListener('loadedmetadata', () => resolve(), { once: true });
      video.addEventListener('error', () => reject(new Error(url.startsWith('blob:') ? `This browser cannot play "${file}"` : `Cannot play "${decodeURIComponent(url)}"; keep it next to this file`)), { once: true });
      video.src = url;
    });
    /** Where the video was last told to stand still. */
    let standing: number | undefined;

    const moveTo = (time: number) => {
      video.currentTime = Math.min(time + ROUNDING, video.duration);
    };
    const pause = () => {
      if (!video.paused) video.pause();
    };

    return {
      async ready({ time, playing }, running) {
        if (running && playing) {
          standing = undefined;
          const behind = time - video.currentTime;
          if (Math.abs(behind) > FAR && !video.seeking) moveTo(time);
          video.playbackRate = Math.abs(behind) < NEAR ? 1 : 1 + Math.min(1, Math.max(-0.5, behind));
          // A play that is cut short by a pause is no problem.
          if (video.paused && !video.ended) video.play().catch(() => undefined);
        } else {
          pause();
          if (standing !== time) moveTo(time);
          standing = time;
        }
        // A newer move takes over an older one, and `seeked` may still come from that.
        while (video.seeking || video.readyState < HTMLMediaElement.HAVE_CURRENT_DATA) {
          await new Promise<void>((resolve) => {
            for (const event of ['seeked', 'loadeddata', 'canplay']) video.addEventListener(event, () => resolve(), { once: true });
          });
        }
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
      },
    };
  };
