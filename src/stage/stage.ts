import type { Component, ComponentRegistry, ElementDecl } from '../components/component.ts';
import { settledTime, type Scene } from '../frame/scene.ts';
import type { Box } from '../display/list.ts';
import { HOME, type Area } from '../script/schema.ts';
import { closest } from '../project/closest.ts';
import { SOUND_EFFECTS, SOUND_TARGET } from '../sound/names.ts';
import { MATERIALS } from '../styles/materials/index.ts';
import { fitInto, foldBox, foldCamera, foldState, isDuration, transitionLength, type ElementState, type ResolvedCue } from './state.ts';

/** A stage instance bound to its Component, validated params and Model. */
export interface ResolvedInstance {
  id: string;
  component: Component<any>;
  params: unknown;
  model: unknown;
  visible: boolean;
  /** The region of the stage it lays out in, as fractions of the stage. */
  area: Area;
  /** Other places it can be moved to, by name. */
  places: Record<string, Area>;
  /** Addressable elements inside the instance (bare ids). */
  elements: ElementDecl[];
  /** The element of another instance its picture is drawn on, instead of in its area, turned clockwise by `turn` degrees. */
  on?: Surface;
}

/** Where an instance's picture is drawn on another instance (`on` in the stage). */
export interface Surface {
  instance: string;
  element: string;
  turn: 0 | 90 | 180 | 270;
}

/**
 * The resolved stage: instances, the index of addressable ids, and every Cue resolved
 * to its target. Element keys are canonical: an instance id ("note") or a qualified
 * element id ("diagram.detector").
 */
export interface Stage {
  instances: ResolvedInstance[];
  /** State of an element (by canonical key) at a time. */
  stateAt(key: string, time: number): ElementState;
  /**
   * The Cues aimed at an element (by canonical key) that have fired by `time`, in order,
   * including those the stage derives from `dim` and `{all hide}` (focus Cues go to the camera instead).
   */
  cuesAt(key: string, time: number): ResolvedCue[];
  /**
   * The part of the stage the camera shows at a time, from the `focus` Cues before it.
   * `home` is the whole stage area; `boxOf` gives a target's box (by canonical key).
   */
  cameraAt(time: number, home: Box, boxOf: (key: string) => Box | undefined): Box;
  /** Canonical key of the element currently focused by the camera at `time`, or undefined for the whole stage. */
  focusAt(time: number): string | undefined;
  /**
   * Where an instance is at a time, from the `move` Cues before it: always of the shape of its
   * own area, which it is in until the first. `boxOf` gives the box of an area.
   */
  boxAt(inst: ResolvedInstance, time: number, boxOf: (area: Area) => Box): Box;
  /**
   * Seconds since an element (by canonical key) last came to be seen; Infinity if it was there
   * from the start. In a Style things take their time to arrive: where the settled frame comes
   * too soon for that, this runs faster, so there they are always finished.
   */
  sinceAppeared(key: string, time: number): number;
  /**
   * When a Beat's last animation ends, in seconds on the Script's clock: the latest end of
   * its Cues' animations, or the Beat's start if it has no Cues. May fall after the Beat's end.
   */
  animationEnd(beatId: string): number;
  /** When a Cue at a target (by canonical key) written for `time` fires: later, if its instance waits for a clearing. */
  firesAt(key: string, time: number): number;
}

/** The Cue target that means the whole stage: `{all focus}` sends the camera home, `{all hide}` clears the stage for what comes next. */
export const WHOLE_STAGE = 'all';

/** The result of resolving a stage: either a Stage or every problem found. */
export type StageResult = { ok: true; stage: Stage } | { ok: false; problems: string[] };

/**
 * Bind the stage declaration to Components, index its ids and resolve every Cue
 * (target exists, is unambiguous, supports the action). Collects all problems. Instances whose
 * Model could not be loaded (`unloaded`, by id) are left out, with the Cues that may be theirs:
 * the Model's own problem is the one to fix.
 */
