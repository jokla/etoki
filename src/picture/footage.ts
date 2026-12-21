import { BlobSource, CanvasSink, Input, MP4, type WrappedCanvas } from 'mediabunny';
import type { FootageFrame } from '../components/footage.ts';
import type { OpenPainter } from './painter.ts';
import { drawVideo, ROUNDING } from './video.ts';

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
  // Decoded in software: a graphics card's decoder can refuse a file that plays elsewhere (Etoki's own
  // videos, in a --gpu render on one card), and software gives every machine the same frames.
  const sink = new CanvasSink(track, { decoderOptions: { hardwareAcceleration: 'prefer-software' } });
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
      drawVideo(ctx, box, shown!.canvas, shown!.canvas, fit);
    },
    close() {
      void stream?.return();
      input.dispose();
    },
  };
};
