/**
 * Components that lay themselves out in whatever area they get: one attempt draws everything at a
 * scale, and what does not fit is tried again smaller.
 */
import type { Box, DisplayNode, Text } from '../display/list.ts';
import { kitOf, type Kit } from '../styles/style.ts';
import { sinceAppeared, type CheckFinding, type DrawContext } from './component.ts';

/** Sizes are given on a stage of 1920 by 918, which other areas scale. */
const STAGE = { width: 1920, height: 918 };
const MARGIN = 80;
const TITLE = 92;
export const LEADING = 1.14;

/** One attempt to lay out at the scale `k`. Whether it fits may depend on what is drawn, never on the time. */
export abstract class Attempt<P> {
  readonly nodes: DisplayNode[] = [];
  fits = true;
  /** The size of the smallest text. */
  smallest = Infinity;
  protected readonly kit: Kit;

  constructor(
    protected readonly context: DrawContext<P>,
    protected readonly k: number,
  ) {
    this.kit = kitOf(context);
  }

  protected text(x: number, y: number, lines: string[], fontSize: number, weight: 400 | 600, more: Partial<Text> = {}): Text[] {
    if (lines.length === 0) return [];
    this.smallest = Math.min(this.smallest, fontSize);
    const room = Math.max(...lines.map((line) => this.kit.width(line, fontSize, weight)));
    return [{ kind: 'text', x, y, lines, fontSize, lineHeight: fontSize * LEADING, fontWeight: weight, fill: this.kit.look.ink, room, ...more }];
  }

  /** Text in lines no wider than `room`. A word wider than that cannot be broken, so it has to be smaller. */
  protected lines(text: string | undefined, room: number, fontSize: number, weight: 400 | 600): string[] {
    const lines = text === undefined ? [] : this.kit.wrap(text, room, fontSize, weight);
    if (lines.some((line) => this.kit.width(line, fontSize, weight) > room)) this.fits = false;
    return lines;
  }

  /** Draws the title, and gives what is left for everything else. */
  protected title(title: string | undefined): Box {
    const { k, context: { area } } = this;
    const [margin, bottom] = [MARGIN * k, area.y + area.height - 44 * k];
    let top = area.y + 60 * k;
    if (title !== undefined) {
      const room = area.width - 2 * margin;
      const size = TITLE * k * Math.min(1, room / this.kit.width(title, TITLE * k, 600));
      this.nodes.push(...this.text(area.x + margin, top + TITLE * k * 0.74, [title], size, 600, { title: sinceAppeared(this.context) }));
      top += TITLE * k * 0.74 + 56 * k;
    }
    return { x: area.x + margin, y: top, width: area.width - 2 * margin, height: bottom - top };
  }
}

/** The scale at which something fits, by what decides it. */
const scales = new WeakMap<Kit, WeakMap<object, Map<string, number>>>();
/** Below this share of its usual size, text on a video is hard to read, however well it fits. */
const SMALLEST = 0.5;
/** On a frame 1080 high: what can be read at all, and with ease. */
const LEGIBLE = 24;
const READABLE = 28;

/** The largest attempt that fits, or the smallest there is. `data` is what is drawn, the same object in every frame. */
export function fitted<P, A extends Attempt<P>>(context: DrawContext<P>, data: object, attempt: new (context: DrawContext<P>, k: number) => A): A {
  const { area } = context;
  const kit = kitOf(context);
  let byData = scales.get(kit);
  if (byData === undefined) scales.set(kit, (byData = new WeakMap()));
  let byArea = byData.get(data);
  if (byArea === undefined) byData.set(data, (byArea = new Map()));
  const key = [area.x, area.y, area.width, area.height].join(' ');
  const known = byArea.get(key);
  if (known !== undefined) return new attempt(context, known);
  const [w, h] = [area.width / STAGE.width, area.height / STAGE.height];
  const usual = Math.min(Math.sqrt(w * h), 2 * w, 2 * h);
  let scale = usual;
  let made = new attempt(context, scale);
  while (!made.fits && scale > usual * SMALLEST) made = new attempt(context, (scale *= 0.95));
  byArea.set(key, scale);
  return made;
}

/** What `etoki check` says when there is too much in an area to read; `fix` is what to do about it. */
export function fitFindings<P>(context: DrawContext<P>, { fits, smallest }: Attempt<P>, output: { width: number; height: number }, fix: string): CheckFinding[] {
  const size = (smallest * Math.min(1, kitOf(context).look.size) * 1080) / Math.min(output.width, output.height);
  if (!fits || size < LEGIBLE) return [{ problem: `what is in it does not fit its area even with small text; ${fix}` }];
  return size < READABLE ? [{ advice: `its text is only ${Math.round(size)} pixels high on a frame of 1080, which is hard to read on a phone; ${fix}` }] : [];
}
