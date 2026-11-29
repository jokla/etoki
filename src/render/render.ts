import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { toVtt } from '../captions/vtt.ts';
import { buildPresentation } from '../presentation/html.ts';
import type { Project } from '../project/load.ts';
import { openRenderSession } from './browser.ts';
import { interFontFaceCss } from './fonts.ts';
import { chapterSegments } from './chapters.ts';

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

/** Render a loaded project's outputs: the full video and its VTT (Chapter clips, posters and timeline.json too; Snapshots and more come later). */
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
    // Each Chapter clip is its own segment (own keyframe, own settled last frame), not cut from the full video.
    for (const segment of chapterSegments(project.timeline)) {
      const clip = await session.video(project.scene, { from: segment.from, to: segment.to, captions });
      const clipFile = join(outDir, `${segment.name}.mp4`);
      writeFileSync(clipFile, clip.bytes);
      files.push(clipFile);

      const posterFile = join(outDir, `${segment.name}.png`);
      writeFileSync(posterFile, await session.png(project.scene, { time: segment.from, captions }));
      files.push(posterFile);
    }

    const timelineFile = join(outDir, 'timeline.json');
    writeFileSync(timelineFile, `${JSON.stringify(project.timeline, null, 2)}\n`);
    files.push(timelineFile);

    return { outDir, files, frames: video.frames, duration: video.frames / project.settings.output.fps, renderMs: video.renderMs };
  } finally {
    await session.close();
  }
}
