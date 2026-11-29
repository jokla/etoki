/**
 * Runs inside the browser. Rasterises each SVG frame to a canvas, hashes the pixels
 * (to check determinism) and encodes the frames to MP4 with Mediabunny (WebCodecs).
 */
import { BufferTarget, CanvasSource, canEncodeVideo, Mp4OutputFormat, Output, QUALITY_HIGH, WebMOutputFormat } from 'mediabunny';
import { frameSvg, HEIGHT, WIDTH } from './frame.ts';

export interface SpikeResult {
  frames: number;
  /** "avc/mp4" when H.264 encoding is available, otherwise "vp9/webm". */
  container: string;
  frameHashes: string[];
  videoBase64: string;
  rasterMs: number;
  encodeMs: number;
}

async function rasterise(svg: string, ctx: CanvasRenderingContext2D): Promise<void> {
  const url = URL.createObjectURL(new Blob([svg], { type: 'image/svg+xml' }));
  try {
    const img = new Image(WIDTH, HEIGHT);
    img.src = url;
    await img.decode();
    ctx.clearRect(0, 0, WIDTH, HEIGHT);
    ctx.drawImage(img, 0, 0, WIDTH, HEIGHT);
  } finally {
    URL.revokeObjectURL(url);
  }
}

async function hash(ctx: CanvasRenderingContext2D): Promise<string> {
  const pixels = ctx.getImageData(0, 0, WIDTH, HEIGHT).data;
  const digest = await crypto.subtle.digest('SHA-256', pixels);
  return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, '0')).join('').slice(0, 16);
}

async function run(opts: { seconds: number; fps: number; fontBase64: string }): Promise<SpikeResult> {
  const canvas = document.createElement('canvas');
  canvas.width = WIDTH;
  canvas.height = HEIGHT;
  const ctx = canvas.getContext('2d', { willReadFrequently: true })!;

  // Open-source Chromium builds may lack H.264; fall back to VP9 in WebM and report which was used.
  const avc = await canEncodeVideo('avc', { width: WIDTH, height: HEIGHT });
  const container = avc ? 'avc/mp4' : 'vp9/webm';
  const output = new Output({ format: avc ? new Mp4OutputFormat() : new WebMOutputFormat(), target: new BufferTarget() });
  const source = new CanvasSource(canvas, { codec: avc ? 'avc' : 'vp9', bitrate: QUALITY_HIGH });
  output.addVideoTrack(source, { frameRate: opts.fps });
  // Muxers stamp the current time into the file header; pin it so the bytes are reproducible.
  output.setMetadataTags({ creationTime: new Date('2000-01-01T00:00:00Z') });
  await output.start();

  const frames = Math.round(opts.seconds * opts.fps);
  const frameHashes: string[] = [];
  let rasterMs = 0;
  let encodeMs = 0;
  for (let i = 0; i < frames; i++) {
    const t = i / opts.fps;
    let start = performance.now();
    await rasterise(frameSvg(t, opts.fontBase64), ctx);
    frameHashes.push(await hash(ctx));
    rasterMs += performance.now() - start;
    start = performance.now();
    await source.add(t, 1 / opts.fps);
    encodeMs += performance.now() - start;
  }
  const start = performance.now();
  await output.finalize();
  encodeMs += performance.now() - start;

  const bytes = new Uint8Array(output.target.buffer!);
  let binary = '';
  for (let i = 0; i < bytes.length; i += 0x8000) binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return { frames, container, frameHashes, videoBase64: btoa(binary), rasterMs, encodeMs };
}

/** Settled last frame as PNG (a Snapshot), plus whether the embedded font changed the pixels. */
async function snapshot(opts: { t: number; fontBase64: string }): Promise<{ pngBase64: string; fontUsed: boolean }> {
  const canvas = document.createElement('canvas');
  canvas.width = WIDTH;
  canvas.height = HEIGHT;
  const ctx = canvas.getContext('2d', { willReadFrequently: true })!;
  await rasterise(frameSvg(opts.t, ''), ctx);
  const withoutFont = await hash(ctx);
  await rasterise(frameSvg(opts.t, opts.fontBase64), ctx);
  const withFont = await hash(ctx);
  const png = canvas.toDataURL('image/png').split(',')[1]!;
  return { pngBase64: png, fontUsed: withFont !== withoutFont };
}

declare global {
  interface Window {
    etokiSpike: typeof run;
    etokiSnapshot: typeof snapshot;
  }
}
window.etokiSpike = run;
window.etokiSnapshot = snapshot;
