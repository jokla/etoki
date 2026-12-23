/**
 * Spike: stands in for src/frame/frame.ts in the pages that draw frames (see demo.ts), so that Etoki's
 * own renderer and Presentation draw in styles. `scene.styles` says which Chapter is in which.
 */
import * as core from '../../src/frame/frame.ts';
import type { Box } from '../../src/display/list.ts';
import type { Scene } from '../../src/frame/scene.ts';
import { sceneComponents } from '../../src/plugins/plugin.ts';
import { current, dressed, graph, infographic, startFrame, writeRaw } from './figures.ts';
import { MATERIALS, neutral, solidOf, toneOf, type Look } from './materials.ts';
import { lit, seedOf } from './maths.ts';
export * from '../../src/frame/frame.ts';

/** Whether products are drawn in the style, or as the CAD file has them: all of them, and by Model. */
export interface Products { all: Drawn; models: Record<string, Drawn> }
export type Drawn = 'styled' | 'original';
export interface Styles { looks: Record<string, { look: Look; widths: typeof current.widths; css?: string }>; chapters: Record<string, string>; tones: Record<string, number>; products: Products }
type Styled = Scene & { styles: Styles };

export const themeOf = (look: Look) => { look.surface = lit(look.paper, look.material === 'aurora' || look.material === 'blueprint' ? 0.09 : look.paper === '#ffffff' ? -0.05 : 0.035); return { background: look.paper, ink: look.ink, surface: look.surface as string, accent: look.accent, warning: '#d1452c', caption: look.ink, font: `etoki-${look.material}` }; };
/** What is put round and over a frame, whatever is on it. */
export function finish(svg: string, look: Look, w: number, h: number, first: boolean, last: boolean, clean: { box: Box; opacity: number }[] = []): string {
  const m = MATERIALS[look.material]!;
  return writeRaw(svg).replace(/(<rect width="\d+" height="\d+" fill="[^"]*"\/>)/, (all) => (first ? all + m.backdrop(look, w, h) : all))
    // Captions: what has been said is in full ink, what comes is still faint.
    .replace(/(data-etoki-role="caption-band".*?<text [^>]*?)fill="[^"]*"/, `$1fill="${look.ink}" fill-opacity=".42"`).replace(/data-etoki-role="spoken-word" fill="[^"]*"/g, `data-etoki-role="spoken-word" fill="${look.ink}" fill-opacity="1"`)
    .replace(/<text (x="([\d.-]+)" y="([\d.-]+)"[^>]*>)(.*?)<\/text>/g, (all, head, x, y, body) => { if (m.askew === undefined) return all; const words = body.replace(/<[^>]*>/g, ''); return `<text transform="rotate(${((seedOf(words) % 1000) / 500 - 1) * m.askew * Math.min(1, 9 / Math.max(1, words.length))} ${x} ${y})" ${head}${body}</text>`; })
    .replace(/<\/svg>(?=<g data-etoki-role="caption-band")/, (all) => (last && m.over !== undefined ? all + spared(m.over(look, w, h), w, h, clean) : all));
}
/** What goes over everything, but not over a product that keeps its original look. */
function spared(over: string, w: number, h: number, clean: { box: Box; opacity: number }[]): string {
  if (clean.length === 0) return over;
  return `<mask id="spared" maskUnits="userSpaceOnUse" x="0" y="0" width="${w}" height="${h}"><rect width="${w}" height="${h}" fill="#fff"/>${clean.map(({ box, opacity }) => `<rect x="${box.x}" y="${box.y}" width="${box.width}" height="${box.height}" fill="#000" fill-opacity="${opacity}"/>`).join('')}</mask><g mask="url(#spared)">${over}</g>`;
}

/** An Assembly also says how it is to be drawn: its style's settings, and three colours for each Part, by the same maths as everything flat. */
function solid(assembly: any, scene: Styled) {
  const { tones, products } = scene.styles; const drawn = new Map(scene.stage.map((i) => [i.id, products.models[i.model ?? ''] ?? products.all]));
  return { ...assembly, picture(context: any) {
    const picture = assembly.picture(context); if (drawn.get(context.id) === 'original') return picture;
    const look = current.look, how = solidOf(look); const names = Object.keys(picture.data.parts); const appeared = context.cues().filter((c: any) => c.action === 'appear').at(-1);
    const colours = Object.fromEntries(names.map((name) => { const c = tones[name] === undefined ? neutral(look) : toneOf(look, tones[name]); return [name, [lit(c, how.range[0]), c, lit(c, how.range[1])]]; }));
    return { ...picture, data: { ...picture.data, solid: how, paper: look.paper, accent: look.accent, colours, t: Math.min(9, appeared === undefined ? 9 : context.time - appeared.time) } };
  } };
}
const registryOf = (scene: Styled) => new Map([...sceneComponents(scene.plugins), ['styles/graph', graph], ['styles/infographic', infographic]].map(([type, c]: any) => [type, dressed(type === '3d/assembly' ? solid(c, scene) : c)])) as any;

function styled<T>(scene: Styled, make: (scene: Scene, registry: any) => T) {
  const registry = registryOf(scene); const known = new Map<string, T>(); const ends = scene.timeline.chapters.map((c) => ({ id: c.id, end: c.beats.at(-1)!.end }));
  return (time: number) => {
    const chapter = (ends.find((c) => time < c.end - 1e-6) ?? ends.at(-1)!).id; const name = scene.styles.chapters[chapter]!; const { look, widths, css } = scene.styles.looks[name]!; const theme = themeOf(look);
    current.look = look; current.widths = widths; startFrame(); let made = known.get(name); if (made === undefined) known.set(name, (made = make({ ...scene, theme }, registry)));
    return { look, css, made };
  };
}
export const layerRenderer: typeof core.layerRenderer = (scene) => { const at = styled(scene as Styled, core.layerRenderer); const { width, height } = scene.output; return (time, options = {}) => { const { look, css, made } = at(time); const layers = made(time, { ...options, fontFaceCss: css ?? '' }); const clean = layers.flatMap((l) => (l.kind === 'picture' && l.component === '3d/assembly' && !('solid' in (l.data as object)) ? [{ box: l.box, opacity: l.opacity }] : [])); return layers.map((l, i) => (l.kind === 'svg' ? { ...l, svg: finish(l.svg, look, width, height, i === 0, i === layers.length - 1, clean) } : l)); }; };
export const overPictureRenderer: typeof core.overPictureRenderer = (scene) => { const at = styled(scene as Styled, core.overPictureRenderer); return (time, instance, shown) => at(time).made(time, instance, shown).map(writeRaw); };
export const animationEnds: typeof core.animationEnds = (scene) => { const s = scene as Styled; const first = Object.values(s.styles.looks)[0]!; current.look = first.look; current.widths = first.widths; return core.animationEnds(scene, registryOf(s)); };