export function resolveStage(scene: Scene, registry: ComponentRegistry, unloaded: ReadonlySet<string> = new Set()): StageResult {
  const problems: string[] = [];
  const instances: ResolvedInstance[] = [];

  scene.stage.forEach((decl, i) => {
    const where = `stage[${i}] ("${decl.id}")`;
    const component = registry.get(decl.component);
    if (component === undefined) {
      problems.push(`${where}: ${unknownComponent(decl.component, registry)}`);
      return;
    }
    const parsed = component.params.safeParse(decl.params);
    if (!parsed.success) {
      for (const issue of parsed.error.issues) {
        problems.push(`${where}: params${issue.path.map((p) => `.${String(p)}`).join('')}: ${issue.message}`);
      }
      return;
    }
    if (unloaded.has(decl.id)) return;
    const model = decl.model !== undefined ? scene.models[decl.model] : undefined;
    let elements: ElementDecl[];
    try {
      elements = component.elements?.({ params: parsed.data, model }) ?? [];
    } catch (error) {
      // A Component reports input it cannot draw (e.g. a Model of the wrong shape) by throwing.
      problems.push(`${where}: ${error instanceof Error ? error.message : String(error)}`);
      return;
    }
    instances.push({ id: decl.id, component, params: parsed.data, model, visible: decl.visible, area: decl.area ?? { x: 0, y: 0, width: 1, height: 1 }, places: decl.places ?? {}, elements });
  });
  problems.push(...placeOnSurfaces(scene, instances, unloaded));

  const beats = scene.timeline.chapters.flatMap((c) => c.beats);
  const arrival = scene.style === undefined ? 0 : MATERIALS[scene.style.look.base].arrival;

  // Every addressable key, and which keys a bare element id could mean.
  const actionsByKey = new Map<string, readonly string[]>();
  const bare = new Map<string, string[]>();
  const initiallyVisible = new Map<string, boolean>();
  for (const inst of instances) {
    actionsByKey.set(inst.id, inst.component.actions);
    initiallyVisible.set(inst.id, inst.visible);
    for (const el of inst.elements) {
      const key = `${inst.id}.${el.id}`;
      actionsByKey.set(key, el.actions);
      initiallyVisible.set(key, inst.visible);
      bare.set(el.id, [...(bare.get(el.id) ?? []), key]);
    }
  }

  const cuesByKey = new Map<string, ResolvedCue[]>();
  const cameraCues: ResolvedCue[] = [];
  // Each `{all hide}`: it becomes a `hide` of every instance it takes away, once it is known what stays.
  const clearings: Clearing[] = [];
  const moves = new Map<string, ResolvedCue[]>();
  // Cues as written, each aimed at its own target, before expand() derives the rest.
  const direct: ResolvedCue[] = [];
  const endAt = (beatId: string, end: number) => endByBeat.set(beatId, Math.max(endByBeat.get(beatId)!, end));
  const endByBeat = new Map<string, number>();
  let written = 0;
  const moveBeats: { beatId: string; cue: ResolvedCue }[] = [];
  const animations: { beatId: string; inst: ResolvedInstance; element: string | undefined; cue: ResolvedCue }[] = [];
  for (const chapter of scene.timeline.chapters) {
    for (const beat of chapter.beats) {
      endByBeat.set(beat.id, beat.start);
      for (const cue of beat.cues) {
        const { action, args, time } = cue;
        const order = written++;
        const where = `beat "${beat.id}": Cue {${cue.target} ${cue.action}}`;
        if (cue.target === WHOLE_STAGE && !actionsByKey.has(WHOLE_STAGE) && !bare.has(WHOLE_STAGE)) {
          if (action !== 'focus' && action !== 'hide') {
            problems.push(`${where}: "${WHOLE_STAGE}" (the whole stage) only supports "focus" and "hide"`);
            continue;
          }
          if (action === 'hide' && (args.length > 1 || !args.every(isDuration))) {
            problems.push(`${where}: write {all hide}, with how long it takes if wanted, e.g. {all hide 1s}; to keep an instance, write its appear on the same word, e.g. {logo appear}`);
            continue;
          }
          if (action === 'focus') cameraCues.push({ key: WHOLE_STAGE, action, args, time, order });
          else clearings.push({ args: args.length > 0 ? args : [CLEARING], time, order });
          endAt(beat.id, time + transitionLength(action === 'focus' ? args : clearings.at(-1)!.args));
          continue;
        }
        let key: string | undefined;
        if (actionsByKey.has(cue.target) && (cue.target.includes('.') || !bare.has(cue.target))) {
          key = cue.target;
        } else if (!cue.target.includes('.') && bare.has(cue.target)) {
          const candidates = [...(bare.get(cue.target) ?? []), ...(actionsByKey.has(cue.target) ? [cue.target] : [])];
          if (candidates.length > 1) {
            problems.push(`${where}: "${cue.target}" is ambiguous; write one of ${candidates.join(', ')}`);
            continue;
          }
          key = candidates[0];
        }
        if (key === undefined) {
          const [owner, element] = cue.target.split('.');
          if (unloaded.has(owner!) || (element === undefined && unloaded.size > 0)) continue;
          if (cue.target === SOUND_TARGET) {
            const near = closest(action, SOUND_EFFECTS);
            problems.push(`${where}: no Sound effect "${action}"${near !== undefined ? `; did you mean "${near}"?` : ''} (Sound effects: ${SOUND_EFFECTS.join(', ')})`);
            continue;
          }
          problems.push(`${where}: no element "${cue.target}" on the stage (ids: ${[...actionsByKey.keys()].join(', ') || 'none'})`);
          continue;
        }
        if (action === 'move') {
          const wrong = moveProblem(instances.find((x) => x.id === key), args, key);
          if (wrong !== undefined) {
            problems.push(`${where}: ${wrong}`);
            continue;
          }
          const move: ResolvedCue = { key, action, args, time, order };
          moves.set(key, [...(moves.get(key) ?? []), move]);
          moveBeats.push({ beatId: beat.id, cue: move });
          continue;
        }
        const actions = actionsByKey.get(key)!;
        if (!actions.includes(cue.action)) {
          problems.push(`${where}: "${key}" does not support "${cue.action}" (it supports: ${actions.join(', ')})`);
          continue;
        }
        const inst = instances.find((x) => key === x.id || key.startsWith(`${x.id}.`))!;
        const element = key === inst.id ? undefined : key.slice(inst.id.length + 1);
        const wrong = inst.component.checkCue?.({ element, action: cue.action, args: cue.args, params: inst.params, model: inst.model });
        if (wrong !== undefined) {
          problems.push(`${where}: ${wrong}`);
          continue;
        }
        const resolved: ResolvedCue = { key, action, args, time, order };
        animations.push({ beatId: beat.id, inst, element, cue: resolved });
        (action === 'focus' ? cameraCues : direct).push(resolved);
      }
    }
  }

  if (problems.length > 0) return { ok: false, problems };
  const cleared = clear(clearings, instances, direct);
  for (const cue of [...direct, ...moveBeats.map((m) => m.cue)]) cue.time = cleared.held(cue.key, cue.time);
  for (const { beatId, cue } of moveBeats) endAt(beatId, cue.time + transitionLength(cue.args));
  // A Cue's animation runs its Component's length for it, or a plain transition; in a Style, what appears takes its time to arrive.
  animations.sort((a, b) => a.cue.time - b.cue.time);
  animations.forEach(({ beatId, inst, element, cue }, i) => {
    const earlier = animations.slice(0, i).filter((a) => a.cue.key === cue.key).map((a) => a.cue);
    const length = inst.component.cueLength?.({ element, action: cue.action, args: cue.args, params: inst.params, model: inst.model, media: scene.media ?? {}, time: cue.time, earlier });
    endAt(beatId, cue.time + Math.max(length ?? transitionLength(cue.args), cue.action === 'appear' && !cue.whole ? arrival : 0));
  });
  direct.forEach((cue, i) => {
    const earlier = direct.filter((c, j) => c.time < cue.time || (c.time === cue.time && j < i));
    for (const resolved of expand(cue, instances, earlier)) {
      cuesByKey.set(resolved.key, [...(cuesByKey.get(resolved.key) ?? []), resolved]);
    }
  });
  for (const cues of cuesByKey.values()) cues.sort((a, b) => a.time - b.time);
  for (const hide of cleared.hides) cuesByKey.set(hide.key, [...(cuesByKey.get(hide.key) ?? []), hide].sort((a, b) => a.time - b.time));
  bring(direct, instances, cuesByKey);
  bringWhole(instances, cuesByKey);
  cameraCues.sort((a, b) => a.time - b.time);
  for (const cues of moves.values()) cues.sort((a, b) => a.time - b.time);

  return {
    ok: true,
    stage: {
      instances,
      stateAt: (key, time) => foldState(initiallyVisible.get(key) ?? false, cuesByKey.get(key) ?? [], time),
      cuesAt: (key, time) => (cuesByKey.get(key) ?? []).filter((c) => c.time <= time),
      cameraAt: (time, home, boxOf) => foldCamera(home, cameraCues, time, (key) => (key === WHOLE_STAGE ? home : boxOf(key))),
      focusAt(time) {
        const latest = cameraCues.filter((c) => c.time <= time).at(-1);
        return latest === undefined || latest.key === WHOLE_STAGE ? undefined : latest.key;
      },
      boxAt(inst, time, boxOf) {
        const home = boxOf(inst.area);
        return foldBox(home, moves.get(inst.id) ?? [], time, ({ args }) => (args[0] === HOME ? home : fitInto(home, boxOf(inst.places[args[0]!]!))));
      },
      sinceAppeared(key, time) {
        const came = (cuesByKey.get(key) ?? []).filter((c) => c.action === 'appear' && c.time <= time).findLast((c) => foldState(initiallyVisible.get(key) ?? false, cuesByKey.get(key)!.filter((o) => o.time < c.time), c.time).visibility === 'hidden');
        if (came === undefined || came.whole) return Infinity;
        const beat = beats.find((b) => came.time < b.end - 1e-6);
        const left = beat === undefined ? Infinity : settledTime(beat, scene.output.fps) - came.time;
        return (time - came.time) * Math.max(1, arrival / Math.max(left, 1e-3));
      },
      animationEnd: (beatId) => endByBeat.get(beatId) ?? 0,
      firesAt: cleared.held,
    },
  };
}

