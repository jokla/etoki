import { callout } from './callout.ts';
import { chart } from './chart.ts';
import { code } from './code.ts';
import type { Component, ComponentRegistry } from './component.ts';
import { footage } from './footage.ts';
import { graph } from './graph.ts';
import { infographic } from './infographic.ts';
import { latencyBar } from './latency-bar.ts';
import { timeline } from './timeline.ts';

/** The Components that ship with Etoki. Plugins add theirs to a copy of this registry. */
export const coreComponents: ComponentRegistry = new Map<string, Component<any>>([callout, chart, code, footage, graph, infographic, latencyBar, timeline].map((c) => [c.type, c]));
