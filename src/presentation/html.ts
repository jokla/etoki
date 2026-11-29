import type { Scene } from '../frame/scene.ts';
import type { PresentationData } from './page.ts';

export interface PresentationInput {
  scene: Scene;
  /** The bundled in-page code (`dist/presentation.js`). */
  pageScript: string;
  /** `@font-face` rules with fonts as data URIs. */
  fontFaceCss: string;
}

const STYLE = `
html,body{margin:0;height:100%;background:#111;color:#eee;font:14px Inter,sans-serif}
body{display:grid;grid-template-columns:auto 1fr;grid-template-rows:1fr auto auto;height:100vh}
#chapters{grid-row:1/4;display:flex;flex-direction:column;gap:4px;padding:8px;background:#1b1b1b;min-width:140px}
#chapters button{text-align:left;background:none;border:0;color:#bbb;padding:6px 8px;border-radius:4px;cursor:pointer;font:inherit}
#chapters button.current{background:#333;color:#fff}
#stage{min-height:0;display:flex}
#stage svg{width:100%;height:100%}
#notes{padding:10px 16px;background:#1b1b1b;font-size:18px;min-height:2.4em}
#status{padding:4px 16px;background:#1b1b1b;color:#888;font-size:12px}
body.hide-chapters #chapters,body.hide-notes #notes,body.hide-notes #status{display:none}
body.hide-chapters{grid-template-columns:1fr}
`;

/** Embed data inside a `<script>` element without letting it close the element or open a comment. */
const safeJson = (value: unknown) => JSON.stringify(value).replace(/</g, "\\u003c").replace(/\u2028/g, "\\u2028").replace(/\u2029/g, "\\u2029");
const safeScript = (code: string) => code.replace(/<\/script/gi, '<\\/script').replace(/<!--/g, '<\\!--');

/** The Presentation: one HTML file holding the scene, the frame function and the fonts. */
export function buildPresentation({ scene, pageScript, fontFaceCss }: PresentationInput): string {
  const data: PresentationData = { scene };
  return (
    `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">` +
    `<title>${scene.timeline.title.replace(/&/g, '&amp;').replace(/</g, '&lt;')}</title>` +
    `<style>${fontFaceCss}${STYLE}</style></head><body>` +
    `<nav id="chapters" aria-label="Chapters"></nav><main id="stage"></main>` +
    `<div id="notes" aria-label="Speaker notes"></div><div id="status"></div>` +
    `<script type="application/json" id="etoki-data">${safeJson(data)}</script>` +
    `<script>${safeScript(pageScript)}</script></body></html>`
  );
}