/** Whether two Cues fire at the same moment. */
const together = (a: number, b: number): boolean => Math.abs(a - b) < 1e-6;

/** The last Cue in a list that decides whether something is there at a time, counting those at that very moment. */
const lastComeOrGone = (cues: readonly ResolvedCue[], time: number) => cues.filter((c) => (c.action === 'appear' || c.action === 'hide') && (c.time <= time || together(c.time, time))).at(-1);

/** An `{all hide}`: `args` is how long what goes takes to go. */
type Clearing = Pick<ResolvedCue, 'args' | 'time' | 'order'>;

/** How long a clearing takes if it does not say: just enough not to be a cut, for the frame is empty after it. */
const CLEARING = '0.25s';

/**
 * What the clearings do to the instances on the stage. Each one that is seen or on its way in by then
 * gets a `hide` of its own, except those that appear at the same moment, be it one element of them.
 * What appears and was not seen waits until the old picture is gone, and every Cue at it meanwhile waits
 * with it (`held`): two pictures that have nothing in common are never seen through each other. With `0s`
 * it is a cut, so there what appears is whole at once.
 */
function clear(clearings: Clearing[], instances: readonly ResolvedInstance[], direct: readonly ResolvedCue[]): { hides: ResolvedCue[]; held(key: string, time: number): number } {
  const hides: ResolvedCue[] = [];
  const waits: { id: string; from: number; until: number }[] = [];
  const held = (key: string, time: number) => waits.find((w) => w.id === instanceOf(key) && (together(w.from, time) || (time > w.from && time < w.until)))?.until ?? time;
  // When each instance came or went, as written: an element's `appear` brings its instance.
  const comings = new Map(instances.map(({ id }) => [id, direct.filter((c) => (c.action === 'appear' && instanceOf(c.key) === id) || (c.action === 'hide' && c.key === id))]));
  for (const { args, time, order } of clearings.sort((a, b) => a.time - b.time)) {
    const length = transitionLength(args);
    const coming = instances.filter(({ id }) => comings.get(id)!.some((c) => c.action === 'appear' && together(c.time, time)));
    const seenBefore = (inst: ResolvedInstance) => {
      const last = comings.get(inst.id)!.filter((c) => c.time < time && !together(c.time, time)).sort((a, b) => a.time - b.time).at(-1);
      return last === undefined ? inst.visible : last.action === 'appear';
    };
    const leaving = instances.filter((inst) => !coming.includes(inst) && seenBefore(inst));
    const entering = coming.filter((inst) => !seenBefore(inst));
    for (const { id } of leaving) {
      // One that a Cue of its own hides on this very word goes in its own time.
      if (comings.get(id)!.some((c) => together(c.time, time))) continue;
      const hide: ResolvedCue = { key: id, action: 'hide', args, time: held(id, time), order };
      hides.push(hide);
      comings.get(id)!.push({ ...hide, time });
    }
    if (length > 0 && leaving.length > 0) waits.push(...entering.map(({ id }) => ({ id, from: time, until: time + length })));
    if (length > 0) continue;
    for (const { id } of coming) {
      for (const cue of comings.get(id)!.filter((c) => c.action === 'appear' && together(c.time, time))) {
        cue.whole = true;
        if (!cue.args.some(isDuration)) cue.args = [...cue.args, ...args];
      }
    }
  }
  return { hides, held };
}

