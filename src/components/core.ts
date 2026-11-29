import { callout } from './callout.ts';
import type { Component, ComponentRegistry } from './component.ts';

/** The Components that ship with Etoki. Plugins add theirs to a copy of this registry. */
export const coreComponents: ComponentRegistry = new Map<string, Component<any>>([[callout.type, callout]]);
