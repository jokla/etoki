/** Changing only what differs between two frames: afterwards the page has the new frame, exactly, and has kept what was the same. */
import { join } from 'node:path';
import { DOMParser, parseHTML } from 'linkedom';
import { beforeAll, describe, expect, it } from 'vitest';
import { frameRenderer } from '../src/frame/frame.ts';
import { patch } from '../src/presentation/patch.ts';
import { loadProject } from '../src/project/load.ts';

beforeAll(() => void Object.assign(globalThis, { Element: parseHTML('<p></p>').Element }));
const parse = (svg: string) => new DOMParser().parseFromString(svg, 'image/svg+xml').documentElement as unknown as Element;
/** An element written with its attributes by name: their order means nothing. */
const written = (node: Node): string => {
  if (!(node instanceof Element)) return node.nodeValue ?? '';
  return `<${node.nodeName}${[...node.attributes].map(({ name, value }) => ` ${name}="${value}"`).sort().join('')}>${[...node.childNodes].map(written).join('')}</>`;
};
const same = (a: Element, b: string) => expect(written(a)).toBe(written(parse(b)));

describe('patching a frame', () => {
  it('changes attributes and text, and takes away, adds and swaps elements, keeping the others', () => {
    const now = parse('<svg a="1" b="2"><g><rect x="1"/><text>one</text></g><circle/><path/></svg>');
    const rect = now.querySelector('rect');
    const next = '<svg a="1" c="3"><g><rect x="2"/><text>two</text><line/></g><path d="M0 0"/></svg>';
    expect(patch(now, parse(next))).toBe(now);
    same(now, next);
    expect(now.querySelector('rect')).toBe(rect);
  });

  it('does not make one instance into another, and gives what lies over a picture anew', () => {
    const now = parse('<svg><g data-etoki-id="a"/><g data-etoki-role="over-picture"/></svg>');
    const [a, over] = [...now.children];
    patch(now, parse('<svg><g data-etoki-id="b"/><g data-etoki-role="over-picture"/></svg>'));
    expect(now.children[0]).not.toBe(a);
    expect(now.children[1]).not.toBe(over);
  });

  it('gives every frame of a Script as it is, forwards and back', () => {
    const { scene } = loadProject(join(import.meta.dirname, 'fixtures/two-beats/scripts/two-beats.yaml'));
    const frame = frameRenderer(scene);
    const now = parse(frame(0));
    const times = Array.from({ length: 40 }, (_, i) => (i * scene.timeline.duration) / 40);
    for (const time of [...times, ...times.reverse()]) same(patch(now, parse(frame(time))), frame(time));
  });
});
