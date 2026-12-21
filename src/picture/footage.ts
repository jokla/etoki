import { BlobSource, CanvasSink, Input, MP4, type WrappedCanvas } from 'mediabunny';
import type { FootageFrame } from '../components/footage.ts';
import type { OpenPainter } from './painter.ts';

/**
 * Added to the time asked for, so that a time meant to be exactly a frame's start does not
 * fall just before it, on the previous frame, through rounding.
 */
const ROUNDING = 0.001;

/** Going further ahead than this, in seconds, seeks instead of decoding everything in between. */
const SEEK_AHEAD = 1;

/** Footage: decodes the exact frame of an H.264 MP4 at the time asked for (Mediabunny, WebCodecs). */
export const openFootage: OpenPainter<FootageFrame> = async ({ file, fit }, openFile) => {
  const input = new Input({ formats: [MP4], source: new BlobSource(await openFile(file)) });
  const track = (await input.canRead()) ? await input.getPrimaryVideoTrack() : null;
  if (track === null || track.codec !== 'avc' || !(await track.canDecode())) {
    input.dispose();
    throw new Error(`Footage "${file}" cannot be decoded by Etoki's browser; convert it with: ffmpeg -i <file> -c:v libx264 -pix_fmt yuv420p <file>.mp4`);
  }
  const sink = new CanvasSink(track);
  const firstTime = await track.getFirstTimestamp();

  // Frames are asked for mostly in order, so they are read as a stream: decoding each one from
  // its keyframe again would be slow in files with few keyframes.
  let stream: AsyncGenerator<WrappedCanvas, void, unknown> | undefined;
  let shown: WrappedCanvas | undefined;
  let following: WrappedCanvas | undefined;
  const read = async () => (await stream!.next()).value ?? undefined;

  return {
    async ready({ time }) {
      const at = Math.max(firstTime, time + ROUNDING);
      if (shown === undefined || at < shown.timestamp || (following !== undefined && at > following.timestamp + SEEK_AHEAD)) {
        await stream?.return();
        // The frame on screen at a time is the last one that starts by then.
        const found = (await sink.getCanvas(at))!;
        stream = sink.canvases(found.timestamp);
        shown = (await read()) ?? found;
        following = await read();
      }
      while (following !== undefined && following.timestamp <= at) {
        shown = following;
        following = await read();
      }
    },
    draw(ctx, box) {
      const { width, height } = shown!.canvas;
      ctx.imageSmoothingQuality = 'high';
      if (fit === 'cover') {
        // The middle of the video in the box's shape; the rest is cropped.
        const scale = Math.max(box.width / width, box.height / height);
        const [w, h] = [box.width / scale, box.height / scale];
        ctx.drawImage(shown!.canvas, (width - w) / 2, (height - h) / 2, w, h, box.x, box.y, box.width, box.height);
        return;
      }
      const scale = Math.min(box.width / width, box.height / height);
      ctx.drawImage(shown!.canvas, box.x + (box.width - width * scale) / 2, box.y + (box.height - height * scale) / 2, width * scale, height * scale);
    },
    close() {
      void stream?.return();
      input.dispose();
    },
  };
};
