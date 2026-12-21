import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { excalidrawSnapshot } from '../frame/excalidraw.ts';
import { snapshotPoints } from '../frame/snapshots.ts';
import { toVtt } from '../captions/vtt.ts';
import { buildPresentation } from '../presentation/html.ts';
import type { Project } from '../project/load.ts';
import { projectFontFaceCss } from './fonts.ts';
import { chapterClips } from './chapters.ts';
import { ProjectError } from '../project/problems.ts';
import { openRenderSession, type RenderSession } from './browser.ts';
import type { VoiceTrackRequest } from './page.ts';
import type { Timeline } from '../timing/compile.ts';
import { VOICE_SAMPLE_RATE } from '../voice/engine.ts';
import type { PreparedVoice } from '../voice/prepare.ts';

/** The outputs `etoki render` can write, in the order it writes them. */
export const OUTPUTS = ['video', 'clips', 'presentation', 'snapshots', 'vtt', 'timeline'] as const;
export type Output = (typeof OUTPUTS)[number];

/** Parse `--only` ("video,clips"): known output names, or a ProjectError naming each unknown one. */
export function parseOutputs(text: string): Output[] {
  const names = text.split(',').map((n) => n.trim()).filter((n) => n !== '');
  const unknown = names.filter((n) => !(OUTPUTS as readonly string[]).includes(n));
  if (unknown.length > 0) {
    throw new ProjectError(unknown.map((n) => `--only: unknown output "${n}"; write a comma-separated list of: ${OUTPUTS.join(', ')}`));
  }
  if (names.length === 0) throw new ProjectError([`--only: name at least one output: ${OUTPUTS.join(', ')}`]);
  return names as Output[];
}

export interface RenderOptions {
  /** Folder for this Script's outputs; defaults to `<project>/out/<script name>`. */
  outDir?: string;
  /** Draw captions into the video and clips (default true). */
  captions?: boolean;
  /** Which outputs to write (default all of OUTPUTS). */
  only?: readonly Output[];
  /** The prepared voice of a voiced project: the video and every Chapter clip get their slice of its voice track. */
  voice?: PreparedVoice;
  /** Lay the voice track (default true); false keeps the voiced timing but leaves every audio track, and the Presentation's voice, out. */
  voiceTrack?: boolean;
}

export interface RenderReport {
  outDir: string;
  /** Paths of the files written. */
  files: string[];
  /** Frames and seconds of the full video, when it was written, and the milliseconds it took. */
  video?: { frames: number; duration: number; renderMs: number };
  /** Milliseconds spent drawing and encoding in the browser (excludes starting it). */
  renderMs: number;
}

export interface SnapshotReport {
  outDir: string;
  files: string[];
  /** Snapshot names exported. */
  names: string[];
  renderMs: number;
}

/**
 * Export Snapshots (SVG, PNG and Excalidraw, in `<outDir>/snapshots/`) without rendering video.
 * With `names`, only those; an unknown name throws a ProjectError listing the valid ones.
 * Snapshots are drawn without captions.
 */
export async function renderSnapshots(project: Project, options: { outDir?: string; names?: string[]; everyBeat?: boolean } = {}): Promise<SnapshotReport> {
  const outDir = options.outDir ?? join(project.root, 'out', project.scriptName);
  const session = await openRenderSession(projectFontFaceCss(project), project.files);
  try {
    return await writeSnapshots(session, project, outDir, options.names, options.everyBeat);
  } finally {
    await session.close();
  }
}

async function writeSnapshots(session: RenderSession, project: Project, outDir: string, names?: string[], everyBeat = false): Promise<SnapshotReport> {
  const all = snapshotPoints(project.scene, { everyBeat });
  if (names !== undefined && names.length > 0) {
    const known = all.map((p) => p.name);
    const unknown = names.filter((n) => !known.includes(n));
    if (unknown.length > 0) {
      throw new ProjectError(unknown.map((n) => `Snapshot "${n}" not found; the Script marks ${known.length > 0 ? known.map((k) => `"${k}"`).join(', ') : 'no Snapshots (add "snapshot: true" to a Beat)'}`));
    }
  }
  const chosen = names !== undefined && names.length > 0 ? all.filter((p) => names.includes(p.name)) : all;
  const started = performance.now();
  const dir = join(outDir, 'snapshots');
  const files: string[] = [];
  if (chosen.length > 0) {
    mkdirSync(dir, { recursive: true });
    const stills = await session.stills(project.scene, chosen.map((p) => p.time));
    chosen.forEach((point, i) => {
      const svgFile = join(dir, `${point.name}.svg`);
      const pngFile = join(dir, `${point.name}.png`);
      writeFileSync(svgFile, stills[i]!.svg);
      writeFileSync(pngFile, stills[i]!.png);
      // The Excalidraw file is built from the display list at the same settled time (ADR 0001).
      const excalidrawFile = join(dir, `${point.name}.excalidraw`);
      writeFileSync(excalidrawFile, excalidrawSnapshot(project.scene, point.time, project.components));
      files.push(svgFile, pngFile, excalidrawFile);
    });
  }
  return { outDir, files, names: chosen.map((p) => p.name), renderMs: performance.now() - started };
}