/** The instance a canonical key belongs to. */
const instanceOf = (key: string): string => key.split('.')[0]!;

/**
 * Let elements appear that a Cue at their whole instance brings (`Component.brings`), such as what is
 * new in a Version. They are there at once and whole: how they come is the Component's to draw. What a
 * Cue of its own hid stays hidden, and so does everything new in an instance that was never seen: it is
 * still built up from the start.
 */
function bring(direct: readonly ResolvedCue[], instances: readonly ResolvedInstance[], cuesByKey: Map<string, ResolvedCue[]>): void {
  for (const inst of instances) {
    if (inst.component.brings === undefined) continue;
    const own = direct.filter(({ key }) => key === inst.id).sort((a, b) => a.time - b.time);
    own.forEach((cue, i) => {
      if (!inst.visible && lastComeOrGone(cuesByKey.get(inst.id) ?? [], cue.time) === undefined) return;
      for (const element of inst.component.brings!({ action: cue.action, args: cue.args, params: inst.params, model: inst.model, earlier: own.slice(0, i) })) {
        const key = `${inst.id}.${element}`;
        const cues = cuesByKey.get(key) ?? [];
        const last = lastComeOrGone(cues, cue.time);
        // An `appear` on the same word says the same.
        const same = last?.action === 'appear' && together(last.time, cue.time);
        if (last === undefined ? inst.visible : !same) continue;
        const brought: ResolvedCue = { key, action: 'appear', args: ['0s'], time: cue.time, order: cue.order, whole: true };
        cuesByKey.set(key, [...cues.filter((c) => c !== last), brought].sort((a, b) => a.time - b.time));
      }
    });
  }
}

