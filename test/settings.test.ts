import { cpSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DOMParser } from 'linkedom';
import { afterAll, describe, expect, it } from 'vitest';
import { frameRenderer } from '../src/frame/frame.ts';
import { loadProject } from '../src/project/load.ts';
import { ProjectError } from '../src/project/problems.ts';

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

  it('uses the theme font and caption colour', () => {
    const doc = frame(projectWith('theme:\n  font: Georgia\n  caption: "#aa0000"\n'));
    expect(doc.documentElement.getAttribute('font-family')).toMatch(/^Georgia/);
    expect(doc.querySelector('[data-etoki-role="caption-band"] text')!.getAttribute('fill')).toBe('#aa0000');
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
