import { cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { DOMParser } from 'linkedom';
import { afterAll, describe, expect, it } from 'vitest';
import { frameRenderer } from '../src/frame/frame.ts';
import { loadProject } from '../src/project/load.ts';
import { ProjectError } from '../src/project/problems.ts';
import { projectFontFaceCss } from '../src/render/fonts.ts';

const work = mkdtempSync(join(tmpdir(), 'etoki-settings-'));
afterAll(() => rmSync(work, { recursive: true, force: true }));

let counter = 0;
/** A copy of the one-beat fixture with the given project settings; returns its Script path. */
function projectWith(settings: string): string {
  const dir = join(work, `p${counter++}`);
  cpSync(join(import.meta.dirname, 'fixtures/one-beat'), dir, { recursive: true });
  writeFileSync(join(dir, 'etoki.yaml'), `etoki: 1\n${settings}`);
  return join(dir, 'scripts/one-beat.yaml');
}

function frame(script: string, options?: { captions?: boolean }) {
  const svg = frameRenderer(loadProject(script).scene)(1.0, options);
  return new DOMParser().parseFromString(svg, 'image/svg+xml') as unknown as Document;
}
const el = (doc: Document, id: string) => doc.querySelector(`[data-etoki-id="${id}"]`)!;
const problemsOf = (script: string): string => {
  try {
    loadProject(script);
  } catch (error) {
    if (error instanceof ProjectError) return error.message;
    throw error;
  }
  return '';
};

describe('theme settings', () => {
  it('draws elements in the theme colours from project settings', () => {
    const base = el(frame(projectWith('')), 'note');
    expect(base.querySelector('rect')!.getAttribute('fill')).toBe('#eef2f8');
    const themed = el(frame(projectWith('theme:\n  surface: "#ffe0e0"\n  ink: "#112233"\n')), 'note');
    expect(themed.querySelector('rect')!.getAttribute('fill')).toBe('#ffe0e0');
    expect(themed.querySelector('rect')!.getAttribute('stroke')).toBe('#112233');
  });

  it('uses the theme caption colour', () => {
    const doc = frame(projectWith('theme:\n  caption: "#aa0000"\n'));
    expect(doc.querySelector('[data-etoki-role="caption-band"] text')!.getAttribute('fill')).toBe('#aa0000');
  });
});

describe('theme font', () => {
  /** A font file standing in for a team's own: Inter's 600 weight under another name. */
  const brandFont = readFileSync(join(dirname(createRequire(import.meta.url).resolve('@fontsource/inter/package.json')), 'files/inter-latin-600-normal.woff2'));
  const withFontFile = (font: string) => {
    const script = projectWith(`theme:\n  font: ${font}\n`);
    mkdirSync(join(script, '../../fonts'), { recursive: true });
    writeFileSync(join(script, '../../fonts/brand.woff2'), brandFont);
    return script;
  };

  it('embeds Inter by default', () => {
    const project = loadProject(projectWith(''));
    expect(frame(projectWith('')).documentElement.getAttribute('font-family')).toMatch(/^Inter/);
    expect(projectFontFaceCss(project)).toMatch(/font-family:Inter;.*url\(data:font\/woff2;base64,/);
  });

  it('embeds a font file named relative to the project, once, and draws every frame in it', () => {
    const script = withFontFile('fonts/brand.woff2');
    const css = projectFontFaceCss(loadProject(script));
    expect(css.match(/@font-face/g)).toHaveLength(1);
    expect(css).toContain(`url(data:font/woff2;base64,${brandFont.toString('base64')})`);
    const family = /font-family:"([^"]+)"/.exec(css)![1]!;
    expect(frame(script).documentElement.getAttribute('font-family')).toMatch(new RegExp(`^"?${family}`));
    expect(css).not.toContain('font-family:Inter');
  });

  it('rejects a system font name, since output would depend on the machine and not be self-contained', () => {
    const message = problemsOf(projectWith('theme:\n  font: Georgia\n'));
    expect(message).toMatch(/etoki\.yaml: theme\.font: "Georgia" is not Inter or a font file/);
    expect(message).toContain('.woff2');
  });

  it('reports a font file that does not exist, with where it looked', () => {
    expect(problemsOf(withFontFile('fonts/missing.ttf'))).toMatch(/theme\.font: font file "fonts\/missing\.ttf" not found/);
  });
});

