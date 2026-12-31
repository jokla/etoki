/**
 * Runs inside the pinned browser. Draws each frame with the frame function, rasterises
 * its SVG layers onto a canvas (Blob URL → img.decode → drawImage) with the pictures between
 * them, and encodes it in the page with Mediabunny (WebCodecs). Proven by spike/svg-video.
 */
import { registerAacEncoder } from '@mediabunny/aac-encoder';
import { AudioSample, AudioSampleSink, AudioSampleSource, BlobSource, BufferTarget, CanvasSource, canEncodeAudio, canEncodeVideo, Input, MP4, Mp4OutputFormat, Output, WebMOutputFormat } from 'mediabunny';
import { layerRenderer, type FrameLayer, type PictureLayer } from '../frame/frame.ts';
import { escape, type Box } from '../display/list.ts';
import { frameCount, type Scene } from '../frame/scene.ts';
import { soundRuns, UNDER_VOICE, type SoundRun } from '../frame/sound.ts';
import { corePainters } from '../picture/core.ts';
import { Pictures } from '../picture/painter.ts';
import { pluginPainters } from '../picture/plugins.ts';
import { layVoiceTrack, type TrackBeat } from '../voice/track.ts';
import { limit, type Stereo } from '../sound/dsp.ts';
import { FILES_PATH, SOUND_PATH } from './files.ts';
import { addTo, fade, resample } from './mix.ts';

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
  /** The project's own sound, instead of `voice`: fetched from SOUND_PATH. `spoken` when a voice is in it. */
  sound?: { spoken: boolean };
  /** `software` also encodes in software: a hardware video encoder would make the bytes depend on the machine. */
  renderer: 'software' | 'gpu';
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

/** The sound track of a Scene whose videos are heard: stereo, at the rate nearly every video has. */
const MIX_RATE = 48_000;
const MIX_BITRATE = 160_000;
const LOOP_BITRATE = 128_000;

/** A video's sound fades in and out this long (seconds), so that starting and freezing do not click. */
const SOUND_FADE = 0.01;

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
  const pictures = openPictures(request.scene);
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d')!;

  if (!(await canEncodeVideo('avc', { width, height, fullCodecString: H264_CODEC }))) {
    throw new Error(`this browser cannot encode H.264 at ${width}×${height}; render with Etoki's pinned Chromium (npx etoki setup)`);
  }
  const output = new Output({ format: new Mp4OutputFormat(), target: new BufferTarget() });
  const source = new CanvasSource(canvas, {
    codec: 'avc',
    fullCodecString: H264_CODEC,
    bitrate: Math.round(width * height * fps * BITS_PER_PIXEL),
    keyFrameInterval: 2,
    hardwareAcceleration: request.renderer === 'software' ? 'prefer-software' : 'no-preference',
  });
  output.addVideoTrack(source, { frameRate: fps });
  const sounds = soundRuns(request.scene);
  // A Scene with sound has a sound track in every clip, also where nothing is heard.
  const audio = request.voice !== undefined || request.sound !== undefined || sounds.length > 0 ? new AudioSampleSource({ codec: 'aac', bitrate: request.sound !== undefined || sounds.length > 0 ? MIX_BITRATE : VOICE_BITRATE }) : undefined;
  if (audio !== undefined) output.addAudioTrack(audio);
  output.setMetadataTags({ creationTime: CREATION_TIME });
  await output.start();

  const frames = frameCount(request.from, request.to, fps);
  if (audio !== undefined && request.sound !== undefined) await addSound(audio, sounds, request.sound, request.from, frames / fps);
  else if (audio !== undefined && sounds.length > 0) await addMix(audio, sounds, request.voice, request.from, frames / fps);
  else if (audio !== undefined && request.voice !== undefined) await addVoice(audio, request.voice, request.from, frames / fps);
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
    throw new Error(`this browser cannot encode Opus at ${sampleRate} Hz; render with Etoki's pinned Chromium (npx etoki setup)`);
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

