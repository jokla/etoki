/**
 * What the touch checks share: `npm run test:browsers` on emulated touch viewports, and
 * `npm run test:devices` on simulated phones and tablets. One small voiced Presentation, and its
 * settled frames compared with those of desktop Chromium at the same Stage size.
 */
import { spawnSync } from 'node:child_process';
import { appendFileSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import type { Browser } from 'playwright';
import { assemblyProject } from './assembly.ts';
import { DEVICE_SSIM_LIMIT, SSIM_LIMIT, worstSquares } from './ssim.ts';

const repo = join(import.meta.dirname, '../..');
const cli = join(repo, 'dist/etoki.mjs');
/** Pictures that differ are written here, for a look. */
export const kept = join(repo, 'out/browsers');

export const BEATS = ['first', 'second'] as const;
export type BeatId = (typeof BEATS)[number];

export interface StageBox {
  x: number;
  y: number;
  width: number;
  height: number;
}

/** Renders a fast 2-Beat voiced Presentation combining a 3D Assembly with Part labels and a graph Component. */
export function renderFixture(root: string): string {
  const script = assemblyProject(root, {
    size: [1280, 720],
    model: `parts:
  left: { from: [left], label: Sensor, tone: 1 }
  middle: { from: [middle], label: Lens, tone: 2 }
  right: { from: [right], label: Board, tone: 3 }
`,
    stage: ['area: { x: 0, width: 0.55 }'],
    beats: [
      '{ id: first, say: "The {left label} sensor feeds the {flow.camera pulse} camera.", hold: 0.4s }',
      '{ id: second, say: "{device explode 0.6s} Then the {right label} board routes to the {flow.router highlight} router.", hold: 0.4s }',
    ],
  });
  const text = readFileSync(script, 'utf8').replace(
    '\nchapters:',
    `\n  - id: flow
    component: graph
    area: { x: 0.55, width: 0.45 }
    visible: true
    params:
      nodes:
        - { id: camera, label: Camera }
        - { id: router, label: Router }
      connections:
        - { from: camera, to: router }
chapters:`,
  );
  writeFileSync(script, text);
  appendFileSync(join(root, 'etoki.yaml'), '\nvoice: {}\n');
  const out = join(root, 'out');
  const { status, stderr } = spawnSync(process.execPath, ['--no-experimental-strip-types', cli, 'render', script, '--out', out, '--only', 'presentation'], { encoding: 'utf8' });
  if (status !== 0) throw new Error(`etoki render ended with ${status}:\n${stderr}`);
  return join(out, 'device.html');
}

/** Captures settled Stage frames in desktop Chromium at the exact same CSS Stage size and scale factor. */
export async function captureDesktopBaseline(chromium: Browser, file: string, stageBox: StageBox, deviceScaleFactor: number): Promise<Map<BeatId, Buffer>> {
  const context = await chromium.newContext({
    viewport: { width: Math.max(1280, Math.ceil(stageBox.width) + 20), height: Math.max(900, Math.ceil(stageBox.height) + 20) },
    deviceScaleFactor,
    hasTouch: false,
    isMobile: false,
  });
  const page = await context.newPage();
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  const captures = new Map<BeatId, Buffer>();
  // GitHub's Macs draw a simulator beside this, and take minutes for what is a second elsewhere.
  page.setDefaultTimeout(180_000);
  try {
    await page.goto(pathToFileURL(file).href);
    await page.addStyleTag({
      content: `body{display:block!important}#outline,#controls,#notes,#status{display:none!important}#stage{width:${stageBox.width}px!important;height:${stageBox.height}px!important}`,
    });
    // Silence voice while keeping captions on so frames match the touch playback.
    await page.keyboard.press('v');
    for (const beat of BEATS) {
      await page.waitForFunction(
        (id) => {
          const { etokiBeat, etokiPhase } = document.body.dataset;
          if (etokiBeat === id && etokiPhase === 'settled') return true;
          document.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight' }));
          return false;
        },
        beat,
        { polling: 50 },
      );
      await page.waitForFunction(() => [...document.querySelectorAll<HTMLElement>('[data-etoki-picture]')].every((p) => !['false', 'moving'].includes(p.dataset.etokiReady ?? '')));
      captures.set(beat, await page.locator('#stage').screenshot());
    }
  } finally {
    await context.close();
  }
  if (errors.length > 0) throw new Error(`The page logged errors in desktop Chromium: ${errors.join('; ')}`);
  return captures;
}

/** Compares each Beat's settled Stage frame against the desktop Chromium baseline tile by tile. `density`: see `worstSquares`. */
export async function compareSettledFrames(
  chromium: Browser,
  baseline: Map<BeatId, Buffer>,
  actual: Map<BeatId, Buffer>,
  tag: string,
  saveDiffs: boolean,
  density?: number,
): Promise<{ ok: boolean; unlike: string[]; report: Record<string, { least: number; x: number; y: number }> }> {
  const pairs = BEATS.map((beat) => [baseline.get(beat)!, actual.get(beat)!] as const);
  const scores = await worstSquares(chromium, pairs, density);
  const report = Object.fromEntries(BEATS.map((beat, i) => [beat, scores[i]!]));
  const unlike: string[] = [];
  for (const beat of BEATS) {
    const score = report[beat]!;
    if (score.least >= (density === undefined ? SSIM_LIMIT : DEVICE_SSIM_LIMIT)) continue;
    unlike.push(`${beat}: ${score.least.toFixed(2)} at ${score.x}, ${score.y}`);
    if (saveDiffs) {
      mkdirSync(kept, { recursive: true });
      writeFileSync(join(kept, `touch-${tag}-${beat}-actual.png`), actual.get(beat)!);
      writeFileSync(join(kept, `touch-${tag}-${beat}-baseline.png`), baseline.get(beat)!);
    }
  }
  return { ok: unlike.length === 0, unlike, report };
}
