import { callout } from './callout.ts';
import type { Component, ComponentRegistry } from './component.ts';
import { graph } from './graph.ts';
import { latencyBar } from './latency-bar.ts';
import { timeline } from './timeline.ts';

/** The Components that ship with Etoki. Plugins add theirs to a copy of this registry. */
export const coreComponents: ComponentRegistry = new Map<string, Component<any>>([callout, graph, latencyBar, timeline].map((c) => [c.type, c]));
