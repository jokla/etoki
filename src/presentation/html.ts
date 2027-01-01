import { FAVICON } from './favicon.ts';
import type { Scene } from '../frame/scene.ts';
import type { PresentationSound } from '../sound/presentation.ts';
import type { PresentationData } from './page.ts';

export interface PresentationInput {
  scene: Scene;
  /** The bundled in-page code (`dist/presentation.js`). */
  pageScript: string;
  /** `@font-face` rules with fonts as data URIs. */
  fontFaceCss: string;
  /**
   * The voice of a voiced project: each narrated Beat's speech as Opus in WebM, by Beat id
   * (`presentationVoice`). Without it the Presentation is silent and has no voice toggle.
   */
  voice?: ReadonlyMap<string, Uint8Array>;
  /** The files the stage shows (`presentationFiles`), by name (`Project.files`). */
  files?: ReadonlyMap<string, PresentationFile>;
  /** The Bed, encoded, and Sound effects (`presentationSound`). Without it the Presentation has no sound toggle. */
  sound?: { data: PresentationSound; loops: ReadonlyMap<string, Uint8Array>; track: readonly Uint8Array[]; sounds: ReadonlyMap<string, Uint8Array> };
  /** What stands in for pictures that a device cannot draw (`presentationStills`). */
  stills?: PresentationStills;
}

/** The settled pictures of a Script's Beats as WebP images: each image once, and by Beat id and stage instance which of them it is. */
export interface PresentationStills {
  images: readonly Uint8Array[];
  beats: Record<string, Record<string, number>>;
}

/** A file the stage shows: embedded, or left next to the HTML at `path` (relative to it). */
export type PresentationFile = { bytes: Uint8Array } | { path: string };