/**
 * An element that comes whole with an instance that is not seen at all yet is there at once: the
 * instance's own fade brings it in. Two fades over each other would leave it faint half way.
 */
function bringWhole(instances: readonly ResolvedInstance[], cuesByKey: Map<string, ResolvedCue[]>): void {
  for (const inst of instances) {
    const own = cuesByKey.get(inst.id) ?? [];
    for (const element of inst.elements) {
      const key = `${inst.id}.${element.id}`;
      const unseen = (time: number) => foldState(inst.visible, own.filter((c) => c.time < time && !together(c.time, time)), time).opacity === 0;
      const cues = cuesByKey.get(key);
      if (cues !== undefined) cuesByKey.set(key, cues.map((c) => (c.whole && c.action === 'appear' && unseen(c.time) ? { ...c, args: ['0s'] } : c)));
    }
  }
}

/** What is wrong with a `move` Cue at `key`, if anything; `inst` is the instance it names, unless it names an element. */
function moveProblem(inst: ResolvedInstance | undefined, args: readonly string[], key: string): string | undefined {
  if (inst === undefined) return `only a whole instance can move; write {${key.split('.')[0]} move ...}`;
  const names = Object.keys(inst.places);
  if (names.length === 0) return `"${inst.id}" has nowhere to move to; name a place in the stage, e.g. places: { corner: { x: 0.8, y: 0, width: 0.2, height: 0.2 } }`;
  const [place, ...rest] = args;
  const known = [HOME, ...names];
  if (place === undefined || !known.includes(place)) {
    const near = place === undefined ? undefined : closest(place, known);
    return `${place === undefined ? 'say where to' : `"${inst.id}" has no place "${place}"`}${near !== undefined ? `; did you mean "${near}"?` : ` (its places: ${known.join(', ')})`}`;
  }
  const extra = rest.filter((arg) => !isDuration(arg));
  return rest.length > 1 || extra.length > 0 ? `write the place and, if wanted, how long it takes, e.g. {${inst.id} move ${place} 1s}` : undefined;
}

