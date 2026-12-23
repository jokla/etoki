/**
 * `etoki styles`: the Styles to choose from, and with a Script, one of its Beats drawn in each, on
 * one picture, so that the choice is made by looking at the project's own content.
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { launchBrowser } from '../browser.ts';
import { layerRenderer } from '../frame/frame.ts';
import { settledTime } from '../frame/scene.ts';
import { openRenderSession } from '../render/browser.ts';
import { projectFontFaceCss } from '../render/fonts.ts';
import { rendererArgs } from '../render/renderer.ts';
import { STYLE_NAMES } from '../styles/look.ts';
import { SHIPPED_STYLES } from '../styles/looks.ts';
import type { TimedBeat } from '../timing/compile.ts';
import { loadVoicedProject, type VoicedLoadOptions } from '../voice/project.ts';
import type { Project } from './load.ts';
import { ProjectError } from './problems.ts';

/** The list of Styles, a line or two for each. */
export function stylesList(): string {
  return STYLE_NAMES.map((name) => `  ${name.padEnd(12)}${SHIPPED_STYLES[name].use}`).join('\n');
}

export interface StyleSheet {
  /** The Beat drawn. */
  beat: string;
  /** All on one picture first, then each on its own. */
  files: string[];
  /** Colours that the project's settings give, which every Style takes. */
  kept: string[];
}

/** How many Styles are drawn at a time: each needs a browser of its own, for its fonts. */
const AT_ONCE = 3;

/** Draw one Beat (by default the fullest) in every Style, and in the project's own if it has one. */
export async function styleSheet(scriptPath: string, voice: VoicedLoadOptions, options: { beat?: string; out?: string } = {}): Promise<StyleSheet> {
  const { project } = await loadVoicedProject(scriptPath, voice);
  const beat = options.beat === undefined ? fullest(project) : beatOf(project, options.beat);
  const own = project.settings.theme.style;
  const names = [...(own !== undefined && !(STYLE_NAMES as readonly string[]).includes(own) ? [own] : []), ...STYLE_NAMES];
  const out = options.out ?? join(project.root, 'out', 'styles', project.scriptName);
  mkdirSync(out, { recursive: true });

  const stills = new Map<string, Uint8Array>();
  const waiting = [...names];
  const draw = async () => {
    for (let name = waiting.shift(); name !== undefined; name = waiting.shift()) {
      const { project: styled } = await loadVoicedProject(scriptPath, { ...voice, style: name });
      const session = await openRenderSession(projectFontFaceCss(styled), styled.files, undefined, { renderer: styled.settings.output.renderer });
      try {
        stills.set(name, (await session.stills(styled.scene, [settledTime(beat, styled.scene.output.fps)]))[0]!.png);
      } finally {
        await session.close();
      }
    }
  };
  await Promise.all(Array.from({ length: AT_ONCE }, draw));

  const files = names.map((name) => {
    const file = join(out, `${name.replace(/\.ya?ml$/i, '').replace(/[^\w-]+/g, '-')}.png`);
    writeFileSync(file, stills.get(name)!);
    return file;
  });
  const all = join(out, 'all.png');
  writeFileSync(all, await onOnePicture(names.map((name) => ({ name, png: stills.get(name)! }))));
  const { style: _style, products: _products, ...colours } = project.settings.theme;
  return { beat: beat.id, files: [all, ...files], kept: [...project.givenTheme].filter((key) => key in colours) };
}

const beatsOf = (project: Project) => project.timeline.chapters.flatMap((chapter) => chapter.beats);

function beatOf(project: Project, id: string): TimedBeat {
  const beats = beatsOf(project);
  const beat = beats.find((b) => b.id === id);
  if (beat === undefined) throw new ProjectError([`--beat: there is no Beat "${id}" in this Script (it has: ${beats.map((b) => b.id).join(', ')})`]);
  return beat;
}

/** The Beat with the most to see at its end, and a picture rather than none. */
function fullest(project: Project): TimedBeat {
  const frame = layerRenderer(project.scene, project.components);
  const seen = (beat: TimedBeat) =>
    frame(settledTime(beat, project.scene.output.fps)).reduce((sum, layer) => sum + (layer.kind === 'svg' ? (layer.svg.replace(/<g[^>]*(?:\sopacity="0"|display="none").*?<\/g>/gs, '').match(/<(?:text|path|rect|circle|line|ellipse|poly)/g) ?? []).length : 40), 0);
  return beatsOf(project).map((beat) => ({ beat, seen: seen(beat) })).reduce((a, b) => (b.seen > a.seen ? b : a)).beat;
}

async function onOnePicture(stills: { name: string; png: Uint8Array }[]): Promise<Uint8Array> {
  const browser = await launchBrowser({ args: rendererArgs('software') });
  try {
    const page = await browser.newPage({ viewport: { width: 1944, height: 1000 } });
    const cells = stills.map(({ name, png }) => `<figure><img src="data:image/png;base64,${Buffer.from(png).toString('base64')}"><figcaption>${name.replace(/[&<]/g, '')}</figcaption></figure>`).join('');
    await page.setContent(`<style>body{margin:0;padding:12px;display:grid;grid-template-columns:repeat(3,1fr);gap:12px;background:#d7d9de;font:600 24px sans-serif;color:#15171c}figure{margin:0}img{width:100%;display:block}figcaption{padding:6px 2px 10px}</style>${cells}`);
    await page.waitForFunction(() => [...document.images].every((image) => image.complete));
    return await page.screenshot({ fullPage: true });
  } finally {
    await browser.close();
  }
}