/** Encode what the videos sound like for [from, from + seconds), with the voice over them, one second per sample. */
async function addMix(source: AudioSampleSource, sounds: SoundRun[], voice: VoiceTrackRequest | undefined, from: number, seconds: number): Promise<void> {
  const length = Math.round(seconds * MIX_RATE);
  const tracks: Stereo = [new Float32Array(length), new Float32Array(length)];
  await addFootage(tracks, sounds, from, seconds, voice !== undefined, addTo);
  if (voice !== undefined) {
    const beats = voice.beats.map((b) => ({ start: b.start, end: b.end, pcm: decodePcm(b.pcm) }));
    const speech = resample(layVoiceTrack(beats, from, Math.ceil(seconds * voice.sampleRate), voice.sampleRate), voice.sampleRate, MIX_RATE, length);
    for (const track of tracks) addTo(track, speech, 0);
  }
  await encodeStereo(source, tracks);
}

/**
 * Encode the project's own sound for [from, from + seconds): Footage is added to it, and then the limiter holds its peaks.
 */
async function addSound(source: AudioSampleSource, sounds: SoundRun[], { spoken }: { spoken: boolean }, from: number, seconds: number): Promise<void> {
  const response = await fetch(SOUND_PATH);
  if (!response.ok) throw new Error(`could not read the project's sound (${response.status})`);
  const samples = new Float32Array(await response.arrayBuffer());
  const tracks: Stereo = [samples.subarray(0, samples.length / 2), samples.subarray(samples.length / 2)];
  await addFootage(tracks, sounds, from, seconds, spoken, (track, sound, at, gain) => {
    for (let i = 0; i < sound.length && at + i < track.length; i++) track[at + i]! += sound[i]! * gain;
  });
  limit(tracks);
  await encodeStereo(source, tracks);
}

/** The project's own sound, as SOUND_PATH has it, as AAC in an .m4a: the Bed that goes round in a Presentation. */
async function encodeSound(): Promise<string> {
  const response = await fetch(SOUND_PATH);
  if (!response.ok) throw new Error(`could not read the project's sound (${response.status})`);
  const samples = new Float32Array(await response.arrayBuffer());
  const output = new Output({ format: new Mp4OutputFormat(), target: new BufferTarget() });
  const source = new AudioSampleSource({ codec: 'aac', bitrate: LOOP_BITRATE });
  output.addAudioTrack(source);
  output.setMetadataTags({ creationTime: CREATION_TIME });
  await output.start();
  await encodeStereo(source, [samples.subarray(0, samples.length / 2), samples.subarray(samples.length / 2)]);
  await output.finalize();
  return toBase64(new Uint8Array(output.target.buffer!));
}

/** Add what the videos sound like in [from, from + seconds), quieter where a voice speaks over them. */
async function addFootage(tracks: Stereo, sounds: SoundRun[], from: number, seconds: number, spoken: boolean, add: (track: Float32Array, sound: Float32Array, at: number, gain: number) => void): Promise<void> {
  for (const run of sounds) {
    const start = Math.max(run.time, from);
    const end = Math.min(run.time + run.duration, from + seconds);
    if (end <= start) continue;
    const heard = await readSound(run.file, run.from + start - run.time, end - start);
    heard.forEach((sound, side) => {
      // Where a clip cuts through a run, the next clip carries on: no fade there.
      fade(sound, SOUND_FADE * MIX_RATE, { start: run.time >= from, end: run.time + run.duration <= from + seconds });
      add(tracks[side]!, sound, Math.round((start - from) * MIX_RATE), spoken ? UNDER_VOICE : 1);
    });
  }
}

/** Encode two sides of sound at MIX_RATE, one second per sample. */
async function encodeStereo(source: AudioSampleSource, tracks: Stereo): Promise<void> {
  const { length } = tracks[0];
  for (let offset = 0; offset < length; offset += MIX_RATE) {
    const sides = tracks.map((track) => track.subarray(offset, offset + MIX_RATE));
    const data = new Float32Array(2 * sides[0]!.length);
    sides.forEach((side, i) => data.set(side, i * side.length));
    const sample = new AudioSample({ data, format: 'f32-planar', numberOfChannels: 2, sampleRate: MIX_RATE, timestamp: offset / MIX_RATE });
    await source.add(sample);
    sample.close();
  }
}