/** What is on the stage is positioned (`relative`), or WebKit draws a picture over the labels that come after it. So is the Paused sign, which would else be under all that. */
const STYLE = `
html,body{margin:0;height:100%;background:#111;color:#eee;font:14px Inter,sans-serif}
body{display:grid;grid-template-columns:auto 1fr;grid-template-rows:1fr auto auto;grid-template-areas:"outline stage" "outline notes" "outline status";height:100vh;height:100dvh}
button{font:inherit;color:inherit;background:none;border:0;cursor:pointer;text-align:left}
#outline{grid-area:outline;width:300px;overflow:auto;display:flex;flex-direction:column;gap:2px;padding:8px;background:#1b1b1b}
#outline .autoplay{padding:6px 8px;border:1px solid #333;border-radius:5px;color:#bbb;font-size:12px}
#outline .toggles{display:flex;gap:4px}
#outline .toggles button{flex:1}
#outline .autoplay[aria-pressed="true"]{border-color:#5b8cff;color:#fff;background:#1e2a4a}
#outline .chapter{margin:10px 0 2px;padding:4px 6px;font-size:11px;text-transform:uppercase;letter-spacing:.06em;color:#888}
#outline .chapter.current{color:#fff}
#outline .beat{position:relative;display:grid;grid-template-columns:18px 1fr auto;gap:2px 6px;padding:6px 6px 8px;border-radius:5px;color:#777;font-size:13px;line-height:18px}
#outline .beat.past{color:#aaa}
#outline .beat.current{background:#262c3a;color:#fff}
#outline .beat.current.step-next,#outline .beat.current.step-end{background:#1b3328}
#outline .icon{font-size:12px;text-align:center}
#outline .caption{overflow:hidden;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical}
#outline .dots{display:flex;gap:3px;padding-top:6px;font-size:11px;color:#666}
#outline .dots i{width:6px;height:6px;border-radius:50%;background:#444}
#outline .dots i.fired{background:#5b8cff}
#outline .step-next .dots i.fired,#outline .step-end .dots i.fired{background:#3ecf8e}
#outline .bar{position:absolute;left:6px;right:6px;bottom:2px;height:2px;border-radius:2px;overflow:hidden}
#outline .beat:not(.step-wait) .bar{display:none}
#outline .step-wait .bar{background:#333}
#outline .bar span{display:block;height:100%;background:#5b8cff}
#outline .hint{grid-column:2/4;font-size:12px;color:#9fbaff}
#outline .hint:empty{display:none}
#outline .step-next .hint{color:#3ecf8e;animation:etoki-pulse 1.6s infinite}
#outline .step-end .hint{color:#aaa}
@keyframes etoki-pulse{50%{opacity:.45}}
#stage{grid-area:stage;min-height:0;display:grid;grid-template:minmax(0,1fr)/minmax(0,1fr);touch-action:pan-y}
#stage>*{position:relative;grid-area:1/1;width:100%;height:100%;object-fit:contain;pointer-events:none}
#paused{position:relative;grid-area:stage;justify-self:end;align-self:start;margin:8px;padding:4px 10px;border-radius:6px;background:rgba(0,0,0,.75);color:#fff;font-size:14px;line-height:20px;pointer-events:none}
body:not([data-etoki-paused="true"]) #paused{display:none}
#trouble{position:relative;grid-area:stage;justify-self:start;align-self:start;margin:8px;pointer-events:none}
#trouble p{width:fit-content;margin:0 0 6px;padding:4px 10px;border-radius:6px;background:rgba(0,0,0,.75);color:#fff;font-size:14px;line-height:20px;animation:etoki-leave 1s 10s forwards}
#trouble:empty{display:none}
@keyframes etoki-leave{to{opacity:0}}
#debug{position:fixed;z-index:2;right:0;bottom:0;max-width:100%;max-height:100%;box-sizing:border-box;overflow:hidden;margin:0;padding:8px 10px;background:rgba(0,0,0,.92);color:#9f9;font:12px/16px ui-monospace,Menlo,Consolas,monospace;white-space:pre-wrap;pointer-events:none}
#debug[hidden]{display:none}
#starting{position:fixed;inset:0;z-index:3;box-sizing:border-box;padding:15vh 24px 24px;background:#111;text-align:center;font-size:18px;line-height:1.5}
#starting p{max-width:34em;margin:0 auto 1em}
/* The page's script draws the first Beat, and with it says which that is. */
body[data-etoki-beat] #starting{display:none}
#notes{grid-area:notes;padding:10px 16px;background:#1b1b1b;font-size:18px;min-height:2.4em}
#status{grid-area:status;padding:4px 16px;background:#1b1b1b;color:#888;font-size:12px}
body.hide-outline #outline,body.hide-notes #notes,body.hide-notes #status{display:none}
body.hide-outline{grid-template-columns:1fr;grid-template-areas:"stage" "notes" "status"}
#controls{grid-area:controls;display:none;gap:6px;padding:6px 8px;background:#1b1b1b}
#controls button{flex:1;min-height:44px;padding:0 12px;border:1px solid #333;border-radius:6px;text-align:center;font-size:16px;color:#ddd}
#controls button:active{background:#262c3a}
#controls button:disabled{opacity:.35;cursor:default}
#controls .play{flex:3;white-space:nowrap}
#controls .play.due{border-color:#5b8cff;background:#1e2a4a;color:#fff}
@media (max-width:800px) and (orientation:portrait){
body,body.hide-outline{grid-template-columns:1fr;grid-template-rows:auto auto auto auto minmax(0,1fr);grid-template-areas:"stage" "controls" "notes" "status" "outline"}
/* The frame's shape, not the canvas's own: its pixels follow the size it is shown at, so it would redraw for ever. */
#stage>*{height:auto;aspect-ratio:var(--etoki-frame)}
#controls{display:flex}
#outline{width:auto;padding-bottom:max(8px,env(safe-area-inset-bottom))}
#notes{font-size:16px;min-height:0}
}
@media (max-height:500px) and (orientation:landscape){
body,body.hide-outline{grid-template-columns:1fr auto;grid-template-rows:minmax(0,1fr);grid-template-areas:"stage controls"}
#notes,#status{display:none}
#controls{display:flex;flex-direction:column;padding-right:max(8px,env(safe-area-inset-right))}
#controls button{min-width:8.5em}
#outline{position:fixed;inset:0 auto 0 0;z-index:1;width:min(300px,80vw);box-shadow:0 0 24px #000}
}
`;

/**
 * Seen until the page's script has drawn the first Beat: for a moment while the file loads, and for good where it
 * cannot run, as in the preview that Files, Mail and chat apps on an iPad or iPhone show instead of a browser. So it has to
 * say what to do without any script. The script here is on its own, and in words that old browsers know,
 * to say what went wrong when the page's own does not start.
 */
const STARTING =
  `<div id="starting" role="status"><p>Loading…</p><p>If this stays, the Presentation is open in a preview that cannot play it. Open it in a web browser, such as Safari, Chrome, Edge or Firefox.</p><p id="failed"></p></div>` +
  `<script>addEventListener("error",function(e){if(e.message&&!document.body.hasAttribute("data-etoki-beat"))document.getElementById("failed").textContent="It could not start here: "+e.message+". A newer browser may help."})</script>`;

/** Embed data inside a `<script>` element without letting it close the element or open a comment. */
const safeJson = (value: unknown) => JSON.stringify(value).replace(/</g, "\\u003c").replace(/\u2028/g, "\\u2028").replace(/\u2029/g, "\\u2029");
const safeScript = (code: string) => code.replace(/<\/script/gi, '<\\/script').replace(/<!--/g, '<\\!--');

/**
 * The Presentation: one HTML file holding the scene, the frame function, the fonts, the files
 * the stage shows and, for a voiced project, each narrated Beat's speech. Speech and files sit in
 * the embedded data, not in markup, so the file references nothing outside itself (unless the
 * project leaves its Footage in files next to it).
 */
