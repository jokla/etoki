import { copyFileSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { basename, extname, join } from 'node:path';
import { excalidrawSnapshot } from '../frame/excalidraw.ts';
import { snapshotPoints } from '../frame/snapshots.ts';
import { toVtt } from '../captions/vtt.ts';
import { buildPresentation, sizeWarning, type PresentationFile, type PresentationInput, type PresentationStills } from '../presentation/html.ts';
import type { Project } from '../project/load.ts';
import { projectFontFaceCss } from './fonts.ts';
import { chapterClips } from './chapters.ts';
import { dependsOnCores } from './cores.ts';
import { ProjectError } from '../project/problems.ts';
import { openRenderSession, type RenderSession } from './browser.ts';
import type { Renderer } from './renderer.ts';
import type { VoiceTrackRequest } from './page.ts';
import { fadeOut } from './mix.ts';
import { mixInto, samplesIn, silence, type Stereo } from '../sound/dsp.ts';
import { soundFiles } from '../sound/files.ts';
import { makePresentationSound, voiceAtLoudness, type PresentationSoundOptions } from '../sound/presentation.ts';
import { makeSound, type MadeSound } from '../sound/make.ts';
import { frameCount, settledTime } from '../frame/scene.ts';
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
  /** Told about downloads of recorded instruments. */
  log?: (line: string) => void;
  /** Draw with the graphics card or in software; defaults to the project's `output.renderer`. */
  renderer?: Renderer;
}

export interface RenderReport {
  outDir: string;
  /** Paths of the files written. */
  files: string[];
  /** Things the author should know about what was written. */
  warnings: string[];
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
export async function renderSnapshots(project: Project, options: { outDir?: string; names?: string[]; everyBeat?: boolean; renderer?: Renderer } = {}): Promise<SnapshotReport> {
  const outDir = options.outDir ?? join(project.root, 'out', project.scriptName);
  const session = await openRenderSession(projectFontFaceCss(project), project.files, undefined, { renderer: options.renderer ?? project.settings.output.renderer });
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
      writeFileSync(excalidrawFile, excalidrawSnapshot(project.scene, point.time, project.components, stills[i]!.pictures));
      files.push(svgFile, pngFile, excalidrawFile);
    });
  }
  return { outDir, files, names: chosen.map((p) => p.name), renderMs: performance.now() - started };
}