/** Render a loaded project's outputs (all by default, or `only` some): the full video, Chapter clips and posters, the Presentation, Snapshots, the VTT and timeline.json. */
export async function renderProject(project: Project, options: RenderOptions = {}): Promise<RenderReport> {
  const outDir = options.outDir ?? join(project.root, 'out', project.scriptName);
  const captions = options.captions ?? true;
  const wanted = new Set<Output>(options.only ?? OUTPUTS);
  mkdirSync(outDir, { recursive: true });
  const files: string[] = [];
  const write = (name: string, data: string | Uint8Array) => {
    const file = join(outDir, name);
    writeFileSync(file, data);
    files.push(file);
  };

  // One voice track request, so a clip's audio is a slice of the same track as the full video's.
  const voice = options.voice !== undefined && options.voiceTrack !== false ? voiceTrack(project.timeline, options.voice) : undefined;
  let video: RenderReport['video'];
  let renderMs = 0;
  // The browser is started only for outputs drawn in it.
  const spoken = options.voiceTrack !== false ? options.voice : undefined;
  const voicedPresentation = wanted.has('presentation') && spoken !== undefined;
  const session = wanted.has('video') || wanted.has('clips') || wanted.has('snapshots') || voicedPresentation ? await openRenderSession(projectFontFaceCss(project), project.files) : undefined;
  try {
    if (session !== undefined && wanted.has('video')) {
      const full = await session.video(project.scene, { from: 0, to: project.timeline.duration, captions, ...(voice !== undefined ? { voice } : {}) });
      write(`${project.scriptName}.mp4`, full.bytes);
      video = { frames: full.frames, duration: full.frames / project.settings.output.fps, renderMs: full.renderMs };
      renderMs += full.renderMs;
    }
    if (wanted.has('vtt')) write(`${project.scriptName}.vtt`, toVtt(project.timeline));
    if (wanted.has('presentation')) {
      const pageScript = readFileSync(new URL('./presentation.js', import.meta.url), 'utf8');
      const voice = session !== undefined && spoken !== undefined ? await presentationVoice(session, project.timeline, spoken) : undefined;
      write(`${project.scriptName}.html`, buildPresentation({ scene: project.scene, pageScript, fontFaceCss: projectFontFaceCss(project), ...(voice !== undefined ? { voice } : {}) }));
    }
    if (session !== undefined && wanted.has('clips')) {
      // Each Chapter clip is rendered on its own (own keyframe, own settled last frame), not cut from the full video.
      for (const chapter of chapterClips(project.timeline, project.settings.output.fps)) {
        const clip = await session.video(project.scene, { from: chapter.from, to: chapter.to, captions, ...(voice !== undefined ? { voice } : {}) });
        write(`${chapter.name}.mp4`, clip.bytes);
        renderMs += clip.renderMs;
        write(`${chapter.name}.png`, (await session.stills(project.scene, [chapter.poster], { captions }))[0]!.png);
      }
    }
    if (wanted.has('timeline')) write('timeline.json', `${JSON.stringify(project.timeline, null, 2)}\n`);
    if (session !== undefined && wanted.has('snapshots')) {
      const snapshots = await writeSnapshots(session, project, outDir);
      files.push(...snapshots.files);
      renderMs += snapshots.renderMs;
    }
    return { outDir, files, ...(video !== undefined ? { video } : {}), renderMs };
  } finally {
    await session?.close();
  }
}

/** Every spoken Beat's speech placed at the Beat's time, for the render page to lay on one track. */
function voiceTrack(timeline: Timeline, voice: PreparedVoice): VoiceTrackRequest {
  const beats = timeline.chapters.flatMap((c) => c.beats).flatMap((beat) => {
    const speech = voice.beats.get(beat.id);
    if (speech === undefined) return [];
    const bytes = Buffer.from(speech.pcm.buffer, speech.pcm.byteOffset, speech.pcm.byteLength);
    return [{ start: beat.start, end: beat.end, pcm: bytes.toString('base64') }];
  });
  return { sampleRate: VOICE_SAMPLE_RATE, beats };
}

/**
 * The Presentation's voice: each narrated Beat's speech encoded as Opus in WebM in the render
 * browser, by Beat id, for `buildPresentation`. Silent Beats have none.
 */
export async function presentationVoice(session: RenderSession, timeline: Timeline, voice: PreparedVoice): Promise<Map<string, Uint8Array>> {
  const ids = timeline.chapters.flatMap((c) => c.beats).filter((b) => voice.beats.has(b.id)).map((b) => b.id);
  const clips = await session.voiceClips(voiceTrack(timeline, voice));
  return new Map(ids.map((id, i) => [id, clips[i]!]));
}