/** `seconds` of a video file's sound starting at `from`, left and right, at MIX_RATE. */
async function readSound(file: string, from: number, seconds: number): Promise<[Float32Array, Float32Array]> {
  const input = new Input({ formats: [MP4], source: new BlobSource(await openFile(file)) });
  try {
    const track = await input.getPrimaryAudioTrack();
    if (track === null || !(await track.canDecode())) throw new Error(`the sound of "${file}" cannot be decoded by Etoki's browser; convert it with: ffmpeg -i <file> -c:v copy -c:a aac <file>-aac.mp4`);
    const rate = track.sampleRate;
    const channels = Array.from({ length: Math.min(3, track.numberOfChannels) }, () => new Float32Array(Math.ceil(seconds * rate)));
    for await (const sample of new AudioSampleSink(track).samples(from, from + seconds)) {
      channels.forEach((channel, planeIndex) => {
        const plane = new Float32Array(sample.numberOfFrames);
        sample.copyTo(plane, { planeIndex, format: 'f32-planar' });
        addTo(channel, plane, Math.round((sample.timestamp - from) * rate));
      });
      sample.close();
    }
    const [left, right = left, centre] = channels as [Float32Array, Float32Array?, Float32Array?];
    // Surround sound: speech is in the centre, so it goes to both sides.
    if (centre !== undefined) for (const side of [left, right]) addTo(side, centre, 0, Math.SQRT1_2);
    const length = Math.round(seconds * MIX_RATE);
    return [resample(left, rate, MIX_RATE, length), resample(right, rate, MIX_RATE, length)];
  } finally {
    input.dispose();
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
function openPictures(scene: Scene): Pictures {
  return new Pictures(scene, new Map([...corePainters, ...pluginPainters(scene.plugins)]), openFile);
}

async function openFile(name: string): Promise<Blob> {
  const response = await fetch(`${FILES_PATH}${encodeURIComponent(name)}`);
  if (!response.ok) throw new Error(`could not read "${name}" (${response.status})`);
  return response.blob();
}

/** Get every layer ready, then draw them onto the canvas bottom first. */
async function drawFrame(layers: FrameLayer[], pictures: Pictures, ctx: CanvasRenderingContext2D, width: number, height: number): Promise<void> {
  const draws: ((ctx: CanvasRenderingContext2D) => void)[] = [];
  for (const layer of layers) {
    if (layer.kind === 'picture') draws.push((await pictures.ready(layer)).draw);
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
  /**
   * Per requested time: the self-contained SVG, its pictures embedded as images, and the same
   * frame as a base64 PNG. `pictures` holds each picture by itself, whole and at full strength,
   * also as base64 PNG, with its place in stage coordinates.
   */
  stills: { svg: string; png: string; pictures: { instance: string; box: Box; png: string }[] }[];
}

async function toImage(canvas: HTMLCanvasElement, type = 'image/png', quality?: number): Promise<string> {
  const blob = await new Promise<Blob>((resolve, reject) => canvas.toBlob((b) => (b ? resolve(b) : reject(new Error(`encoding as ${type} failed`))), type, quality));
  return toBase64(new Uint8Array(await blob.arrayBuffer()));
}

/** The part of a frame inside `region` (whole pixels) with nothing on it but one picture. */
async function pictureAlone(pictures: Pictures, layer: PictureLayer, region: Box, type?: string, quality?: number): Promise<string> {
  const { draw } = await pictures.ready(layer);
  const canvas = document.createElement('canvas');
  canvas.width = region.width;
  canvas.height = region.height;
  const ctx = canvas.getContext('2d')!;
  ctx.translate(-region.x, -region.y);
  draw(ctx);
  return toImage(canvas, type, quality);
}

/** A picture's layer by itself, whole and at full strength; at least a pixel large. */
function wholeOf(layer: PictureLayer): PictureLayer {
  const { width, height } = layer.stageBox;
  const whole = { x: 0, y: 0, width: Math.max(1, Math.round(width)), height: Math.max(1, Math.round(height)) };
  return { ...layer, box: whole, clip: whole, opacity: 1 };
}

/**
 * A frame as one SVG. Pictures become images of exactly the pixels the frame has there,
 * between the shapes under and over them.
 */
async function stillSvg(layers: ReturnType<typeof layerRenderer>, time: number, { scene, captions, fontFaceCss }: StillsRequest, pictures: Pictures): Promise<string> {
  const shown = layers(time, { captions, fontFaceCss });
  if (shown.length === 1 && shown[0]!.kind === 'svg') return shown[0]!.svg;
  const { width, height } = scene.output;
  const parts: string[] = [];
  // The fonts are embedded once, for all layers.
  for (const layer of layers(time, { captions })) {
    if (layer.kind === 'svg') {
      parts.push(layer.svg);
      continue;
    }
    const { box, clip } = layer;
    const x = Math.floor(Math.max(box.x, clip.x));
    const y = Math.floor(Math.max(box.y, clip.y));
    const region = { x, y, width: Math.ceil(Math.min(box.x + box.width, clip.x + clip.width)) - x, height: Math.ceil(Math.min(box.y + box.height, clip.y + clip.height)) - y };
    if (region.width <= 0 || region.height <= 0) continue;
    const png = await pictureAlone(pictures, layer, region);
    parts.push(`<image data-etoki-picture="${escape(layer.instance)}" x="${x}" y="${y}" width="${region.width}" height="${region.height}" href="data:image/png;base64,${png}"/>`);
  }
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}"><style>${fontFaceCss}</style>${parts.join('')}</svg>`;
}

async function renderStills(request: StillsRequest): Promise<StillsResult> {
  const { width, height } = request.scene.output;
  const layers = layerRenderer(request.scene);
  const pictures = openPictures(request.scene);
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d')!;
  const stills: StillsResult['stills'] = [];
  for (const time of request.times) {
    const shown = layers(time, { captions: request.captions, fontFaceCss: request.fontFaceCss });
    await drawFrame(shown, pictures, ctx, width, height);
    const png = await toImage(canvas);
    const alone: StillsResult['stills'][number]['pictures'] = [];
    for (const layer of shown) {
      if (layer.kind !== 'picture') continue;
      const whole = wholeOf(layer);
      alone.push({ instance: layer.instance, box: layer.stageBox, png: await pictureAlone(pictures, whole, whole.box) });
    }
    stills.push({ svg: await stillSvg(layers, time, request, pictures), png, pictures: alone });
  }
  await pictures.close();
  return { stills };
}

export interface PictureStillsRequest {
  scene: Scene;
  /** Settled-frame times, in order. */
  times: number[];
  /** The stage instances whose pictures are wanted. */
  instances: string[];
}

export interface PictureStillsResult {
  /** WebP images, base64-encoded, each only once. */
  images: string[];
  /** Per time, the image of each wanted picture on screen, by instance. */
  shown: Record<string, number>[];
}

/** WebP quality of a still: product pictures show no blocks at it, and are a tenth of the size of a PNG. */
const STILL_QUALITY = 0.8;

/** Pictures by themselves, whole and at full strength, compressed, for the Presentation to show where it cannot draw them. */
async function renderPictureStills({ scene, times, instances }: PictureStillsRequest): Promise<PictureStillsResult> {
  const layers = layerRenderer(scene);
  const pictures = openPictures(scene);
  const images: string[] = [];
  const drawn = new Map<string, number>();
  const shown: PictureStillsResult['shown'] = [];
  for (const time of times) {
    const stills: Record<string, number> = {};
    for (const layer of layers(time)) {
      if (layer.kind !== 'picture' || !instances.includes(layer.instance)) continue;
      const { instance } = layer;
      const whole = wholeOf(layer);
      const key = JSON.stringify([instance, layer.data, layer.surfaces, whole.box]);
      if (!drawn.has(key)) {
        const image = await pictureAlone(pictures, whole, whole.box, 'image/webp', STILL_QUALITY);
        // The same picture can come from other data, e.g. after going there and back.
        const same = images.indexOf(image);
        drawn.set(key, same >= 0 ? same : images.push(image) - 1);
      }
      stills[instance] = drawn.get(key)!;
    }
    shown.push(stills);
  }
  await pictures.close();
  return { images, shown };
}

export interface EtokiPage {
  renderPictureStills: typeof renderPictureStills;
  renderVideo: typeof renderVideo;
  renderStills: typeof renderStills;
  encodeVoiceClips: typeof encodeVoiceClips;
  encodeSound: typeof encodeSound;
}

declare global {
  interface Window {
    etoki: EtokiPage;
  }
}
window.etoki = { renderPictureStills, renderVideo, renderStills, encodeVoiceClips, encodeSound };