describe('captions off', () => {
  it('has no caption text but lays Components out identically', () => {
    const script = projectWith('');
    const on = frame(script, { captions: true });
    const off = frame(script, { captions: false });
    expect(on.querySelector('[data-etoki-role="caption-band"]')!.textContent).not.toBe('');
    expect(off.querySelector('[data-etoki-role="caption-band"]')!.textContent).toBe('');
    expect(off.querySelector('[data-etoki-role="caption-band"]')!.getAttribute('data-etoki-box')).toBe(
      on.querySelector('[data-etoki-role="caption-band"]')!.getAttribute('data-etoki-box'),
    );
    expect(el(off, 'note').outerHTML).toBe(el(on, 'note').outerHTML);
  });
});

describe('settings problems', () => {
  it('reports unknown settings with their location', () => {
    const message = problemsOf(projectWith('theme:\n  colour: red\noutput:\n  fsp: 60\nfps: 10\n'));
    expect(message).toMatch(/etoki\.yaml: theme: .*colour/);
    expect(message).toMatch(/etoki\.yaml: output: .*fsp/);
    expect(message).toMatch(/etoki\.yaml: \(top level\): .*fps/);
  });

  it('reports invalid values with their location, all together', () => {
    const message = problemsOf(projectWith('theme:\n  accent: banana\n  font: ""\noutput:\n  width: 4\n  fps: 30.5\n'));
    expect(message).toMatch(/etoki\.yaml: theme\.accent: /);
    expect(message).toMatch(/etoki\.yaml: theme\.font: /);
    expect(message).toMatch(/etoki\.yaml: output\.width: /);
    expect(message).toMatch(/etoki\.yaml: output\.fps: /);
  });
});

describe('voice settings', () => {
  it('reports an unknown voice name, listing the valid ones', () => {
    const message = problemsOf(projectWith('voice:\n  name: af_nobody\n'));
    expect(message).toMatch(/etoki\.yaml: voice\.name: unknown voice "af_nobody"; choose one of: .*af_heart.*am_adam/);
  });

  it('reports a speed outside 0.5–2', () => {
    expect(problemsOf(projectWith('voice:\n  speed: 3\n'))).toMatch(/etoki\.yaml: voice\.speed: .*between 0\.5 and 2/);
    expect(problemsOf(projectWith('voice:\n  speed: 0.2\n'))).toMatch(/etoki\.yaml: voice\.speed: .*between 0\.5 and 2/);
  });

  it('reports an unknown key in the voice section', () => {
    expect(problemsOf(projectWith('voice:\n  pitch: 2\n'))).toMatch(/etoki\.yaml: voice: .*"pitch"/);
  });

  it('reports an empty pronunciation, naming the word', () => {
    expect(problemsOf(projectWith('voice:\n  pronounce:\n    kubectl: ""\n'))).toMatch(/etoki\.yaml: voice\.pronounce\.kubectl: .*empty/);
    expect(problemsOf(projectWith('voice:\n  pronounce:\n    kubectl: "  "\n'))).toMatch(/voice\.pronounce\.kubectl: .*empty/);
  });

  it('reports blank phonemes between slashes as an empty pronunciation', () => {
    expect(problemsOf(projectWith('voice:\n  pronounce:\n    kubectl: "/ /"\n'))).toMatch(/voice\.pronounce\.kubectl: .*empty/);
    expect(problemsOf(projectWith('voice:\n  pronounce:\n    kubectl: " //"\n'))).toMatch(/voice\.pronounce\.kubectl: .*empty/);
  });

  it('reports a pronounced word containing a space, naming it, since keys are single words', () => {
    expect(problemsOf(projectWith('voice:\n  pronounce:\n    "kube ctl": cube control\n'))).toMatch(/voice\.pronounce: .*"kube ctl".*single word/);
  });

  it('accepts pronunciations as plain words or as phonemes', () => {
    expect(problemsOf(projectWith('voice:\n  pronounce:\n    kubectl: cube control\n    MP4: /ɛm pˈi fˈɔɹ/\n'))).toBe('');
  });

  it('accepts a known voice at a speed in range', () => {
    expect(problemsOf(projectWith('voice:\n  name: am_adam\n  speed: 1.25\n'))).toBe('');
  });
});
