import { existsSync, readFileSync } from 'node:fs';
import { basename, dirname, extname, join, relative, resolve } from 'node:path';
import { parse as parseYaml, YAMLParseError } from 'yaml';
import type { z } from 'zod';
import type { ComponentRegistry } from '../components/component.ts';
import { coreComponents } from '../components/core.ts';
import { elementBoxes } from '../frame/frame.ts';
import { captionBand, type Scene } from '../frame/scene.ts';
import { loadScript, ScriptError } from '../script/load.ts';
import type { Script } from '../script/schema.ts';
import { resolveStage, type Stage } from '../stage/stage.ts';
import { compileTimelineLoose, type Timeline } from '../timing/compile.ts';
import type { WordTimer } from '../timing/word-timer.ts';
import { ProjectError } from './problems.ts';
import { ProjectSettingsSchema, SETTINGS_FILE, type ProjectSettings } from './settings.ts';

/** A Script loaded together with its project, ready to render. */
export interface Project {
  /** Folder holding `etoki.yaml`. */
  root: string;
  settings: ProjectSettings;
  scriptPath: string;
  /** The Script's file name without extension; names its output folder and files. */
  scriptName: string;
  script: Script;
  timeline: Timeline;
  /** What the frame function needs, as plain JSON. */
  scene: Scene;
  /** Components available to this project (core, later plus Plugins'). */
  components: ComponentRegistry;
}

export interface LoadOptions {
  /** Word timings; the reading-speed estimate by default (a voice engine later). */
  timer?: WordTimer;
}

/**
 * Load a Script and its project: find `etoki.yaml` in the Script's folder or above,
 * validate settings, Script and Models, compile the timeline and resolve the stage.
 * Throws ProjectError listing every problem found, each with its file and field.
 */
export function loadProject(scriptPath: string, options: LoadOptions = {}): Project {
  const absScript = resolve(scriptPath);
  const problems: string[] = [];
  const root = findRoot(dirname(absScript));
  const show = (file: string) => relative(root ?? dirname(absScript), file) || basename(file);

  let settings: ProjectSettings | undefined;
  if (root === undefined) {
    problems.push(`${basename(absScript)}: no ${SETTINGS_FILE} found in its folder or any folder above; create one at the project root containing "etoki: 1"`);
  } else {
    const file = join(root, SETTINGS_FILE);
    settings = parseFile(file, ProjectSettingsSchema, show(file), problems);
  }

  let script: Script | undefined;
  if (!existsSync(absScript)) {
    problems.push(`${scriptPath}: Script file not found`);
  } else {
    try {
      script = loadScript(readFileSync(absScript, 'utf8'), show(absScript));
    } catch (error) {
      if (!(error instanceof ScriptError)) throw error;
      problems.push(...error.problems.map((p) => `${show(absScript)}: ${p}`));
    }
  }

  const models: Record<string, unknown> = {};
  for (const [name, path] of Object.entries(script?.models ?? {})) {
    const file = resolve(dirname(absScript), path);
    if (!existsSync(file)) {
      problems.push(`${show(absScript)}: models.${name}: Model file "${path}" not found (looked for ${show(file)})`);
      continue;
    }
    // Model types and their schemas come from Plugins (ticket 06); until then Models load as plain data.
    const data = parseYamlFile(file, show(file), problems);
    if (data !== undefined) models[name] = data;
  }

  // Timing problems and Cue/layout problems are independent: collect both in one run.
  let timeline: Timeline | undefined;
  if (script !== undefined) {
    const compiled = compileTimelineLoose(script, options.timer);
    timeline = compiled.timeline;
    problems.push(...compiled.problems.map((p) => `${show(absScript)}: ${p}`));
  }

  const components = coreComponents;
  let scene: Scene | undefined;
  if (settings !== undefined && script !== undefined && timeline !== undefined) {
    scene = { output: settings.output, theme: settings.theme, timeline, stage: script.stage, models };
    const stage = resolveStage(scene, components);
    const found = stage.ok ? bandProblems(scene, stage.stage) : stage.problems;
    problems.push(...found.map((p) => `${show(absScript)}: ${p}`));
  }

  if (problems.length > 0 || root === undefined || settings === undefined || script === undefined || timeline === undefined || scene === undefined) {
    throw new ProjectError(problems);
  }
  return { root, settings, scriptPath: absScript, scriptName: basename(absScript, extname(absScript)), script, timeline, scene, components };
}

/** Content showing on a Beat's settled frame that reaches into the caption band, one problem per element. */
function bandProblems(scene: Scene, stage: Stage): string[] {
  const bandTop = captionBand(scene.output).y;
  const problems: string[] = [];
  const reported = new Set<string>();
  for (const chapter of scene.timeline.chapters) {
    for (const beat of chapter.beats) {
      for (const [key, box] of elementBoxes(scene, stage, beat.end)) {
        const instance = key.split('.')[0]!;
        if (reported.has(key) || reported.has(instance) || stage.stateAt(key, beat.end).visibility === 'hidden') continue;
        const bottom = Math.round(box.y + box.height);
        if (bottom <= bandTop) continue;
        reported.add(key);
        problems.push(
          `beat "${beat.id}": "${key}" overlaps the caption band (it reaches y=${bottom}, the band starts at y=${bandTop}); shorten its text or params, or use a smaller Component, so it fits above the band`,
        );
      }
    }
  }
  return problems;
}

function findRoot(from: string): string | undefined {
  let dir = from;
  for (;;) {
    if (existsSync(join(dir, SETTINGS_FILE))) return dir;
    const parent = dirname(dir);
    if (parent === dir) return undefined;
    dir = parent;
  }
}

function parseYamlFile(file: string, shown: string, problems: string[]): unknown {
  try {
    return parseYaml(readFileSync(file, 'utf8'));
  } catch (error) {
    if (!(error instanceof YAMLParseError)) throw error;
    problems.push(`${shown}: YAML syntax: ${error.message}`);
    return undefined;
  }
}

function parseFile<T>(file: string, schema: z.ZodType<T>, shown: string, problems: string[]): T | undefined {
  const before = problems.length;
  const data = parseYamlFile(file, shown, problems);
  if (problems.length > before) return undefined;
  const result = schema.safeParse(data);
  if (!result.success) {
    for (const issue of result.error.issues) {
      problems.push(`${shown}: ${issue.path.length > 0 ? issue.path.map(String).join('.') : '(top level)'}: ${issue.message}`);
    }
    return undefined;
  }
  return result.data;
}
