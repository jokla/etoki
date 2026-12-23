/**
 * What a Plugin is once loaded, and how its bundled code becomes Components.
 * Browser-safe: the frame function runs this in Node and in the render page alike,
 * so both draw with the very same Plugin code.
 */
import type { z } from 'zod';
import type { Component, ComponentRegistry } from '../components/component.ts';
import { coreComponents } from '../components/core.ts';
import * as api from './api.ts';

/** A Model type a Plugin contributes; Model files name it as `type: plugin-name/type`. */
export interface ModelType<T = unknown> {
  /**
   * Validates a Model file (without its `type` field) and gives the data Components
   * receive. It may transform (derive numbers, simulate); the result must be plain JSON
   * because it travels into the browser with the Scene.
   */
  schema: z.ZodType<T>;
}

/** What a Plugin's entry file exports by default (see `definePlugin`). */
export interface PluginDefinition {
  /** Prefix of everything it contributes ("gauges" gives "gauges/meter"). */
  name: string;
  /** Model types by bare name. */
  models?: Record<string, ModelType<any>>;
  /** Components; each `type` is the bare name, Etoki prefixes it with the Plugin name. */
  components?: Component<any>[];
  /** Checks what a style file says to this Plugin, in a block under its name; its Components read it as `style.look.plugins`. Without one it takes nothing. */
  style?: z.ZodType;
  /** Cue actions this Plugin adds, beyond the core ones, for its Components to declare. */
  actions?: string[];
}

/**
 * A Plugin's code bundled by esbuild into one self-contained script: plain text, so it
 * travels inside the Scene into the render page and the Presentation.
 */
export interface PluginBundle {
  name: string;
  code: string;
  /** The bundled painters of its pictures, which only the page runs; present when the stage shows one of them. */
  painters?: string;
}

/** Name of the variable the bundle's IIFE assigns its module to. */
export const BUNDLE_GLOBAL = '__etokiPlugin';

/**
 * Run a bundle and return its default export (not yet checked). The bundle's only
 * import, `etoki`, is answered with the Plugin API of this Etoki.
 */
export function evaluatePlugin(code: string): unknown {
  const require = (id: string) => {
    if (id === 'etoki') return api;
    throw new Error(`a Plugin can only import "etoki" at run time; "${id}" should have been bundled`);
  };
  const module = new Function('require', `${code}\nreturn ${BUNDLE_GLOBAL};`)(require) as { default?: unknown } | undefined;
  return module?.default;
}

/** Every Component of a Plugin, registered under its full type ("plugin-name/type"). */
export function pluginComponents(definition: PluginDefinition): Component<any>[] {
  return (definition.components ?? []).map((c) => ({ ...c, type: `${definition.name}/${c.type}` }));
}

/** The core Components plus those of the given Plugins. */
export function componentRegistry(definitions: readonly PluginDefinition[]): ComponentRegistry {
  const registry = new Map(coreComponents);
  for (const definition of definitions) for (const c of pluginComponents(definition)) registry.set(c.type, c);
  return registry;
}

/** The registry for a Scene: core Components plus those of the Plugins it carries. */
export function sceneComponents(bundles: readonly PluginBundle[] = []): ComponentRegistry {
  return componentRegistry(bundles.map((b) => evaluatePlugin(b.code) as PluginDefinition));
}
