/**
 * What an instance draws over its picture with the role `over-picture`, such as labels that
 * point at Parts of it. It fits one picture only, so it is shown only where it fits what the
 * canvas shows: it is hidden while the canvas shows a still of where the Beat ends, in the
 * middle of that Beat. Once the picture is turned by hand it fades out, and once it has rested,
 * fades in drawn anew for what the canvas shows (`ByHand.shown`). On the way back it fades out,
 * and fades in as the frame has it once the picture is back, or anew where a Pause stops it on the way.
 */

/** Draws what an instance's Component draws over its picture for what the picture shows: what goes inside each `over-picture` group. */
export type DrawOver = (instance: string, shown: unknown) => string[];

/** Seconds a turned picture must stand still before what lies over it is drawn for it. */
const REST = 0.3;
/** Seconds that it takes to fade in or out. */
const FADE = 0.2;

/** What lies over one instance's picture. */
export class OverPicture {
  private readonly instance: string;
  private readonly draw: DrawOver;
  /** How much of it is seen, 0..1, as it fades. */
  private opacity = 1;
  /** When `opacity` was last moved on, and when the picture last moved by hand or on its way back: in milliseconds of `performance.now()`. */
  private fadedAt = 0;
  private movedAt = -Infinity;
  /** What was drawn for the turned picture, inside each group, kept while it fades out; and for which `ByHand.shown`. */
  private redrawn: { data: unknown; markup: string[] } | undefined;
  /** What the frame drew inside each group that now holds what was drawn anew. */
  private readonly framedMarkup = new WeakMap<Element, string>();
  /** For which `ByHand.shown` a group holds what it does. */
  private readonly drawnFor = new WeakMap<Element, unknown>();

  constructor(instance: string, draw: DrawOver) {
    this.instance = instance;
    this.draw = draw;
  }

  /** The picture was just turned or zoomed by hand, or went a bit of its way back. */
  moved(): void {
    this.movedAt = performance.now();
  }

  /**
   * Bring the groups beside `canvas` up to date. `hand` says whether the picture is turned by
   * hand (also where a Pause stopped it on its way back) or going back, `inMiddle` that the Beat
   * has neither yet to start nor ended, and `shownByHand` gets `ByHand.shown`.
   */
  fit(canvas: HTMLCanvasElement, hand: 'turned' | 'back' | undefined, inMiddle: boolean, shownByHand: () => unknown): void {
    const groups = canvas.parentElement?.querySelectorAll<SVGElement>(`[data-etoki-id="${CSS.escape(this.instance)}"] [data-etoki-role="over-picture"]`) ?? [];
    const ready = canvas.dataset.etokiReady;
    const now = performance.now();
    const passed = (now - this.fadedAt) / 1000;
    this.fadedAt = now;
    if (ready === 'error' || (ready === 'still' && inMiddle)) {
      this.opacity = 0;
      for (const group of groups) setOpacity(group, 0);
      return;
    }
    // A still is never turned.
    const turned = ready === 'still' ? undefined : hand;
    const data = turned === 'turned' && (now - this.movedAt) / 1000 >= REST ? shownByHand() : undefined;
    if (turned === undefined) this.redrawn = undefined;
    else if (data !== undefined && this.redrawn?.data !== data) {
      // What was there before is gone at once, not moved to its new place.
      if (this.redrawn === undefined) this.opacity = 0;
      this.redrawn = { data, markup: this.draw(this.instance, data) };
    }
    const fits = turned === undefined || data !== undefined;
    this.opacity = faded(this.opacity + (fits ? passed : -passed) / FADE);
    [...groups].forEach((group, i) => {
      if (turned === undefined) this.restore(group);
      else if (this.redrawn !== undefined && this.drawnFor.get(group) !== this.redrawn.data) {
        if (!this.framedMarkup.has(group)) this.framedMarkup.set(group, group.innerHTML);
        group.innerHTML = this.redrawn.markup[i] ?? '';
        this.drawnFor.set(group, this.redrawn.data);
      }
      setOpacity(group, this.opacity);
    });
  }

  /** Give a group back what the frame drew in it. */
  private restore(group: Element): void {
    const framed = this.framedMarkup.get(group);
    if (framed === undefined) return;
    group.innerHTML = framed;
    this.framedMarkup.delete(group);
    this.drawnFor.delete(group);
  }
}

/**
 * An opacity kept within 0..1, and taken to its end once it is as good as there: frames add up
 * to a hair short of it, which the browser already shows as the end, and would be one more write.
 */
function faded(opacity: number): number {
  if (opacity > 0.999) return 1;
  return opacity < 0.001 ? 0 : opacity;
}

/** Show a group as much as `opacity` says, touching it only where that changes, and leaving it as the frame has it when all of it is seen. */
function setOpacity(group: SVGElement, opacity: number): void {
  const visibility = opacity === 0 ? 'hidden' : '';
  const style = opacity === 0 || opacity === 1 ? '' : String(opacity);
  if (group.style.visibility !== visibility) group.style.visibility = visibility;
  if (group.style.opacity !== style) group.style.opacity = style;
  if (group.getAttribute('style') === '') group.removeAttribute('style');
}
