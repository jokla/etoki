import type { Component, ComponentRegistry, ElementDecl } from '../components/component.ts';
import type { Scene } from '../frame/scene.ts';
import { foldState, type ElementState, type ResolvedCue } from './state.ts';

/** A stage instance bound to its Component, validated params and Model. */
export interface ResolvedInstance {
  id: string;
  component: Component<any>;
  params: unknown;
  model: unknown;
  visible: boolean;
  /** Addressable elements inside the instance (bare ids). */
  elements: ElementDecl[];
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
}

/** The result of resolving a stage: either a Stage or every problem found. */
export type StageResult = { ok: true; stage: Stage } | { ok: false; problems: string[] };

/**
 * Bind the stage declaration to Components, index its ids and resolve every Cue
 * (target exists, is unambiguous, supports the action). Collects all problems.
 */
export function resolveStage(scene: Scene, registry: ComponentRegistry): StageResult {
  const problems: string[] = [];
  const instances: ResolvedInstance[] = [];

  scene.stage.forEach((decl, i) => {
    const where = `stage[${i}] ("${decl.id}")`;
    const component = registry.get(decl.component);
    if (component === undefined) {
      problems.push(`${where}: unknown Component type "${decl.component}" (available: ${[...registry.keys()].join(', ')})`);
      return;
    }
    const parsed = component.params.safeParse(decl.params);
    if (!parsed.success) {
      for (const issue of parsed.error.issues) {
        problems.push(`${where}: params${issue.path.map((p) => `.${String(p)}`).join('')}: ${issue.message}`);
      }
      return;
    }
    const model = decl.model !== undefined ? scene.models[decl.model] : undefined;
    const elements = component.elements?.({ params: parsed.data, model }) ?? [];
    instances.push({ id: decl.id, component, params: parsed.data, model, visible: decl.visible, elements });
  });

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
  for (const chapter of scene.timeline.chapters) {
    for (const beat of chapter.beats) {
      for (const cue of beat.cues) {
        const where = `beat "${beat.id}": Cue {${cue.target} ${cue.action}}`;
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
          problems.push(`${where}: no element "${cue.target}" on the stage (ids: ${[...actionsByKey.keys()].join(', ') || 'none'})`);
          continue;
        }
        const actions = actionsByKey.get(key)!;
        if (!actions.includes(cue.action)) {
          problems.push(`${where}: "${key}" does not support "${cue.action}" (it supports: ${actions.join(', ')})`);
          continue;
        }
        cuesByKey.set(key, [...(cuesByKey.get(key) ?? []), { key, action: cue.action, args: cue.args, time: cue.time }]);
      }
    }
  }

  if (problems.length > 0) return { ok: false, problems };
  for (const cues of cuesByKey.values()) cues.sort((a, b) => a.time - b.time);

  return {
    ok: true,
    stage: {
      instances,
      stateAt: (key, time) => foldState(initiallyVisible.get(key) ?? false, cuesByKey.get(key) ?? [], time),
    },
  };
}
