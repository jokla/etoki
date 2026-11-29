import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { excalidrawSnapshot } from '../frame/excalidraw.ts';
import { snapshotPoints } from '../frame/snapshots.ts';
import { toVtt } from '../captions/vtt.ts';
import { buildPresentation } from '../presentation/html.ts';
import type { Project } from '../project/load.ts';
import { interFontFaceCss } from './fonts.ts';
import { chapterClips } from './chapters.ts';
import { ProjectError } from '../project/problems.ts';
import { openRenderSession, type RenderSession } from './browser.ts';

export interface RenderOptions {
  /** Folder for this Script's outputs; defaults to `<project>/out/<script name>`. */
  outDir?: string;
  /** Draw captions into the video (default true). */
  captions?: boolean;
}

export interface RenderReport {
  outDir: string;
  /** Paths of the files written. */
  files: string[];
  frames: number;
  /** Seconds of video. */
  duration: number;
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
  const session = await openRenderSession();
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

/** Render a loaded project's outputs: the full video, its VTT, Chapter clips and posters, timeline.json and Snapshots. */
export async function renderProject(project: Project, options: RenderOptions = {}): Promise<RenderReport> {
  const outDir = options.outDir ?? join(project.root, 'out', project.scriptName);
  const captions = options.captions ?? true;
  mkdirSync(outDir, { recursive: true });
  const files: string[] = [];

  const session = await openRenderSession();
  try {
    const video = await session.video(project.scene, { from: 0, to: project.timeline.duration, captions });
    const videoFile = join(outDir, `${project.scriptName}.mp4`);
    writeFileSync(videoFile, video.bytes);
    files.push(videoFile);

    const vttFile = join(outDir, `${project.scriptName}.vtt`);
    writeFileSync(vttFile, toVtt(project.timeline));
    files.push(vttFile);

    const presentationFile = join(outDir, `${project.scriptName}.html`);
    const pageScript = readFileSync(new URL('./presentation.js', import.meta.url), 'utf8');
    writeFileSync(presentationFile, buildPresentation({ scene: project.scene, pageScript, fontFaceCss: interFontFaceCss() }));
    files.push(presentationFile);
    // Each Chapter clip is rendered on its own (own keyframe, own settled last frame), not cut from the full video.
    for (const chapter of chapterClips(project.timeline, project.settings.output.fps)) {
      const clip = await session.video(project.scene, { from: chapter.from, to: chapter.to, captions });
      const clipFile = join(outDir, `${chapter.name}.mp4`);
      writeFileSync(clipFile, clip.bytes);
      files.push(clipFile);

      const posterFile = join(outDir, `${chapter.name}.png`);
      writeFileSync(posterFile, (await session.stills(project.scene, [chapter.poster], { captions }))[0]!.png);
      files.push(posterFile);
    }

    const timelineFile = join(outDir, 'timeline.json');
    writeFileSync(timelineFile, `${JSON.stringify(project.timeline, null, 2)}\n`);
    files.push(timelineFile);
    files.push(...(await writeSnapshots(session, project, outDir)).files);

    return { outDir, files, frames: video.frames, duration: video.frames / project.settings.output.fps, renderMs: video.renderMs };
  } finally {
    await session.close();
  }
}
