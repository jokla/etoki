/**
 * Runs inside the pinned browser. Draws each frame with the frame function, rasterises
 * the SVG onto a canvas (Blob URL → img.decode → drawImage) and encodes it in the page
 * with Mediabunny (WebCodecs). Proven by spike/svg-video.
 */
import { BufferTarget, CanvasSource, canEncodeVideo, Mp4OutputFormat, Output, QUALITY_HIGH } from 'mediabunny';
import { frameRenderer } from '../frame/frame.ts';
import { frameCount, type Scene } from '../frame/scene.ts';

export interface VideoRequest {
  scene: Scene;
  /** Seconds from the start of the video; a Chapter clip passes its own range. */
  from: number;
  to: number;
  captions: boolean;
  fontFaceCss: string;
}

export interface VideoResult {
  frames: number;
  /** The MP4, base64-encoded for the trip back to Node. */
  base64: string;
  /** Time spent drawing, rasterising and encoding, in milliseconds. */
  renderMs: number;
}

/** Muxers stamp the current time into the file header; pin it so the bytes are reproducible. */
const CREATION_TIME = new Date('2000-01-01T00:00:00Z');

async function renderVideo(request: VideoRequest): Promise<VideoResult> {
  const started = performance.now();
  const { width, height, fps } = request.scene.output;
  const frame = frameRenderer(request.scene);
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d')!;

  if (!(await canEncodeVideo('avc', { width, height }))) {
    throw new Error(`this browser cannot encode H.264 at ${width}×${height}; render with Etoki's pinned Chromium (npx playwright install chromium)`);
  }
  const output = new Output({ format: new Mp4OutputFormat(), target: new BufferTarget() });
  const source = new CanvasSource(canvas, { codec: 'avc', bitrate: QUALITY_HIGH });
  output.addVideoTrack(source, { frameRate: fps });
  output.setMetadataTags({ creationTime: CREATION_TIME });
  await output.start();

  const frames = frameCount(request.from, request.to, fps);
  for (let i = 0; i < frames; i++) {
    const svg = frame(request.from + i / fps, { captions: request.captions, fontFaceCss: request.fontFaceCss });
    await rasterise(svg, ctx, width, height);
    await source.add(i / fps, 1 / fps);
  }
  await output.finalize();

  const bytes = new Uint8Array(output.target.buffer!);
  let binary = '';
  for (let i = 0; i < bytes.length; i += 0x8000) binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return { frames, base64: btoa(binary), renderMs: performance.now() - started };
}

async function rasterise(svg: string, ctx: CanvasRenderingContext2D, width: number, height: number): Promise<void> {
  const url = URL.createObjectURL(new Blob([svg], { type: 'image/svg+xml' }));
  try {
    const img = new Image(width, height);
    img.src = url;
    await img.decode();
    ctx.clearRect(0, 0, width, height);
    ctx.drawImage(img, 0, 0, width, height);
  } finally {
    URL.revokeObjectURL(url);
  }
}

export interface PosterRequest {
  scene: Scene;
  /** Seconds from the start of the video. */
  time: number;
  captions: boolean;
  fontFaceCss: string;
}

/** One frame as a PNG, base64-encoded for the trip back to Node. */
async function renderPng(request: PosterRequest): Promise<string> {
  const { width, height } = request.scene.output;
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const svg = frameRenderer(request.scene)(request.time, { captions: request.captions, fontFaceCss: request.fontFaceCss });
  await rasterise(svg, canvas.getContext('2d')!, width, height);
  const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/png'));
  if (blob === null) throw new Error('the browser could not encode the frame as PNG');
  const bytes = new Uint8Array(await blob.arrayBuffer());
  let binary = '';
  for (let i = 0; i < bytes.length; i += 0x8000) binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(binary);
}

export interface EtokiPage {
  renderVideo: typeof renderVideo;
  renderPng: typeof renderPng;
}

declare global {
  interface Window {
    etoki: EtokiPage;
  }
}
window.etoki = { renderVideo, renderPng };
