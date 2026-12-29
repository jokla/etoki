/** Moving an instance to another place on the stage (`{note move corner}`), as SVG and as reported problems. */
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DOMParser } from 'linkedom';
import { afterAll, describe, expect, it } from 'vitest';
import { frameRenderer } from '../src/frame/frame.ts';
import { loadProject } from '../src/project/load.ts';
import { ProjectError } from '../src/project/problems.ts';

const root = mkdtempSync(join(tmpdir(), 'etoki-move-'));
afterAll(() => rmSync(root, { recursive: true, force: true }));
let made = 0;

/** A Script with a note that may move, and a graph; the Beats are given. */
function script(beats: string, { places = 'places: { corner: { x: 0.8, y: 0, width: 0.2, height: 0.2 } }', note = 'visible: true' } = {}): string {
  const dir = join(root, String(made++));
  mkdirSync(join(dir, 'scripts'), { recursive: true });
  writeFileSync(join(dir, 'etoki.yaml'), 'etoki: 1\n');
  const path = join(dir, 'scripts/s.yaml');
  writeFileSync(
    path,
    `etoki: 1
title: Moving
stage:
  - { id: note, component: callout, ${note}, params: { text: Hello }${places === '' ? '' : `, ${places}`} }
  - id: flow
    component: graph
    params: { nodes: [{ id: a, label: A }, { id: b, label: B }], connections: [{ from: a, to: b }] }
chapters:
  - id: c
    beats:
${beats}
`,
  );
  return path;
}

const boxes = (path: string) => {
  const { scene } = loadProject(path);
  const frame = frameRenderer(scene);
  return (time: number, id = 'note') => {
    const doc = new DOMParser().parseFromString(frame(time), 'image/svg+xml') as unknown as Document;
    const [x, y, width, height] = doc.querySelector(`[data-etoki-id="${id}"]`)!.getAttribute('data-etoki-box')!.split(' ').map(Number) as [number, number, number, number];
    return { x, y, width, height };
  };
};
const problemsOf = (path: string): readonly string[] => {
  try {
    loadProject(path);
    return [];
  } catch (error) {
    if (error instanceof ProjectError) return error.problems;
    throw error;
  }
};
const middle = (b: { x: number; y: number; width: number; height: number }) => [b.x + b.width / 2, b.y + b.height / 2];

describe('moving an instance', () => {
  // The stage is 1920 x 918; the corner is its upper right fifth, of the same shape.
  const there = '      - { id: go, duration: 3s, say: "{note move corner 1s +1s} Off." }';

  it('goes whole and evenly, from its own area to the place, in the time the Cue gives', () => {
    const at = boxes(script(there));
    const home = at(0.5);
    const corner = at(2.5);
    expect(corner.width).toBeCloseTo(home.width / 5, 0);
    expect(corner.height).toBeCloseTo(home.height / 5, 0);
    expect(middle(corner)[0]).toBeCloseTo(1920 * 0.9, 0);
    expect(middle(corner)[1]).toBeCloseTo(918 * 0.1, 0);
    // Halfway through, it is halfway there, at the same shape.
    const half = at(1.5);
    expect(half.width).toBeCloseTo((home.width + corner.width) / 2, 0);
    expect(half.width / half.height).toBeCloseTo(home.width / home.height, 1);
    expect(middle(half)[0]).toBeCloseTo((middle(home)[0]! + middle(corner)[0]!) / 2, 0);
  });

  it('comes back home, also from halfway', () => {
    const at = boxes(script('      - { id: go, duration: 4s, say: "{note move corner 1s +1s} {note move home 1s +1.5s} Off." }'));
    const home = at(0.5);
    expect(at(1.4999).width).toBeCloseTo(at(1.5001).width, -1);
    expect(at(3)).toEqual(home);
  });

  it('stays within a place of another shape, in its middle', () => {
    const at = boxes(script('      - { id: go, duration: 2s, say: "{note move strip 0s} Off." }', { places: 'places: { strip: { x: 0, y: 0, width: 1, height: 0.1 } }' }));
    expect(middle(at(1))[0]).toBeCloseTo(960, 0);
    expect(at(1).height).toBeLessThan(92);
  });

  it('draws everything as before when nothing moves', () => {
    const still = '      - { id: go, duration: 2s, say: "Still." }';
    const svg = (path: string) => frameRenderer(loadProject(path).scene)(1);
    expect(svg(script(still))).toBe(svg(script(still, { places: '' })));
  });

  it('takes a Beat at least as long as the way does', () => {
    expect(problemsOf(script('      - { id: go, duration: 1s, say: "{note move corner 5s} Off." }')).join()).not.toMatch(/no element|move/);
  });
});

describe('check and moving', () => {
  const cue = (c: string) => `      - { id: go, duration: 3s, say: "{${c}} Off." }`;

  it('names a place that does not exist, and the nearest', () => {
    expect(problemsOf(script(cue('note move cornr'))).join()).toContain('"note" has no place "cornr"; did you mean "corner"?');
    expect(problemsOf(script(cue('note move'))).join()).toContain('say where to (its places: home, corner)');
  });

  it('says how to name one where there is none, and that only whole instances move', () => {
    expect(problemsOf(script(cue('note move corner'), { places: '' })).join()).toContain('nowhere to move to; name a place in the stage');
    expect(problemsOf(script(cue('flow.a move corner'))).join()).toContain('only a whole instance can move; write {flow move ...}');
    expect(problemsOf(script(cue('note move corner fast'))).join()).toContain('write the place and, if wanted, how long it takes');
  });

  it('keeps the name home for its own area, and a place on the stage', () => {
    expect(problemsOf(script(cue('note move home'), { places: 'places: { home: { x: 0 } }' })).join()).toContain('is always the instance\'s own area');
    expect(problemsOf(script(cue('note move out'), { places: 'places: { out: { x: 0.9, width: 0.2 } }' })).join()).toContain('x + width');
  });

  it('lets it lie over the empty part of another area, but not over what is drawn there', () => {
    const both = '      - { id: go, duration: 3s, say: "{note move corner 0s} {flow appear} Off." }';
    expect(problemsOf(script(both))).toEqual([]);
    const onto = problemsOf(script(both, { places: 'places: { corner: { x: 0.1, y: 0.1, width: 0.8, height: 0.8 } }' }));
    expect(onto).toHaveLength(1);
    expect(onto[0]).toMatch(/"note" was moved onto "flow\.\w+"/);
    // Where it has not moved, areas count as ever.
    expect(problemsOf(script('      - { id: go, duration: 3s, say: "{flow appear} Off." }')).join()).toContain('their areas overlap');
  });

  it('sees something without elements as one thing', () => {
    const path = script('      - { id: go, duration: 3s, say: "{note move corner 0s} {other appear} Off." }', { places: 'places: { corner: { x: 0.1, y: 0.1, width: 0.8, height: 0.8 } }' });
    writeFileSync(path, readFileSync(path, 'utf8').replace('  - id: flow', '  - { id: other, component: callout, params: { text: Other } }\n  - id: flow'));
    expect(problemsOf(path)).toContainEqual(expect.stringContaining('"note" was moved onto "other"'));
  });
});
