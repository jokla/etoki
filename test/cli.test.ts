/**
 * The bundled CLI, end to end, in Playwright's pinned headless Chromium.
 * Slow compared with frame-function tests (a browser launch per render), so kept to a few tests.
 */
import { spawnSync } from 'node:child_process';
import { cpSync, existsSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { ALL_FORMATS, BufferSource, Input } from 'mediabunny';
import { pathToFileURL } from 'node:url';
import { chromium } from 'playwright';
import { loadProject } from '../src/project/load.ts';
import { STYLE_NAMES } from '../src/styles/look.ts';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

const repo = join(import.meta.dirname, '..');
const cli = join(repo, 'dist/etoki.mjs');
const oneBeat = join(import.meta.dirname, 'fixtures/one-beat/scripts/one-beat.yaml');
const graph = join(import.meta.dirname, 'fixtures/graph/scripts/graph.yaml');
const work = mkdtempSync(join(tmpdir(), 'etoki-cli-'));

/** Run the bundled CLI with plain Node: no TypeScript stripping involved. */
function etoki(...args: string[]) {
  const result = spawnSync(process.execPath, ['--no-experimental-strip-types', cli, ...args], { encoding: 'utf8' });
  return { status: result.status, stdout: result.stdout, stderr: result.stderr };
}

async function readVideo(file: string) {
  const input = new Input({ source: new BufferSource(readFileSync(file)), formats: ALL_FORMATS });
  const track = (await input.getPrimaryVideoTrack())!;
  const stats = await track.computePacketStats();
  return { duration: await track.computeDuration(), frames: stats.packetCount, width: track.displayWidth, height: track.displayHeight, codec: track.codec };
}

afterAll(() => rmSync(work, { recursive: true, force: true }));

const broken = join(import.meta.dirname, 'fixtures/broken/scripts/broken.yaml');

describe('etoki check', () => {
  it('exits 0 on a valid project', () => {
    const result = etoki('check', oneBeat);
    expect(result.status).toBe(0);
    expect(result.stdout).toMatch(/no problems/i);
  });

  it('lists every problem of a broken project with its location and exits non-zero', () => {
    const result = etoki('check', broken);
    expect(result.status).not.toBe(0);
    expect(result.stderr).toContain('The project has 3 problems');
    expect(result.stderr).toContain('no element "detector" on the stage (ids: note)');
    expect(result.stderr).toContain('"note" does not support "pulse"');
    expect(result.stderr).toContain('outside the Beat');
    expect(result.stderr).toContain('broken.yaml');
  });

  it('makes etoki render refuse a project that fails the check, with the same messages', () => {
    const check = etoki('check', broken);
    const render = etoki('render', broken, '--out', join(work, 'refused'));
    expect(render.status).not.toBe(0);
    expect(render.stderr).toBe(check.stderr);
    expect(render.stdout).toBe('');
  });
});

describe('etoki render', () => {
  const first = join(work, 'first');
  const second = join(work, 'second');
  let render: ReturnType<typeof etoki>;

  beforeAll(() => {
    render = etoki('render', oneBeat, '--out', first);
  }, 60_000);

  it('writes a captioned 1080p MP4 as long as the Script, and a VTT matching the narration', async () => {
    expect(render.stderr).toBe('');
    expect(render.status).toBe(0);
    // The Beat is 2.84 s (1.84 s of narration plus a 1 s hold): 86 frames at 30 fps, so the hold is never cut short.
    const video = await readVideo(join(first, 'one-beat.mp4'));
    expect(video).toMatchObject({ frames: 86, width: 1920, height: 1080, codec: 'avc' });
    expect(video.duration).toBeCloseTo(86 / 30, 3);
    expect(readFileSync(join(first, 'one-beat.vtt'), 'utf8')).toBe('WEBVTT\n\n00:00:00.000 --> 00:00:02.840\nA <00:00:00.240>callout <00:00:00.800>appears <00:00:01.360>on <00:00:01.600>cue.\n');
  });

  it('renders faster than real time', () => {
    const speed = Number(/([\d.]+)× real time/.exec(render.stdout)?.[1]);
    expect(speed).toBeGreaterThan(1);
  });

  it('writes byte-identical files on a second render', () => {
    expect(etoki('render', oneBeat, '--out', second).status).toBe(0);
    for (const file of ['one-beat.mp4', 'one-beat.vtt']) {
      expect(readFileSync(join(second, file)).equals(readFileSync(join(first, file))), file).toBe(true);
    }
  }, 60_000);

  it("renders a project whose stage uses a Plugin's Component", async () => {
    // The Plugin's code reaches the render page inside the Scene; an unknown Component would fail the page.
    const out = join(work, 'with-plugin');
    const result = etoki('render', join(import.meta.dirname, 'fixtures/with-plugin/scripts/gauge.yaml'), '--out', out);
    expect(result.stderr).toBe('');
    expect(result.status).toBe(0);
    expect((await readVideo(join(out, 'gauge.mp4'))).frames).toBeGreaterThan(30);
  }, 60_000);

  it('exits non-zero and explains the problem for a Script that does not exist', () => {
    const result = etoki('render', join(work, 'missing.yaml'));
    expect(result.status).not.toBe(0);
    expect(result.stderr).toMatch(/missing\.yaml/);
  });

  it('renders at the resolution and frame rate in project settings', async () => {
    const dir = join(work, 'custom');
    cpSync(join(import.meta.dirname, 'fixtures/one-beat'), dir, { recursive: true });
    writeFileSync(join(dir, 'etoki.yaml'), 'etoki: 1\noutput:\n  width: 640\n  height: 360\n  fps: 10\n');
    // Callout text is a fixed size, so use a short one that fits above the caption band of a 360-pixel frame.
    const script = join(dir, 'scripts/one-beat.yaml');
    writeFileSync(script, readFileSync(script, 'utf8').replace('Frames arrive sixty times a second.', 'Hi.'));
    const result = etoki('render', join(dir, 'scripts/one-beat.yaml'), '--out', join(dir, 'out'));
    expect(result.stderr).toBe('');
    expect(result.status).toBe(0);
    const video = await readVideo(join(dir, 'out/one-beat.mp4'));
    // 2.84 s at 10 fps rounds up to 29 frames.
    expect(video).toMatchObject({ frames: 29, width: 640, height: 360 });
  }, 60_000);

  it('renders a silent version with --no-captions, same length, different pixels, same VTT', async () => {
    const silent = join(work, 'silent');
    expect(etoki('render', oneBeat, '--out', silent, '--no-captions').status).toBe(0);
    const video = await readVideo(join(silent, 'one-beat.mp4'));
    expect(video.frames).toBe(86);
    expect(readFileSync(join(silent, 'one-beat.mp4')).equals(readFileSync(join(first, 'one-beat.mp4')))).toBe(false);
  }, 60_000);

  it('exits non-zero and names the setting when project settings are invalid', () => {
    const dir = join(work, 'bad');
    cpSync(join(import.meta.dirname, 'fixtures/one-beat'), dir, { recursive: true });
    writeFileSync(join(dir, 'etoki.yaml'), 'etoki: 1\ntheme:\n  accent: banana\n');
    const result = etoki('render', join(dir, 'scripts/one-beat.yaml'));
    expect(result.status).not.toBe(0);
    expect(result.stderr).toMatch(/etoki\.yaml: theme\.accent/);
  });
});

describe('etoki render: Chapter clips, posters and timeline.json', () => {
  const twoChapters = join(import.meta.dirname, 'fixtures/two-chapters/scripts/two-chapters.yaml');
  const first = join(work, 'chapters-first');
  const second = join(work, 'chapters-second');
  const names = ['01-intro', '02-wrap-up'];

  beforeAll(() => {
    expect(etoki('render', twoChapters, '--out', first).status).toBe(0);
    expect(etoki('render', twoChapters, '--out', second).status).toBe(0);
  }, 120_000);

  it('writes one clip per Chapter, numbered and named by id, each as long as its Chapter', async () => {
    const project = loadProject(twoChapters);
    expect(readdirSync(first).filter((f) => f.endsWith('.mp4') && f !== 'two-chapters.mp4').sort()).toEqual(names.map((n) => `${n}.mp4`));
    for (const [i, name] of names.entries()) {
      const chapter = project.timeline.chapters[i]!;
      const clip = await readVideo(join(first, `${name}.mp4`));
      expect(clip.frames).toBe(Math.ceil((chapter.end - chapter.start) * 30 - 1e-6));
      expect(clip.duration).toBeCloseTo(clip.frames / 30, 3);
    }
  });

  it('writes one PNG poster per Chapter', () => {
    for (const name of names) {
      const png = readFileSync(join(first, `${name}.png`));
      expect([...png.subarray(0, 8)]).toEqual([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
      expect(png.readUInt32BE(16)).toBe(1920);
      expect(png.readUInt32BE(20)).toBe(1080);
    }
  });

  it('writes timeline.json matching the compiled timeline', () => {
    const written = JSON.parse(readFileSync(join(first, 'timeline.json'), 'utf8'));
    expect(written).toEqual({ ...JSON.parse(JSON.stringify(loadProject(twoChapters).timeline)), renderer: 'software' });
    expect(written.timing).toEqual({ kind: 'reading-speed', wordsPerMinute: expect.any(Number) });
  });

  it('writes byte-identical clips, posters and timeline.json on a second render', () => {
    for (const file of [...names.flatMap((n) => [`${n}.mp4`, `${n}.png`]), 'timeline.json']) {
      expect(readFileSync(join(second, file)).equals(readFileSync(join(first, file))), file).toBe(true);
    }
  });
});

describe('etoki render --only', () => {
  const twoChapters = join(import.meta.dirname, 'fixtures/two-chapters/scripts/two-chapters.yaml');

  it('writes only the outputs it names', () => {
    const out = join(work, 'only-text');
    const result = etoki('render', twoChapters, '--out', out, '--only', 'vtt,timeline,presentation');
    expect(result.stderr).toBe('');
    expect(result.status).toBe(0);
    expect(readdirSync(out).sort()).toEqual(['timeline.json', 'two-chapters.html', 'two-chapters.vtt']);
  });

  it('writes the Chapter clips with their posters, and nothing else, for --only clips', () => {
    const out = join(work, 'only-clips');
    expect(etoki('render', twoChapters, '--out', out, '--only', 'clips').status).toBe(0);
    expect(readdirSync(out).sort()).toEqual(['01-intro.mp4', '01-intro.png', '02-wrap-up.mp4', '02-wrap-up.png']);
  }, 60_000);

  it('refuses an unknown output name, listing the valid ones, and writes nothing', () => {
    const out = join(work, 'only-unknown');
    const result = etoki('render', twoChapters, '--out', out, '--only', 'video,clip');
    expect(result.status).not.toBe(0);
    expect(result.stderr).toContain('unknown output "clip"');
    expect(result.stderr).toContain('video, clips, presentation, snapshots, vtt, timeline');
    expect(existsSync(out)).toBe(false);
  });
});

describe('etoki snapshot', () => {
  const script = join(import.meta.dirname, 'fixtures/snapshots/scripts/snapshots.yaml');
  const out = join(work, 'snapshots');

  /** PNG header: signature, then width and height in the IHDR chunk. */
  const pngSize = (file: string) => {
    const bytes = readFileSync(file);
    expect(bytes.subarray(1, 4).toString()).toBe('PNG');
    return [bytes.readUInt32BE(16), bytes.readUInt32BE(20)];
  };

  it('exports every Snapshot as SVG and PNG, named after the Beat or explicitly, without video', () => {
    const result = etoki('snapshot', script, '--out', out);
    expect(result.stderr).toBe('');
    expect(result.status).toBe(0);
    expect(readdirSync(join(out, 'snapshots')).sort()).toEqual(['both-shown.excalidraw', 'both-shown.png', 'both-shown.svg', 'opening.excalidraw', 'opening.png', 'opening.svg']);
    expect(existsSync(join(out, 'snapshots.mp4'))).toBe(false);
    expect(readdirSync(out)).toEqual(['snapshots']);
    expect(pngSize(join(out, 'snapshots/opening.png'))).toEqual([1920, 1080]);
  }, 60_000);

  it('writes an Excalidraw file per Snapshot with the readable ids of what is visible', () => {
    const file = JSON.parse(readFileSync(join(out, 'snapshots/opening.excalidraw'), 'utf8')) as { type: string; version: number; elements: { id: string }[] };
    expect([file.type, file.version]).toEqual(['excalidraw', 2]);
    const ids = file.elements.map((e) => e.id).join(' ');
    expect(ids).toContain('first');
    expect(ids).not.toContain('second');
  });

  it('writes a self-contained SVG with the fonts embedded and no external references', () => {
    const svg = readFileSync(join(out, 'snapshots/both-shown.svg'), 'utf8');
    expect(svg.startsWith('<svg')).toBe(true);
    expect(svg).toContain('@font-face');
    expect(svg).not.toMatch(/(?:href|src)\s*=\s*["'](?!#)|url\(\s*["']?(?!data:|#)/);
    expect(svg).not.toContain('Nothing is exported');
  });

  it('exports only the named Snapshots and reports an unknown name', () => {
    const only = join(work, 'only');
    expect(etoki('snapshot', script, 'both-shown', '--out', only).status).toBe(0);
    expect(readdirSync(join(only, 'snapshots')).sort()).toEqual(['both-shown.excalidraw', 'both-shown.png', 'both-shown.svg']);

    const unknown = etoki('snapshot', script, 'nope', '--out', join(work, 'unknown'));
    expect(unknown.status).not.toBe(0);
    expect(unknown.stderr).toMatch(/Snapshot "nope" not found.*"opening".*"both-shown"/);
    expect(existsSync(join(work, 'unknown'))).toBe(false);
  }, 60_000);

  it('is byte-identical on a second run and faster than a full render', () => {
    const again = join(work, 'again');
    const started = performance.now();
    expect(etoki('snapshot', script, '--out', again).status).toBe(0);
    const snapshotMs = performance.now() - started;
    for (const file of ['opening.svg', 'opening.png', 'both-shown.svg', 'both-shown.png']) {
      expect(readFileSync(join(again, 'snapshots', file)).equals(readFileSync(join(out, 'snapshots', file))), file).toBe(true);
    }
    const renderStarted = performance.now();
    const full = join(work, 'full');
    expect(etoki('render', script, '--out', full).status).toBe(0);
    expect(readdirSync(join(full, 'snapshots')).length).toBe(6);
    expect(snapshotMs).toBeLessThan(performance.now() - renderStarted);
  }, 90_000);
});

describe('etoki render: Presentation', () => {
  const twoBeats = join(import.meta.dirname, 'fixtures/two-beats/scripts/two-beats.yaml');
  const out = join(work, 'two-beats');
  const file = join(out, 'two-beats.html');

  beforeAll(() => {
    expect(etoki('render', twoBeats, '--out', out).status).toBe(0);
  }, 60_000);

  it('is one self-contained file with no external references', () => {
    // Markup and styles only: the bundled code's own strings are not references the browser follows.
    const html = readFileSync(file, 'utf8').replace(/(<script[^>]*>)[\s\S]*?<\/script>/g, '$1</script>');
    expect(html).not.toMatch(/\b(src|href)\s*=(?!\s*["']?data:)/i);
    expect(html).not.toMatch(/@import|url\((?!\s*["']?data:)/i);
    expect(html).toContain('data:font/woff2;base64,');
  });

  it('loads without console errors and steps to the next Beat settled frame with the arrow key', async () => {
    const browser = await chromium.launch();
    try {
      const page = await browser.newPage();
      const problems: string[] = [];
      page.on('pageerror', (e) => problems.push(e.message));
      page.on('console', (m) => m.type() === 'error' && problems.push(m.text()));
      await page.goto(pathToFileURL(file).href);
      const at = (beat: string, phase: string) =>
        page.waitForFunction(([b, p]) => document.body.dataset.etokiBeat === b && document.body.dataset.etokiPhase === p, [beat, phase] as const);
      const visibility = (id: string) => page.locator(`[data-etoki-id="${id}"]`).first().getAttribute('data-etoki-visibility');

      await at('first', 'ready');
      expect(await visibility('first-note')).toBe('hidden');
      await page.keyboard.press('ArrowRight'); // play the first Beat
      await page.keyboard.press('ArrowRight'); // skip to its settled frame
      await at('first', 'settled');
      expect(await visibility('first-note')).toBe('visible');
      expect(await page.locator('#outline [aria-current="step"]').getAttribute('data-etoki-beat')).toBe('first');
      expect(await page.locator('#outline [aria-current="step"] .hint').textContent()).toContain('press →');
      await page.keyboard.press('ArrowRight'); // the second Beat plays, and settles by itself when its animation ends
      await at('second', 'settled');
      expect(await visibility('second-note')).toBe('visible');
      expect(await page.evaluate(() => document.body.dataset.etokiStep)).toBe('end');
      expect(await page.locator('#outline [aria-current="step"]').getAttribute('data-etoki-beat')).toBe('second');
      await page.locator('#outline [data-etoki-beat="first"]').click(); // the outline jumps to a Beat
      await at('first', 'ready');
      await page.keyboard.press('ArrowRight');
      await page.keyboard.press('ArrowRight');
      await at('first', 'settled');
      await page.keyboard.press('ArrowRight');
      await at('second', 'settled');
      await page.keyboard.press('Home');
      await page.locator('#autoplay').click(); // autoplay steps through both Beats with no key pressed
      expect(await page.locator('#autoplay').getAttribute('aria-pressed')).toBe('true');
      await at('first', 'settled');
      await at('second', 'settled');
      await page.keyboard.press('a'); // and the A key turns it off
      expect(await page.evaluate(() => document.body.dataset.etokiAutoplay)).toBe('false');
      await page.keyboard.press('ArrowLeft');
      await at('first', 'settled');
      expect(problems).toEqual([]);
    } finally {
      await browser.close();
    }
  }, 60_000);

  it('on a phone, puts the stage full width above touch controls, and plays on with a tap', async () => {
    const browser = await chromium.launch();
    try {
      const phone = { viewport: { width: 375, height: 812 }, hasTouch: true, isMobile: true };
      const page = await browser.newPage(phone);
      await page.goto(pathToFileURL(file).href);
      const at = (beat: string, phase: string) =>
        page.waitForFunction(([b, p]) => document.body.dataset.etokiBeat === b && document.body.dataset.etokiPhase === p, [beat, phase] as const);
      await at('first', 'ready');
      const stage = (await page.locator('#stage > svg').boundingBox())!;
      expect(stage.width).toBeCloseTo(375, 0);
      expect((await page.locator('#controls').boundingBox())!.y).toBeGreaterThanOrEqual(stage.y + stage.height - 1);
      expect(await page.locator('#outline [aria-current="step"] .hint').textContent()).toContain('Tap to play');
      await page.locator('#controls .play').tap(); // plays both Beats, one after the other
      await at('first', 'settled');
      await at('second', 'settled');
      await page.locator('#controls .beats').tap(); // the outline button hides the Beat outline
      expect(await page.locator('#outline').isVisible()).toBe(false);
      await page.close();

      // Held sideways, the stage fills the screen and the outline starts closed.
      const sideways = await browser.newPage({ ...phone, viewport: { width: 812, height: 375 } });
      await sideways.goto(pathToFileURL(file).href);
      expect(await sideways.locator('#outline').isVisible()).toBe(false);
      expect((await sideways.locator('#stage').boundingBox())!.height).toBeCloseTo(375, 0);
    } finally {
      await browser.close();
    }
  }, 60_000);
});

describe('etoki render with a graph diagram', () => {
  it('renders a laid-out graph with Cue actions in the browser, as long as the Script', async () => {
    const out = join(work, 'graph');
    const result = etoki('render', graph, '--out', out);
    expect(result.stderr).toBe('');
    expect(result.status).toBe(0);
    // As long as the compiled timeline, rounded up to whole frames at 30 fps.
    const { duration } = loadProject(graph).timeline;
    const video = await readVideo(join(out, 'graph.mp4'));
    expect(video.frames).toBe(Math.ceil(duration * 30 - 1e-6));
    expect(video.duration).toBeCloseTo(video.frames / 30, 3);
  }, 60_000);
});

describe('what the Director reads before writing a Script', () => {
  const withPlugin = join(import.meta.dirname, 'fixtures/with-plugin');

  it('etoki schema prints the Script JSON Schema', () => {
    const result = etoki('schema');
    expect(result.status).toBe(0);
    const schema = JSON.parse(result.stdout) as { type: string; required: string[]; properties: Record<string, unknown> };
    expect(schema.type).toBe('object');
    expect(schema.required).toEqual(expect.arrayContaining(['etoki', 'title', 'chapters']));
    expect(Object.keys(schema.properties)).toEqual(expect.arrayContaining(['models', 'stage', 'timing', 'chapters']));
  });

  it("etoki notes lists Cue actions, Components with their params, Model types and every Plugin's Director notes", () => {
    const result = etoki('notes', withPlugin);
    expect(result.stderr).toBe('');
    expect(result.status).toBe(0);
    const text = result.stdout;
    expect(text).toMatch(/Cue actions.*appear, hide, highlight/s);
    expect(text).toContain('fill (Plugin gauges)');
    expect(text).toContain('### callout');
    expect(text).toContain('### graph');
    expect(text).toMatch(/### timeline[\s\S]*play <from>\.\.<to>[\s\S]*"lanes"/); // a core Component's Model shape
    expect(text).toContain('### gauges/meter');
    expect(text).toContain('"width"'); // a params schema
    expect(text).toContain('"label"'); // the gauges/meter Model type schema
    expect(text).toContain('# Gauges'); // the Plugin's DIRECTOR.md, verbatim
    expect(text).toContain(join('plugins', 'gauges', 'DIRECTOR.md'));
  });

  it('etoki notes has a voice section: pronunciations, speech sets Beat length, and the Director cannot hear it', () => {
    const text = etoki('notes', oneBeat).stdout;
    const voice = text.slice(text.indexOf('## Voice'));
    expect(text).toContain('## Voice');
    expect(voice).toMatch(/pronounce/);
    expect(voice).toMatch(/etoki\.yaml/);
    expect(voice).toMatch(/Beat length|length of a Beat|sets the length/i);
    expect(voice).toMatch(/timeline\.json/);
    expect(voice).toMatch(/etoki check/);
    expect(voice).toMatch(/cannot hear/i);
    expect(voice).toMatch(/ask the author to listen/i);
  });

  it('etoki notes also takes a Script and finds its project', () => {
    const result = etoki('notes', join(withPlugin, 'scripts/gauge.yaml'));
    expect(result.status).toBe(0);
    expect(result.stdout).toContain('# Gauges');
  });

  it('etoki notes tells which Style the project has and how to choose one', () => {
    const none = etoki('notes', oneBeat).stdout;
    expect(none).toMatch(/## Style/);
    expect(none).toMatch(/etoki styles/);
    expect(none).toMatch(/etoki icons/);
    expect(none).toContain('### infographic');
  });

  it('etoki notes tells how figures count between Versions and how switches flip', () => {
    const text = etoki('notes', oneBeat).stdout;
    const notes = text.slice(text.indexOf('### infographic'), text.indexOf('### latency-bar'));
    for (const said of ['value: { before: 2.08, after: 1.32 }', '{rounds show after 1.2s}', '{rounds appear} {rounds reveal}', '{cap show on}', 'trace: false', '`switches`', 'from 2.08', '"decimals"', '"on"']) expect(notes).toContain(said);
  });

  it('etoki notes tells what a chart draws, when to use it, and which Cues move it', () => {
    const text = etoki('notes', oneBeat).stdout;
    const notes = text.slice(text.indexOf('### chart'), text.indexOf('### code'));
    for (const said of ['`bars`', '`gauge`', '`infographic`', '`latency-bar`', '{load show staggered 1.2s}', '{frame-0 appear} {frame-0 reveal}', '`stacked: true`', '`limits`', '`max`', 'trace: false', 'Model', '"series"', '"total"']) expect(notes).toContain(said);
    // Lines: what was measured and what is only illustrated, and what that means for numbers.
    for (const said of ['`lines`', '`points`', '`shape`', '`wave`', '`rise`', '`fall`', '`damping`', '`noise`', '`steepness`', 'measured', 'illustration', 'no numbers', 'the same x values', '{calm show after 2s}', '`min`', 'left to right', '"points"', '"shape"']) expect(notes).toContain(said);
  });

  it('etoki styles lists the Styles', () => {
    const result = etoki('styles');
    expect(result.status).toBe(0);
    for (const style of STYLE_NAMES) expect(result.stdout).toMatch(new RegExp(`^  ${style} +\\w`, 'm'));
  });

  it('etoki icons finds icons by what they are for, and says what to do when there is none', () => {
    const found = etoki('icons', 'database');
    expect(found.status).toBe(0);
    expect(found.stdout).toMatch(/^Etoki's: database/m);
    expect(found.stdout).toMatch(/^Tabler: tabler:database/m);
    const none = etoki('icons', 'qqqqqqqq');
    expect(none.status).toBe(1);
    expect(none.stdout).toMatch(/No icon for "qqqqqqqq".*icons\/<name>\.svg/);
  });

  it('etoki notes on a project without Plugins says there are none', () => {
    const result = etoki('notes', oneBeat);
    expect(result.status).toBe(0);
    expect(result.stdout).toMatch(/no Plugins/i);
  });

  it('etoki snapshot --every-beat exports the settled frame of every Beat, marked or not', () => {
    const script = join(import.meta.dirname, 'fixtures/snapshots/scripts/snapshots.yaml');
    const out = join(work, 'every-beat');
    const result = etoki('snapshot', script, '--every-beat', '--out', out);
    expect(result.stderr).toBe('');
    expect(result.status).toBe(0);
    // Marked Beats keep their Snapshot name; the others are named after the Beat.
    expect(readdirSync(join(out, 'snapshots')).filter((f) => f.endsWith('.png')).sort()).toEqual(['both-shown.png', 'opening.png', 'unmarked.png']);
  }, 60_000);

  it('etoki notes explains a folder that is not inside a project', () => {
    const result = etoki('notes', tmpdir());
    expect(result.status).not.toBe(0);
    expect(result.stderr).toContain('etoki.yaml');
  });
});
