/**
 * A stand-in Component: a pure function of time that returns a full SVG document.
 * It exercises what real frames will need: text in an embedded font, rounded boxes,
 * dashed arrows, a moving token, a growing bar and fades.
 */
export const WIDTH = 1920;
export const HEIGHT = 1080;

const ease = (x: number) => (x < 0.5 ? 4 * x * x * x : 1 - (-2 * x + 2) ** 3 / 2);
const clamp01 = (x: number) => Math.min(1, Math.max(0, x));
const phase = (t: number, from: number, to: number) => ease(clamp01((t - from) / (to - from)));

export function frameSvg(t: number, fontBase64: string): string {
  const boxes = [
    { id: 'camera', label: 'Camera', x: 160, at: 0 },
    { id: 'router', label: 'Frame router', x: 760, at: 0.4 },
    { id: 'display', label: 'Display', x: 1360, at: 0.8 },
  ];
  const tokenX = 160 + 200 + (1360 - 360) * phase(t, 1.2, 2.6);
  const bar = 1200 * phase(t, 2.6, 3.6);

  const shapes = boxes
    .map((b) => {
      const o = phase(t, b.at, b.at + 0.4);
      return `<g opacity="${o.toFixed(4)}" transform="translate(${b.x} ${400 + 30 * (1 - o)})">
        <rect width="400" height="160" rx="24" fill="#eef6f0" stroke="#1f2a44" stroke-width="5"/>
        <text x="200" y="98" text-anchor="middle" font-family="Inter" font-size="48" fill="#1f2a44">${b.label}</text>
      </g>`;
    })
    .join('');

  return `<svg xmlns="http://www.w3.org/2000/svg" width="${WIDTH}" height="${HEIGHT}" viewBox="0 0 ${WIDTH} ${HEIGHT}">
  <style>@font-face { font-family: Inter; src: url(data:font/woff2;base64,${fontBase64}) format("woff2"); }</style>
  <rect width="100%" height="100%" fill="#ffffff"/>
  <path d="M560 480 H760 M1160 480 H1360" stroke="#1f2a44" stroke-width="4" stroke-dasharray="14 10" fill="none"/>
  ${shapes}
  <circle cx="${tokenX.toFixed(2)}" cy="480" r="18" fill="#d6247a" opacity="${phase(t, 1.0, 1.2).toFixed(4)}"/>
  <rect x="360" y="700" width="${bar.toFixed(2)}" height="12" rx="6" fill="#2457d6"/>
  <text x="960" y="770" text-anchor="middle" font-family="Inter" font-size="40" fill="#2457d6" opacity="${phase(t, 3.4, 3.8).toFixed(4)}">27.7 ms end to end</text>
  <text x="960" y="1000" text-anchor="middle" font-family="Inter" font-size="40" fill="#1f2a44">t = ${t.toFixed(3)} s</text>
</svg>`;
}