/** Render a loaded project's outputs (all by default, or `only` some): the full video, Chapter clips and posters, the Presentation, Snapshots, the VTT and timeline.json. */
export async function renderProject(project: Project, options: RenderOptions = {}): Promise<RenderReport> {
  const outDir = options.outDir ?? join(project.root, 'out', project.scriptName);
  const captions = options.captions ?? true;
  const renderer = options.renderer ?? project.settings.output.renderer;
  const wanted = new Set<Output>(options.only ?? OUTPUTS);
  mkdirSync(outDir, { recursive: true });
  const files: string[] = [];
  const warnings: string[] = [];
  const write = (name: string, data: string | Uint8Array) => {
    const file = join(outDir, name);
    writeFileSync(file, data);
    files.push(file);
  };

  // One voice track request, so a clip's audio is a slice of the same track as the full video's.
  const spoken = options.voiceTrack !== false ? options.voice : undefined;
  const heard = wanted.has('video') || wanted.has('clips') ? await makeSound(project, { voice: spoken, log: options.log }) : undefined;
  const voice = spoken !== undefined && heard === undefined ? voiceTrack(project.timeline, spoken) : undefined;
  const { fps } = project.settings.output;
  const soundFor = (from: number, to: number) => (heard === undefined ? {} : { sound: { mix: mixedSound(heard, from, frameCount(from, to, fps) / fps, to >= project.timeline.duration), spoken: spoken !== undefined } });
  let video: RenderReport['video'];
  let renderMs = 0;
  // The browser is started only for outputs drawn in it.
  const voicedPresentation = wanted.has('presentation') && (spoken !== undefined || project.sound !== undefined);
  const stillPictures = wanted.has('presentation') ? stillInstances(project) : [];
  const session = wanted.has('video') || wanted.has('clips') || wanted.has('snapshots') || voicedPresentation || stillPictures.length > 0 ? await openRenderSession(projectFontFaceCss(project), project.files, undefined, { renderer }) : undefined;
  if (session !== undefined && renderer === 'gpu') {
    warnings.push(`rendered on the graphics card (${session.graphics}): these files are not reproducible on another machine; render without --gpu for files that are`);
  }
  const { width, height } = project.settings.output;
  if (session !== undefined && renderer === 'software' && !session.oneCore && (wanted.has('video') || wanted.has('clips')) && dependsOnCores(width, height)) {
    warnings.push('the bytes of these videos depend on this machine\'s number of processor cores, and can differ from one render to the next; for videos that are always the same, render on Linux with "taskset" (util-linux) installed');
  }
  try {
    if (session !== undefined && wanted.has('video')) {
      const full = await session.video(project.scene, { from: 0, to: project.timeline.duration, captions, ...soundFor(0, project.timeline.duration), ...(voice !== undefined ? { voice } : {}) });
      write(`${project.scriptName}.mp4`, full.bytes);
      video = { frames: full.frames, duration: full.frames / project.settings.output.fps, renderMs: full.renderMs };
      renderMs += full.renderMs;
    }
    if (wanted.has('vtt')) write(`${project.scriptName}.vtt`, toVtt(project.timeline));
    if (wanted.has('presentation')) {
      const voice = session !== undefined && spoken !== undefined ? await presentationVoice(session, project, spoken) : undefined;
      const stills = session !== undefined && stillPictures.length > 0 ? await presentationStills(session, project, stillPictures) : undefined;
      const beside = project.settings.presentation.footage === 'files';
      const sound = session !== undefined && project.sound !== undefined ? await presentationSound(session, project, { voice: spoken, log: options.log, bed: heard?.bed }) : undefined;
      const pageScript = readFileSync(new URL(sound === undefined ? './presentation.js' : './presentation-sound.js', import.meta.url), 'utf8');
      const shown = presentationFiles(project, beside);
      if (beside) {
        for (const name of onSurfaces(project)) {
          warnings.push(`"${name}" is embedded in ${project.scriptName}.html all the same, although presentation.footage is "files": it is drawn on another picture (on: …), and browsers do not let a page opened from disk draw a video from a file next to it there`);
        }
      }
      const input: PresentationInput = { scene: project.scene, pageScript, fontFaceCss: projectFontFaceCss(project), files: shown, ...(voice !== undefined ? { voice } : {}), ...(sound !== undefined ? { sound } : {}), ...(stills !== undefined ? { stills } : {}) };
      const html = buildPresentation(input);
      write(`${project.scriptName}.html`, html);
      for (const [name, file] of shown) {
        if (!('path' in file)) continue;
        mkdirSync(join(outDir, footageFolder(project)), { recursive: true });
        copyFileSync(project.files.get(name)!, join(outDir, file.path));
        files.push(join(outDir, file.path));
      }
      const warning = sizeWarning(`${project.scriptName}.html`, html, input);
      if (warning !== undefined) warnings.push(warning);
    }
    let drawn = video?.duration ?? 0;
    if (session !== undefined && wanted.has('clips')) {
      // Each Chapter clip is rendered on its own (own keyframe, own settled last frame), not cut from the full video.
      for (const chapter of chapterClips(project.timeline, project.settings.output.fps)) {
        const clip = await session.video(project.scene, { from: chapter.from, to: chapter.to, captions, ...soundFor(chapter.from, chapter.to), ...(voice !== undefined ? { voice } : {}) });
        write(`${chapter.name}.mp4`, clip.bytes);
        renderMs += clip.renderMs;
        drawn += clip.frames / project.settings.output.fps;
        write(`${chapter.name}.png`, (await session.stills(project.scene, [chapter.poster], { captions }))[0]!.png);
      }
    }
    if (renderer === 'software') warnings.push(...slowWarnings(project, drawn, renderMs));
    if (wanted.has('timeline')) write('timeline.json', `${JSON.stringify({ ...project.timeline, renderer }, null, 2)}\n`);
    if (wanted.has('timeline') && project.sound !== undefined) {
      mkdirSync(join(outDir, 'sound'), { recursive: true });
      for (const [name, data] of soundFiles(project.sound)) write(name, data);
    }
    if (session !== undefined && wanted.has('snapshots')) {
      const snapshots = await writeSnapshots(session, project, outDir);
      files.push(...snapshots.files);
      renderMs += snapshots.renderMs;
    }
    return { outDir, files, warnings, ...(video !== undefined ? { video } : {}), renderMs };
  } finally {
    await session?.close();
  }
}

/** A speed relative to real time, with two figures when it is far below 1, so that 24 times slower does not read "0.0×". */
export function realTime(speed: number): string {
  return speed >= 0.1 ? speed.toFixed(1) : speed.toPrecision(2);
}

/** Why drawing `seconds` of video in software took longer than they last, for each instance whose Component knows a reason. */
function slowWarnings({ scene, components }: Project, seconds: number, renderMs: number): string[] {
  const speed = seconds / (renderMs / 1000);
  if (seconds === 0 || speed >= 1) return [];
  return scene.stage.flatMap(({ id, component: type, params, model }) => {
    const component = components.get(type)!;
    const reason = component.slow?.({ id, params: component.params.parse(params), model: model === undefined ? undefined : scene.models[model] });
    return reason === undefined ? [] : [`drawing in software was slow (${realTime(speed)}× real time), because ${reason}`];
  });
}

