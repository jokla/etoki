/**
 * The Plugin API: what a Plugin's code gets when it imports from "etoki". Etoki hands
 * this module to the Plugin at run time (in Node and in the render page), so a Plugin
 * needs no build step and no copy of Etoki or zod of its own.
 */
import type { OpenPainter } from '../picture/painter.ts';
import type { PluginDefinition } from './plugin.ts';
import type { PrepareFunction } from './prepare.ts';

export { z } from 'zod';
export { defineComponent, type CheckedBeat, type CheckFinding, type Component, type DrawContext, type ElementDecl, type Picture, type ReadabilityCheck } from '../components/component.ts';
export { graph, GRAPH_ACTIONS } from '../components/graph.ts';
export { latencyBar, LATENCY_BAR_ACTIONS, type LatencyBarData } from '../components/latency-bar.ts';
export { chart, CHART_ACTIONS } from '../components/chart.ts';
export { CHART_MOST_BARS, type ChartData } from '../components/chart-data.ts';
export { timeline, TIMELINE_ACTIONS, type TimelineData } from '../components/timeline.ts';
export { bounds, mixColour, pointAlong, textWidth, wrapText, type Box, type DisplayNode } from '../display/list.ts';
export { kitOf, linkCourse, type Kit, type Style } from '../styles/style.ts';
export { TONES, toneOf, type Look, type StyleName } from '../styles/look.ts';
export { contrast, hex, lch, lit, readable } from '../styles/colour.ts';
export { sinceAppeared } from '../components/component.ts';
export { infographic, INFOGRAPHIC_ACTIONS } from '../components/infographic.ts';
export { code, CODE_ACTIONS, CodeParamsSchema, type CodeParams } from '../components/code.ts';
export { ACTION_PRESETS, CORE_ACTIONS, DEFAULT_TRANSITION, ease, seenOpacity, transitionLength, type CoreAction, type ElementState, type ResolvedCue } from '../stage/state.ts';
export { SOUND_EFFECTS, type SoundEffectName } from '../sound/names.ts';
export { closest } from '../project/closest.ts';
export type { Theme } from '../project/settings.ts';
export type { ByHand, OpenFile, OpenPainter, OwnCanvas, Painter, PictureCanvas, SurfacePicture } from '../picture/painter.ts';
export type { ModelType, PluginDefinition } from './plugin.ts';
export type { PrepareContext, PrepareFunction, PrepareResult } from './prepare.ts';

/** Identity helper that keeps a Plugin's definition type checked; its entry file default-exports the result. */
export function definePlugin(definition: PluginDefinition): PluginDefinition {
  return definition;
}

/** Identity helper for the default export of a Plugin's `painters` module: a painter for each Component that has a picture, by its bare type. */
export function definePainters(painters: Record<string, OpenPainter>): Record<string, OpenPainter> {
  return painters;
}

/** Identity helper for the default export of a Plugin's `prepare` module. */
export function definePrepare<M = any>(prepare: PrepareFunction<M>): PrepareFunction<M> {
  return prepare;
}