export function buildPresentation({ scene, pageScript, fontFaceCss, voice, files, stills, sound }: PresentationInput): string {
  const data: PresentationData = { scene };
  if (voice !== undefined) data.voice = Object.fromEntries([...voice].map(([beatId, webm]) => [beatId, Buffer.from(webm).toString('base64')]));
  if (files !== undefined && files.size > 0) {
    data.files = Object.fromEntries([...files].map(([name, file]) => [name, 'bytes' in file ? { base64: Buffer.from(file.bytes).toString('base64') } : { url: file.path.split('/').map(encodeURIComponent).join('/') }]));
  }
  if (sound !== undefined) {
    const base64 = (bytes: Uint8Array) => Buffer.from(bytes).toString('base64');
    const named = (files: ReadonlyMap<string, Uint8Array>) => Object.fromEntries([...files].map(([name, bytes]) => [name, base64(bytes)]));
    data.sound = { ...sound.data, ...(sound.data.bed !== undefined ? { music: { loops: named(sound.loops), track: sound.track.map(base64) } } : {}), sounds: named(sound.sounds) };
  }
  if (stills !== undefined && stills.images.length > 0) data.stills = { images: stills.images.map((image) => Buffer.from(image).toString('base64')), beats: stills.beats };
  return (
    `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">` +
    `<title>${scene.timeline.title.replace(/&/g, '&amp;').replace(/</g, '&lt;')}</title>${FAVICON}` +
    `<style>${fontFaceCss}${STYLE}</style></head><body>` +
    STARTING +
    `<nav id="outline" aria-label="Beats"></nav><main id="stage" style="--etoki-frame:${scene.output.width}/${scene.output.height}"></main><div id="paused" role="status">❚❚ Paused</div><div id="trouble" role="status"></div>` +
    `<div id="controls"><button class="restart" aria-label="Restart from the beginning">↺</button><button class="play">▶ Play</button><button class="beats" aria-label="Beat outline">☰</button></div>` +
    `<div id="notes" aria-label="Speaker notes"></div><div id="status"></div>` +
    `<script type="application/json" id="etoki-data">${safeJson(data)}</script>` +
    `<script>${safeScript(pageScript)}</script></body></html>`
  );
}

/** Above this many bytes, many ways of sharing a file (mail, chat, wikis) refuse it. */
export const SHAREABLE_SIZE = 25_000_000;

const megabytes = (bytes: number) => `${(bytes / 1e6).toFixed(bytes < 10e6 ? 1 : 0)} MB`;

/** A warning naming the largest items of a Presentation that is too big to share easily, or undefined. */
export function sizeWarning(name: string, html: string, { scene, fontFaceCss, voice, files, stills, sound }: PresentationInput): string | undefined {
  const size = Buffer.byteLength(html);
  if (size <= SHAREABLE_SIZE) return undefined;
  // Files and speech are embedded as base64, a third larger than they are on disk.
  const embedded = (bytes: Uint8Array) => Math.ceil(bytes.length / 3) * 4;
  const shown = [...(files ?? [])].flatMap(([file, f]) => ('bytes' in f ? [{ item: file, bytes: embedded(f.bytes) }] : []));
  const videos = shown.some(({ item }) => scene.media?.[item] !== undefined);
  const items = [
    ...shown.map(({ item, bytes }) => ({ item: item.replace(/^model:([^/]+)\/(.*)$/, 'Model "$1" ($2)'), bytes })),
    { item: 'the voice', bytes: [...(voice?.values() ?? [])].reduce((sum, clip) => sum + embedded(clip), 0) },
    { item: 'the Bed and Sound effects', bytes: [...(sound?.loops.values() ?? []), ...(sound?.track ?? []), ...(sound?.sounds.values() ?? [])].reduce((sum, clip) => sum + embedded(clip), 0) },
    { item: 'the stills', bytes: (stills?.images ?? []).reduce((sum, image) => sum + embedded(image), 0) },
    { item: 'the font', bytes: Buffer.byteLength(fontFaceCss) },
    { item: 'the Models', bytes: Buffer.byteLength(JSON.stringify(scene.models)) },
    { item: 'the Plugins', bytes: Buffer.byteLength(JSON.stringify(scene.plugins ?? [])) },
  ];
  const largest = items.filter((i) => i.bytes >= size / 100).sort((a, b) => b.bytes - a.bytes).slice(0, 5);
  return (
    `${name} is ${megabytes(size)}; many ways of sharing a file stop at ${megabytes(SHAREABLE_SIZE)}. Largest items: ${largest.map((i) => `${i.item} (${megabytes(i.bytes)})`).join(', ')}.` +
    (videos ? ' Compress the videos, or set "presentation: { footage: files }" in etoki.yaml to keep them in a folder next to the HTML.' : '')
  );
}