/** The folder, next to the HTML, of the videos a Presentation does not embed. */
const footageFolder = (project: Project) => `${project.scriptName}-footage`;

/**
 * The files a Presentation shows: embedded, or with `beside` its videos (by the paths they get
 * next to the HTML). Two videos of the same name from different folders get different names.
 */
export function presentationFiles(project: Project, beside = false): Map<string, PresentationFile> {
  const taken = new Set<string>();
  const embedded = onSurfaces(project);
  return new Map([...project.files].map(([name, file]): [string, PresentationFile] => {
    if (!beside || project.scene.media?.[name] === undefined || embedded.has(name)) return [name, { bytes: readFileSync(file) }];
    const extension = extname(file);
    const stem = basename(file, extension);
    let copy = `${stem}${extension}`;
    // Compared in lower case, for file systems that do.
    for (let n = 2; taken.has(copy.toLowerCase()); n++) copy = `${stem}-${n}${extension}`;
    taken.add(copy.toLowerCase());
    return [name, { path: `${footageFolder(project)}/${copy}` }];
  }));
}

/**
 * The videos drawn on another instance's picture (`on`), such as Footage on a Part. A page opened
 * from disk may show a video from a file next to it, but WebGL refuses to draw it, so these stay embedded.
 */
function onSurfaces({ scene, components }: Project): Set<string> {
  return new Set(
    scene.stage.flatMap(({ on, component: type, params }) => {
      if (on === undefined) return [];
      const { files = [] } = components.get(type)!;
      return files.map((key) => (params as Record<string, unknown>)[key]).filter((name): name is string => typeof name === 'string' && scene.media?.[name] !== undefined);
    }),
  );
}

/** The stage instances whose pictures some devices cannot draw (`Component.still`). */
const stillInstances = (project: Project) => project.scene.stage.filter((i) => project.components.get(i.component)?.still === true).map((i) => i.id);

/** What stands in for the pictures of `instances` where a device cannot draw them: each Beat's settled frame. */
async function presentationStills(session: RenderSession, project: Project, instances: string[]): Promise<PresentationStills> {
  const beats = project.timeline.chapters.flatMap((c) => c.beats);
  const { images, shown } = await session.pictureStills(project.scene, beats.map((beat) => settledTime(beat, project.settings.output.fps)), instances);
  return { images, beats: Object.fromEntries(beats.map(({ id }, i) => [id, shown[i]!])) };
}

/** A Bed or Sound effect that goes on after a Chapter's clip fades out at the clip's end, in this many seconds. */
const CLIP_FADE = 0.25;

/** `seconds` of the project's sound from `from` on. `last` when nothing comes after it. */
function mixedSound(made: MadeSound, from: number, seconds: number, last: boolean): Stereo {
  const [start, length] = [samplesIn(from), samplesIn(seconds)];
  const mix = silence(length);
  for (const [name, sound] of Object.entries(made) as [keyof MadeSound, Stereo][]) {
    const piece: Stereo = [sound[0].slice(start, start + length), sound[1].slice(start, start + length)];
    if (name !== 'voice' && !last) fadeOut(piece, CLIP_FADE);
    mixInto(mix, piece);
  }
  return mix;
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

/** The Bed, encoded, and Sound effects for the page to play; undefined for a project that asks for none. */
export async function presentationSound(session: RenderSession, project: Project, options: PresentationSoundOptions = {}): Promise<PresentationInput['sound']> {
  const made = await makePresentationSound(project, options);
  if (made === undefined || (made.data.bed === undefined && made.sounds.size === 0)) return undefined;
  const loops = new Map<string, Uint8Array>();
  for (const [name, loop] of made.loops) loops.set(name, await session.soundFile(loop));
  const track: Uint8Array[] = [];
  for (const piece of made.track) track.push(await session.soundFile(piece));
  return { data: made.data, loops, track, sounds: made.sounds };
}

/**
 * The Presentation's voice: each narrated Beat's speech encoded as Opus in WebM in the render
 * browser, by Beat id, for `buildPresentation`. Silent Beats have none.
 */
export async function presentationVoice(session: RenderSession, { timeline, sound }: Pick<Project, 'timeline' | 'sound'>, voice: PreparedVoice): Promise<Map<string, Uint8Array>> {
  const ids = timeline.chapters.flatMap((c) => c.beats).filter((b) => voice.beats.has(b.id)).map((b) => b.id);
  const clips = await session.voiceClips(voiceTrack(timeline, sound === undefined ? voice : voiceAtLoudness(voice, VOICE_SAMPLE_RATE, ids)));
  return new Map(ids.map((id, i) => [id, clips[i]!]));
}
