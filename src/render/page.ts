/**
 * Runs inside the pinned browser. Draws each frame with the frame function, rasterises
 * its SVG layers onto a canvas (Blob URL → img.decode → drawImage) with the pictures between
 * them, and encodes it in the page with Mediabunny (WebCodecs). Proven by spike/svg-video.
 */
import { registerAacEncoder } from '@mediabunny/aac-encoder';
import { AudioSample, AudioSampleSource, BufferTarget, CanvasSource, canEncodeAudio, canEncodeVideo, Mp4OutputFormat, Output, WebMOutputFormat } from 'mediabunny';
import { frameRenderer, layerRenderer, type FrameLayer } from '../frame/frame.ts';
import { frameCount, type Scene } from '../frame/scene.ts';
import { corePainters } from '../picture/core.ts';
import { Pictures } from '../picture/painter.ts';
import { layVoiceTrack, type TrackBeat } from '../voice/track.ts';
import { FILES_PATH } from './files.ts';

/** Every Beat's speech, for the voice track. */
export interface VoiceTrackRequest {
  sampleRate: number;
  beats: TrackBeat<string>[];
}

export interface VideoRequest {
  scene: Scene;
  /** Seconds from the start of the video; a Chapter clip passes its own range. */
  from: number;
  to: number;
  captions: boolean;
  fontFaceCss: string;
  /** The voice, for an AAC voice track; no audio track without it. */
  voice?: VoiceTrackRequest;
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

/**
 * H.264 Constrained Baseline: no B-frames and no CABAC, so every player (PowerPoint, QuickTime,
 * hardware decoders) decodes it the same way. Level 4.2 covers 1080p at 60 fps.
 */
const H264_CODEC = 'avc1.42e02a';

/** AAC-LC at 64 kbps: plays in PowerPoint and every browser, and is plenty for one voice. */
const VOICE_BITRATE = 64_000;

/**
 * The pinned Chromium's WebCodecs has no AAC encoder, so Mediabunny's WASM build of FFmpeg's
 * is registered, and always used, so the bytes do not depend on the browser.
 */
registerAacEncoder();

/** Bits per pixel per frame. Explainers are mostly flat colour, so this stays small on disk but keeps edges clean. */
const BITS_PER_PIXEL = 0.12;

async function renderVideo(request: VideoRequest): Promise<VideoResult> {
  const started = performance.now();
  const { width, height, fps } = request.scene.output;
  const frame = layerRenderer(request.scene);
  const pictures = openPictures();
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d')!;

  if (!(await canEncodeVideo('avc', { width, height, fullCodecString: H264_CODEC }))) {
    throw new Error(`this browser cannot encode H.264 at ${width}×${height}; render with Etoki's pinned Chromium (npx playwright install chromium)`);
  }
  const output = new Output({ format: new Mp4OutputFormat(), target: new BufferTarget() });
  const source = new CanvasSource(canvas, {
    codec: 'avc',
    fullCodecString: H264_CODEC,
    bitrate: Math.round(width * height * fps * BITS_PER_PIXEL),
    keyFrameInterval: 2,
  });
  output.addVideoTrack(source, { frameRate: fps });
  const voice = request.voice !== undefined ? new AudioSampleSource({ codec: 'aac', bitrate: VOICE_BITRATE }) : undefined;
  if (voice !== undefined) output.addAudioTrack(voice);
  output.setMetadataTags({ creationTime: CREATION_TIME });
  await output.start();

  const frames = frameCount(request.from, request.to, fps);
  if (voice !== undefined && request.voice !== undefined) await addVoice(voice, request.voice, request.from, frames / fps);
  for (let i = 0; i < frames; i++) {
    await drawFrame(frame(request.from + i / fps, { captions: request.captions, fontFaceCss: request.fontFaceCss }), pictures, ctx, width, height);
    await source.add(i / fps, 1 / fps);
  }
  await output.finalize();
  await pictures.close();

  return { frames, base64: toBase64(new Uint8Array(output.target.buffer!)), renderMs: performance.now() - started };
}

function toBase64(bytes: Uint8Array): string {
  let binary = '';
  for (let i = 0; i < bytes.length; i += 0x8000) binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(binary);
}

export interface VoiceClipsResult {
  /** Per requested Beat, in order: Opus in WebM, base64-encoded. */
  clips: string[];
}

/** Opus at 32 kbps: clear for one voice and small enough to embed every Beat in the Presentation. */
const CLIP_BITRATE = 32_000;

/**
 * Encode each Beat's speech as its own Opus-in-WebM clip with WebCodecs, for the Presentation
 * to play when it steps to the Beat. A clip lasts the Beat's speech, cut at its end.
 */
async function encodeVoiceClips(request: VoiceTrackRequest): Promise<VoiceClipsResult> {
  const { sampleRate } = request;
  if (!(await canEncodeAudio('opus', { numberOfChannels: 1, sampleRate }))) {
    throw new Error(`this browser cannot encode Opus at ${sampleRate} Hz; render with Etoki's pinned Chromium (npx playwright install chromium)`);
  }
  const clips: string[] = [];
  for (const beat of request.beats) {
    const pcm = decodePcm(beat.pcm);
    const samples = Math.min(pcm.length, Math.round((beat.end - beat.start) * sampleRate));
    const data = layVoiceTrack([{ start: beat.start, end: beat.end, pcm }], beat.start, samples, sampleRate);
    const output = new Output({ format: new WebMOutputFormat(), target: new BufferTarget() });
    const source = new AudioSampleSource({ codec: 'opus', bitrate: CLIP_BITRATE });
    output.addAudioTrack(source);
    output.setMetadataTags({ creationTime: CREATION_TIME });
    await output.start();
    const sample = new AudioSample({ data, format: 'f32', numberOfChannels: 1, sampleRate, timestamp: 0 });
    await source.add(sample);
    sample.close();
    await output.finalize();
    clips.push(toBase64(new Uint8Array(output.target.buffer!)));
  }
  return { clips };
}

/** Encode the voice track for [from, from + seconds), one second per sample, so it lasts exactly as long as the frames. */
async function addVoice(source: AudioSampleSource, voice: VoiceTrackRequest, from: number, seconds: number): Promise<void> {
  const { sampleRate } = voice;
  const beats = voice.beats.map((b) => ({ start: b.start, end: b.end, pcm: decodePcm(b.pcm) }));
  const track = layVoiceTrack(beats, from, Math.round(seconds * sampleRate), sampleRate);
  for (let offset = 0; offset < track.length; offset += sampleRate) {
    const data = track.subarray(offset, Math.min(track.length, offset + sampleRate));
    const sample = new AudioSample({ data, format: 'f32', numberOfChannels: 1, sampleRate, timestamp: offset / sampleRate });
    await source.add(sample);
    sample.close();
  }
}

function decodePcm(base64: string): Int16Array {
  const binary = atob(base64);
  const pcm = new Int16Array(binary.length / 2);
  for (let i = 0; i < pcm.length; i++) {
    const value = binary.charCodeAt(2 * i) | (binary.charCodeAt(2 * i + 1) << 8);
    pcm[i] = value >= 0x8000 ? value - 0x10000 : value;
  }
  return pcm;
}

/** The Scene's pictures, their files fetched from Etoki's local server (`openRenderSession`). */
function openPictures(): Pictures {
  return new Pictures(corePainters, async (name) => {
    const response = await fetch(`${FILES_PATH}${encodeURIComponent(name)}`);
    if (!response.ok) throw new Error(`could not read "${name}" (${response.status})`);
    return response.blob();
  });
}

/** Get every layer ready, then draw them onto the canvas bottom first. */
async function drawFrame(layers: FrameLayer[], pictures: Pictures, ctx: CanvasRenderingContext2D, width: number, height: number): Promise<void> {
  const draws: ((ctx: CanvasRenderingContext2D) => void)[] = [];
  for (const layer of layers) {
    if (layer.kind === 'picture') draws.push(await pictures.ready(layer));
    else {
      const img = await loadSvg(layer.svg, width, height);
      draws.push(() => ctx.drawImage(img, 0, 0, width, height));
    }
  }
  ctx.clearRect(0, 0, width, height);
  for (const draw of draws) draw(ctx);
}

async function loadSvg(svg: string, width: number, height: number): Promise<HTMLImageElement> {
  const url = URL.createObjectURL(new Blob([svg], { type: 'image/svg+xml' }));
  try {
    const img = new Image(width, height);
    img.src = url;
    await img.decode();
    return img;
  } finally {
    URL.revokeObjectURL(url);
  }
}

export interface StillsRequest {
  scene: Scene;
  /** Settled-frame times, one still each. */
  times: number[];
  captions: boolean;
  fontFaceCss: string;
}

export interface StillsResult {
  /** Per requested time: the self-contained SVG (without pictures) and the same frame as a base64 PNG. */
  stills: { svg: string; png: string }[];
}

async function renderStills(request: StillsRequest): Promise<StillsResult> {
  const { width, height } = request.scene.output;
  const frame = frameRenderer(request.scene);
  const layers = layerRenderer(request.scene);
  const pictures = openPictures();
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d')!;
  const stills: StillsResult['stills'] = [];
  for (const time of request.times) {
    const options = { captions: request.captions, fontFaceCss: request.fontFaceCss };
    const svg = frame(time, options);
    await drawFrame(layers(time, options), pictures, ctx, width, height);
    const blob = await new Promise<Blob>((resolve, reject) => canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('PNG encoding failed'))), 'image/png'));
    stills.push({ svg, png: toBase64(new Uint8Array(await blob.arrayBuffer())) });
  }
  await pictures.close();
  return { stills };
}

export interface EtokiPage {
  renderVideo: typeof renderVideo;
  renderStills: typeof renderStills;
  encodeVoiceClips: typeof encodeVoiceClips;
}

declare global {
  interface Window {
    etoki: EtokiPage;
  }
}
window.etoki = { renderVideo, renderStills, encodeVoiceClips };