/** Bind each instance drawn `on` another one to its surface, if that offers one; what is wrong otherwise. */
function placeOnSurfaces(scene: Scene, instances: ResolvedInstance[], unloaded: ReadonlySet<string>): string[] {
  const problems: string[] = [];
  scene.stage.forEach((decl, i) => {
    const inst = instances.find((x) => x.id === decl.id);
    if (decl.on === undefined || inst === undefined) return;
    const where = `stage[${i}] ("${decl.id}"): on: "${decl.on}"`;
    const [target, element] = decl.on.split('.') as [string, string];
    if (unloaded.has(target)) return;
    if (inst.component.picture === undefined) return void problems.push(`${where}: only a picture, such as Footage, can be drawn on another instance; "${inst.component.type}" draws shapes, so give it an "area" instead`);
    const host = instances.find((x) => x.id === target);
    if (host === undefined || host === inst) {
      const others = instances.filter((x) => x !== inst && x.component.surface !== undefined).map((x) => x.id);
      const near = closest(target, others);
      return void problems.push(`${where}: there is no instance "${target}" to draw on${near !== undefined ? `; did you mean "${near}"?` : others.length > 0 ? ` (instances that offer surfaces: ${others.join(', ')})` : '; no instance on the stage offers a surface'}`);
    }
    if (host.component.surface === undefined) return void problems.push(`${where}: "${target}" (${host.component.type}) offers no surface to draw on; give "${decl.id}" an "area" instead`);
    if (host.on !== undefined || scene.stage.some((d) => d.id === target && d.on !== undefined)) return void problems.push(`${where}: "${target}" is itself drawn on another instance`);
    const wrong = host.component.surface({ element, params: host.params, model: host.model });
    if (wrong !== undefined) return void problems.push(`${where}: ${wrong}`);
    inst.on = { instance: target, element, turn: decl.turn ?? 0 };
  });
  return problems;
}

/** Why a Component type is not in the registry, naming what is. */
function unknownComponent(type: string, registry: ComponentRegistry): string {
  const types = [...registry.keys()];
  const slash = type.indexOf('/');
  if (slash < 0) return `unknown Component type "${type}" (core Components: ${types.filter((t) => !t.includes('/')).join(', ')}; a Plugin's are written "plugin-name/type")`;
  const plugin = type.slice(0, slash);
  const own = types.filter((t) => t.startsWith(`${plugin}/`));
  if (own.length > 0) return `Plugin "${plugin}" has no Component "${type.slice(slash + 1)}" (it provides: ${own.join(', ')})`;
  const plugins = [...new Set(types.filter((t) => t.includes('/')).map((t) => t.slice(0, t.indexOf('/'))))];
  return `unknown Component type "${type}": no Plugin named "${plugin}" is loaded (${plugins.length > 0 ? `loaded Plugins: ${plugins.join(', ')}` : 'no Plugins loaded'}); list it under "plugins" in etoki.yaml`;
}

/**
 * Turn a Cue into the per-element changes it causes. `appear` on an element also shows
 * its instance. `appear` on a whole instance shows it and every element not hidden by its
 * own Cue (`earlier` holds the Cues that fire before this one); `hide` on a whole instance
 * leaves its elements' states alone, so it comes back as it was. `dim` on an element dims
 * every other element of its instance and keeps the target clear (`undim`); `dim` on a
 * whole instance brings all its elements back to normal (`restore`), or, when it is a picture
 * without elements, fades the picture until it appears again.
 */
function expand(cue: ResolvedCue, instances: readonly ResolvedInstance[], earlier: readonly ResolvedCue[]): ResolvedCue[] {
  const [instanceId, elementId] = cue.key.split('.') as [string, string | undefined];
  // An element can only be seen if its instance is: appearing brings the instance in too.
  if (cue.action === 'appear' && elementId !== undefined) return [cue, { ...cue, key: instanceId }];
  const inst = instances.find((i) => i.id === instanceId)!;
  // A picture has no elements to dim, so `dim` fades the picture itself and `appear` clears it again.
  if (inst.component.picture !== undefined && inst.elements.length === 0) {
    if (cue.action === 'dim') return [cue];
    if (cue.action === 'appear') return [cue, { ...cue, action: 'undim' }];
  }
  // Appearing as a whole shows the instance and its elements, except those an own Cue hid
  // last (an element that only started hidden appears with it).
  if (cue.action === 'appear') {
    const hiddenByOwnCue = (key: string) => earlier.filter((c) => c.key === key && (c.action === 'appear' || c.action === 'hide')).at(-1)?.action === 'hide';
    return [cue, ...inst.elements.map((el) => `${instanceId}.${el.id}`).filter((key) => !hiddenByOwnCue(key)).map((key) => ({ ...cue, key }))];
  }
  if (cue.action !== 'dim') return [cue];
  return inst.elements.map((el) => ({
    ...cue,
    key: `${instanceId}.${el.id}`,
    action: elementId === undefined ? 'restore' : el.id === elementId ? 'undim' : 'dim',
  }));
}
