import { existsSync, readFileSync, statSync } from 'node:fs';
import { basename, dirname, extname, join, relative, resolve } from 'node:path';
import { parse as parseYaml, YAMLParseError } from 'yaml';
import type { z } from 'zod';
import type { CheckedBeat, ComponentRegistry, NeededSourceLines } from '../components/component.ts';
import { drawContext, elementBoxes } from '../frame/frame.ts';
import type { Box } from '../display/list.ts';
import { soundRuns } from '../frame/sound.ts';
import { areaBox, captionBand, preparedName, settledTime, stageArea, type MediaInfo, type Scene } from '../frame/scene.ts';
import { loadPlugins, type LoadedPlugin } from '../plugins/load.ts';
import { componentRegistry, type ModelType } from '../plugins/plugin.ts';
import type { PreparedModel } from '../plugins/prepare.ts';
import { loadScript, ScriptError } from '../script/load.ts';
import type { Area, Script } from '../script/schema.ts';
import { soundBook, type SoundBook } from '../sound/own.ts';
import { speechSpans } from '../sound/plan.ts';
import { fitBed, fitEffects, holdForEffects, readBed, type BedSource, type ProjectSound } from '../sound/project.ts';
import { resolveStage, type ResolvedInstance, type Stage } from '../stage/stage.ts';
import { CORE_ACTIONS } from '../stage/state.ts';
import { compileTimelineLoose, type Timeline } from '../timing/compile.ts';
import type { WordTimer } from '../timing/word-timer.ts';
import { readMp4 } from './mp4.ts';
import { portabilityAdvice } from './portable.ts';
import { ProjectError } from './problems.ts';
import { readabilityProblems } from './readability.ts';
import { ProjectSettingsSchema, SETTINGS_FILE, type ProjectSettings } from './settings.ts';
import { DEFAULT_FONT, FONT_FILES, fontFamilyOf } from '../render/fonts.ts';
import { findIcon } from '../styles/find-icon.ts';
import { loadStyle, measureLetters, type LoadedStyle } from '../styles/load.ts';
import { themeOf } from '../styles/style.ts';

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
  /** Components available to this project: core plus the Plugins'. */
  components: ComponentRegistry;
  /** The Plugins `etoki.yaml` lists, in order, each with its Director notes. */
  plugins: LoadedPlugin[];
  /**
   * The files stage instances show, by name, to their absolute paths: Footage under the name the
   * Script writes, what Plugins prepared under `preparedName`.
   */
  files: ReadonlyMap<string, string>;
  /** The files its Models were prepared from (absolute). */
  sources: readonly string[];
  /** The theme's font file (absolute), when it names one instead of Inter. */
  fontFile?: string;
  /** The project's Style, when it has one, with the files it is made from. */
  style?: LoadedStyle;
  /** The fields of `theme` that the settings file gives itself. */
  givenTheme: ReadonlySet<string>;
  /** The Bed's notes and the Sound effects, when the settings ask for sound. */
  sound?: ProjectSound;
  /** Suggestions that Components made while checking (`etoki check` prints them). */
  advice: string[];
}

export interface LoadOptions {
  /** Word timings; the reading-speed estimate by default (a voice engine later). */
  timer?: WordTimer;
}

/** A Model as read from its file. */
export interface ReadModel {
  /** The Model file (absolute) and how messages show it. */
  file: string;
  shown: string;
  data: unknown;
  /** The Plugin that prepares it, with the Model's type without the Plugin's name. */
  preparedBy?: { plugin: LoadedPlugin; type: string };
}

/** A project's files as read, before its Script is timed and laid out: what the voice and Plugins prepare from. */
export interface ReadProject {
  scriptPath: string;
  /** Undefined when there is none, like everything below that could not be read; `problems` says why. */
  root: string | undefined;
  settings: ProjectSettings | undefined;
  script: Script | undefined;
  fontFile: string | undefined;
  style: LoadedStyle | undefined;
  givenTheme: ReadonlySet<string>;
  plugins: LoadedPlugin[];
  /** By the name the Script gives them; those with problems are left out. */
  models: ReadonlyMap<string, ReadModel>;
  /** What the settings' `sound.bed` names, when they have one. */
  bed: BedSource | undefined;
  /** The Sound effects that its Cues can name. */
  sounds: SoundBook | undefined;
  problems: string[];
}

/** What came of preparing Models, by the name the Script gives them: the prepared Model, or why it failed. */
export interface PreparedModels {
  models: ReadonlyMap<string, PreparedModel | { problems: string[] }>;
  /** Every file the Plugins asked for, found or not. */
  sources: readonly string[];
}

/**
 * Load a Script and its project: find `etoki.yaml` in the Script's folder or above,
 * validate settings, Script and Models, compile the timeline and resolve the stage.
 * Throws ProjectError listing every problem found, each with its file and field.
 *
 * It does not run Plugins' prepare modules, which takes time: `loadVoicedProject` does. A project
 * with a Model that has to be prepared is reported as a problem here.
 */
export function loadProject(scriptPath: string, options: LoadOptions = {}): Project {
  return finishProject(readProject(scriptPath), options);
}

/** The first half of loading: read and validate settings, Plugins, Script and Models. `styleName` takes the place of `theme.style`. */
export function readProject(scriptPath: string, styleName?: string): ReadProject {
  const absScript = resolve(scriptPath);
  const problems: string[] = [];
  const root = findRoot(dirname(absScript));
  const show = shownFrom(root, absScript);

  let settings: ProjectSettings | undefined;
  if (root === undefined) {
    problems.push(`${basename(absScript)}: no ${SETTINGS_FILE} found in its folder or any folder above; create one at the project root containing "etoki: 1"`);
  } else {
    const file = join(root, SETTINGS_FILE);
    settings = parseFile(file, ProjectSettingsSchema, show(file), problems);
    if (settings !== undefined && styleName !== undefined) settings = { ...settings, theme: { ...settings.theme, style: styleName } };
  }
  const fontFile = root !== undefined && settings !== undefined ? checkFont(root, settings.theme.font, problems) : undefined;
  const plugins = root !== undefined && settings !== undefined ? loadPlugins(root, settings.plugins, SETTINGS_FILE, problems) : [];
  const modelTypes = new Map<string, ModelType>();
  const preparers = new Map<string, { plugin: LoadedPlugin; type: string }>();
  for (const plugin of plugins) {
    for (const [type, modelType] of Object.entries(plugin.definition.models ?? {})) {
      modelTypes.set(`${plugin.name}/${type}`, modelType);
      if (plugin.prepareFile !== undefined) preparers.set(`${plugin.name}/${type}`, { plugin, type });
    }
  }

  const given = root !== undefined && settings !== undefined ? givenTheme(join(root, SETTINGS_FILE)) : new Set<string>();
  const style =
    root !== undefined && settings?.theme.style !== undefined
      ? loadStyle({ root, theme: settings.theme, given, fontFile, plugins: new Map(plugins.map((p) => [p.name, p.definition.style])), fontKinds: Object.keys(FONT_FILES) }, problems)
      : undefined;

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

  const models = new Map<string, ReadModel>();
  for (const [name, path] of Object.entries(script?.models ?? {})) {
    const file = resolve(dirname(absScript), path);
    if (!existsSync(file)) {
      problems.push(`${show(absScript)}: models.${name}: Model file "${path}" not found (looked for ${show(file)})`);
      continue;
    }
    const data = parseYamlFile(file, show(file), problems);
    if (data !== undefined) {
      const model = checkModel(data, modelTypes, show(file), problems);
      const preparedBy = model?.type === undefined ? undefined : preparers.get(model.type);
      if (model !== undefined) models.set(name, { file, shown: show(file), data: model.data, ...(preparedBy !== undefined ? { preparedBy } : {}) });
    }
  }
  const bed = root !== undefined && settings?.sound?.bed !== undefined ? readBed(root, settings.sound.bed, plugins, problems) : undefined;
  const sounds = root !== undefined ? soundBook(root, plugins, settings?.sound, problems) : undefined;
  return { scriptPath: absScript, root, settings, script, fontFile, style, givenTheme: given, plugins, models, bed, sounds, problems };
}

const shownFrom = (root: string | undefined, absScript: string) => (file: string) => relative(root ?? dirname(absScript), file) || basename(file);

/** The second half of loading: compile the timeline and resolve the stage, with the voice's timings and the prepared Models. */
export function finishProject(read: ReadProject, options: LoadOptions = {}, prepared: PreparedModels = { models: new Map(), sources: [] }): Project {
  const { scriptPath: absScript, root, settings, script, fontFile, style, plugins } = read;
  const problems = [...read.problems];
  const show = shownFrom(root, absScript);
  const files = new Map<string, string>();
  const models: Record<string, unknown> = {};
  const preparedFiles: Record<string, string[]> = {};
  for (const [name, model] of read.models) {
    if (model.preparedBy === undefined) {
      models[name] = model.data;
      continue;
    }
    const made = prepared.models.get(name) ?? { problems: [`${model.shown}: the Plugin "${model.preparedBy.plugin.name}" has to prepare this Model first; load the project with loadVoicedProject`] };
    if ('problems' in made) {
      problems.push(...made.problems.filter((p) => !problems.includes(p)));
      continue;
    }
    models[name] = made.data;
    if (made.files.size > 0) preparedFiles[name] = [...made.files.keys()];
    for (const [file, path] of made.files) files.set(preparedName(name, file), path);
  }
  // Components cannot be laid out from a Model that failed to load, so the layout check waits for it.
  const modelsLoaded = Object.keys(models).length === Object.keys(script?.models ?? {}).length;

  // Timing problems and Cue/layout problems are independent: collect both in one run.
  let timeline: Timeline | undefined;
  if (script !== undefined) {
    const compiled = compileTimelineLoose(script, options.timer, read.sounds?.names);
    timeline = compiled.timeline;
    problems.push(...compiled.problems.map((p) => `${show(absScript)}: ${p}`));
  }

  // A Bed holds the last Beat until its ending is over, so the timeline that everything is made from already has that.
  const advice: string[] = [];
  let bed: ProjectSound['bed'];
  if (read.bed !== undefined && script !== undefined && timeline !== undefined && problems.length === 0) {
    ({ bed, timeline } = fitBed(read.bed, script, timeline, { scriptShown: show(absScript), voiced: settings?.voice !== undefined }, { problems, advice }));
  }
  let sound: ProjectSound | undefined;

  const components = componentRegistry(plugins.map((p) => p.definition));
  const actions = new Set<string>([...CORE_ACTIONS, ...plugins.flatMap((p) => p.definition.actions ?? [])]);
  const media: Record<string, MediaInfo> = {};
  const fileProblems = readFiles(script, components, dirname(absScript), show, files, media);
  problems.push(...fileProblems.map((p) => `${show(absScript)}: ${p}`));
  const textSources: Record<string, string> = {};
  const textFilePaths: string[] = [];
  const textProblems = readTextFiles(script, components, dirname(absScript), show, textFilePaths, textSources);
  problems.push(...textProblems.map((p) => `${show(absScript)}: ${p}`));
  const allSources = [...prepared.sources, ...textFilePaths];
  let scene: Scene | undefined;
  if (root !== undefined && settings !== undefined && script !== undefined) advice.push(...portabilityAdvice({ root, script: show(absScript), settings, scriptDir: dirname(absScript), models: script.models, footage: files, sources: allSources, style: style?.files ?? [] }));
  advice.push(...(style?.advice ?? []));
  if (settings !== undefined && script !== undefined && timeline !== undefined) {
    // Frames name the font by family; a font file gets its own family name.
    const { style: _style, products: _products, ...plain } = settings.theme;
    const theme = style !== undefined ? themeOf(style.look) : fontFile === undefined ? plain : { ...plain, font: fontFamilyOf(fontFile) };
    const showsPicture = (p: LoadedPlugin) => script.stage.some((i) => i.component.startsWith(`${p.name}/`) && components.get(i.component)?.picture !== undefined);
    scene = {
      output: settings.output,
      theme,
      ...(style !== undefined ? { style: { look: style.look, letters: measureLetters(style.fonts, JSON.stringify([script, models])), products: style.products } } : {}),
      timeline,
      stage: script.stage,
      models,
      ...(Object.keys(media).length > 0 ? { media } : {}),
      ...(Object.keys(textSources).length > 0 ? { sources: textSources } : {}),
      ...(Object.keys(preparedFiles).length > 0 ? { prepared: preparedFiles } : {}),
      plugins: plugins.map((p) => (p.painters !== undefined && showsPicture(p) ? { ...p.bundle, painters: p.painters } : p.bundle)),
    };
    const unloaded = new Set(script.stage.filter((i) => i.model !== undefined && !Object.hasOwn(models, i.model)).map((i) => i.id));
    let stage = resolveStage(scene, components, unloaded, read.sounds?.missing);
    if (stage.ok && settings.sound !== undefined) {
      const fitted = fitEffects(settings.sound, bed, timeline, stage.stage, read.sounds!, problems);
      sound = fitted.sound;
      advice.push(...fitted.advice.map((a) => `${show(absScript)}: ${a}`));
      const held = holdForEffects(sound.effects, timeline);
      if (held !== timeline) {
        timeline = held;
        scene = { ...scene, timeline };
        stage = resolveStage(scene, components, unloaded, read.sounds?.missing);
      }
    }
    if (stage.ok && settings.voice !== undefined) problems.push(...spokenOver(scene, components).map((p) => `${show(absScript)}: ${p}`));
    const wrongIcons = stage.ok && root !== undefined ? readIcons(scene, stage.stage, root) : [];
    const band = stage.ok && modelsLoaded ? bandProblems(scene, stage.stage) : { problems: [], reported: new Set<string>() };
    const areas = stage.ok ? areaProblems(scene, stage.stage) : { problems: [], reported: new Set<string>() };
    const readability =
      stage.ok && modelsLoaded
        ? readabilityProblems(scene, stage.stage, { bandReported: band.reported, areaReported: areas.reported, ...(fontFile !== undefined ? { fontFile } : {}) })
        : { problems: [], advice: [] };
    advice.push(...readability.advice.map((a) => `${show(absScript)}: ${a}`));
    const found = stage.ok
      ? [
          ...wrongIcons,
          ...actionProblems(stage.stage, actions),
          ...band.problems,
          ...areas.problems,
          ...readability.problems,
          ...(fileProblems.length === 0 ? componentProblems(scene, stage.stage, (a) => advice.push(`${show(absScript)}: ${a}`)) : []),
        ]
      : stage.problems;
    problems.push(...found.map((p) => `${show(absScript)}: ${p}`));
  }

  if (problems.length > 0 || root === undefined || settings === undefined || script === undefined || timeline === undefined || scene === undefined) {
    throw new ProjectError(problems, allSources);
  }
  if (scene.sources !== undefined) {
    const resolved = resolveStage(scene, components);
    if (resolved.ok) pruneSceneSources(scene, resolved.stage);
  }
  return { root, settings, scriptPath: absScript, scriptName: basename(absScript, extname(absScript)), script, timeline, scene, components, plugins, files, sources: allSources, advice, givenTheme: read.givenTheme, ...(sound !== undefined ? { sound } : {}), ...(fontFile !== undefined ? { fontFile } : {}), ...(style !== undefined ? { style } : {}) };
}

/**
 * The theme font must be Inter or a font file in the project, so every render embeds the
 * same font and the output is self-contained. Returns the file's absolute path, if any.
 */
function checkFont(root: string, font: string, problems: string[]): string | undefined {
  if (font === DEFAULT_FONT) return undefined;
  const kinds = Object.keys(FONT_FILES).join(', ');
  if (!(extname(font).toLowerCase() in FONT_FILES)) {
    problems.push(
      `${SETTINGS_FILE}: theme.font: "${font}" is not Inter or a font file; a font installed on one machine would make renders differ between machines and could not be embedded, so name a font file in the project (${kinds}), e.g. "fonts/brand.woff2", or leave it out for Inter`,
    );
    return undefined;
  }
  const file = resolve(root, font);
  if (!existsSync(file)) {
    problems.push(`${SETTINGS_FILE}: theme.font: font file "${font}" not found (looked for ${relative(root, file)} in the project folder)`);
    return undefined;
  }
  return file;
}

/**
 * A Model file names its type as `type: plugin-name/type` and is validated by that
 * Plugin's schema (without the `type` field). A Model without a type loads as plain data.
 */
function checkModel(data: unknown, types: ReadonlyMap<string, ModelType>, shown: string, problems: string[]): { type?: string; data: unknown } | undefined {
  if (typeof data !== 'object' || data === null || Array.isArray(data) || !('type' in data)) return { data };
  const { type, ...rest } = data as Record<string, unknown>;
  const known = [...types.keys()];
  if (typeof type !== 'string' || !types.has(type)) {
    problems.push(`${shown}: type: unknown Model type ${JSON.stringify(type)} (${known.length > 0 ? `Plugins provide: ${known.join(', ')}` : 'no Plugin providing Model types is loaded'})`);
    return undefined;
  }
  const result = types.get(type)!.schema.safeParse(rest);
  if (!result.success) {
    for (const issue of result.error.issues) {
      problems.push(`${shown}: ${issue.path.length > 0 ? issue.path.map(String).join('.') : '(top level)'}: ${issue.message} (Model type ${type})`);
    }
    return undefined;
  }
  return { type, data: result.data };
}

/**
 * Find and read the files the stage's params name (`Component.files`), relative to the Script,
 * into `files` and `media`; one problem per file that is missing or cannot be shown.
 */
function readFiles(script: Script | undefined, components: ComponentRegistry, scriptDir: string, show: (file: string) => string, files: Map<string, string>, media: Record<string, MediaInfo>): string[] {
  const problems: string[] = [];
  for (const inst of script?.stage ?? []) {
    for (const param of components.get(inst.component)?.files ?? []) {
      const name = inst.params[param];
      // Anything else is a problem the params' own schema reports.
      if (typeof name !== 'string' || name === '') continue;
      const file = resolve(scriptDir, name);
      const where = `stage "${inst.id}": params.${param}`;
      if (statSync(file, { throwIfNoEntry: false })?.isFile() !== true) {
        problems.push(`${where}: file "${name}" not found (looked for ${show(file)})`);
        continue;
      }
      const video = readMp4(file);
      if (!video.ok) {
        const converted = `${name.replace(/\.[^./\\]*$/, '')}-h264.mp4`;
        problems.push(`${where}: "${name}" ${video.problem}; Footage must be an MP4 with H.264 video, so convert it, in the Script's folder, with: ffmpeg -i "${name}" -c:v libx264 -pix_fmt yuv420p -c:a aac "${converted}"`);
        continue;
      }
      files.set(name, file);
      media[name] = { duration: video.duration, ...(video.sound === true ? { sound: true } : {}), ...(video.soundBegins !== undefined ? { soundBegins: video.soundBegins } : {}) };
    }
  }
  return problems;
}

/**
 * Find and read UTF-8 source text files declared by `Component.textFiles`, relative to the Script,
 * into `sources` (normalizing CRLF to LF) and `paths` (for `etoki preview` watching and portability advice).
 */
function readTextFiles(
  script: Script | undefined,
  components: ComponentRegistry,
  scriptDir: string,
  show: (file: string) => string,
  paths: string[],
  sources: Record<string, string>,
): string[] {
  const problems: string[] = [];
  for (const inst of script?.stage ?? []) {
    const component = components.get(inst.component);
    if (component?.textFiles === undefined) continue;
    const parsed = component.params.safeParse(inst.params);
    if (!parsed.success) continue;
    for (const { path, param } of component.textFiles(parsed.data)) {
      if (typeof path !== 'string' || path === '') continue;
      const file = resolve(scriptDir, path);
      // Track the path before checking existence so `etoki preview` reloads when a missing source file is created.
      if (!paths.includes(file)) paths.push(file);
      const where = `stage "${inst.id}": params.${param}`;
      if (statSync(file, { throwIfNoEntry: false })?.isFile() !== true) {
        problems.push(`${where}: file "${path}" not found (looked for ${show(file)})`);
        continue;
      }
      if (!Object.hasOwn(sources, path)) {
        sources[path] = readFileSync(file, 'utf8').replace(/\r\n/g, '\n');
      }
    }
  }
  return problems;
}

/** Put the icons that the stage names into the Scene; one problem per name there is no icon for. */
function readIcons(scene: Scene, stage: Stage, root: string): string[] {
  const problems: string[] = [];
  const icons: Record<string, readonly string[]> = {};
  const unknown = new Set<string>();
  for (const { id, component, params, model } of stage.instances) {
    for (const name of component.icons?.({ params, model }) ?? []) {
      if (Object.hasOwn(icons, name) || unknown.has(name)) continue;
      const found = findIcon(name, root);
      if (Array.isArray(found)) icons[name] = found;
      else {
        unknown.add(name);
        problems.push(`stage "${id}": ${found.problem}`);
      }
    }
  }
  if (Object.keys(icons).length > 0) scene.icons = icons;
  return problems;
}

/** What the Components themselves find wrong with an instance and its Cues (`Component.check`). */
/** Where the narration speaks while Footage is to be heard alone: both would be at their full level. */
function spokenOver(scene: Scene, components: ComponentRegistry): string[] {
  if (!scene.stage.some((i) => i.params?.sound === 'alone')) return [];
  const speech = speechSpans(scene.timeline);
  const beats = scene.timeline.chapters.flatMap((c) => c.beats);
  return soundRuns(scene, components).flatMap(({ file, time, duration, alone }) => {
    if (alone !== true) return [];
    const spoken = speech.some((s) => Math.min(s.end, time + duration) - Math.max(s.start, time) > 0.05);
    const beat = beats.findLast((b) => b.start <= time + 1e-6)!;
    return spoken ? [`beat "${beat.id}": the narration speaks while "${file}" plays with sound: alone; put its play Cue after the last word and give the Beat a "hold" of ${Math.ceil(duration * 10 - 1e-3) / 10}s, or write sound: true to hear it under the voice`] : [];
  });
}

function componentProblems(scene: Scene, stage: Stage, advise: (advice: string) => void): string[] {
  const timed = scene.timeline.chapters.flatMap((c) => c.beats);
  // By where they are written, not by when they fire: a Beat's last Cue may fire at the moment the next Beat starts.
  const beatOf = timed.flatMap((beat) => beat.cues.map(() => beat));
  const keys = new Set<string>();
  const bare = new Map<string, string[]>();
  for (const inst of stage.instances) {
    keys.add(inst.id);
    for (const el of inst.elements) {
      const key = `${inst.id}.${el.id}`;
      keys.add(key);
      bare.set(el.id, [...(bare.get(el.id) ?? []), key]);
    }
  }
  const canonicalKey = (target: string): string | undefined => {
    if (keys.has(target) && (target.includes('.') || !bare.has(target))) return target;
    const candidates = bare.get(target);
    if (candidates !== undefined && candidates.length === 1 && !keys.has(target)) return candidates[0];
    return undefined;
  };
  let written = 0;
  const targetedByBeat = timed.map((beat) =>
    beat.cues.flatMap((cue) => {
      const order = written++;
      const key = canonicalKey(cue.target);
      if (key === undefined) return [];
      return [{ key, action: cue.action, args: [...cue.args], time: stage.firesAt(key, cue.time), order }];
    }),
  );
  return stage.instances.flatMap((inst) => {
    if (inst.component.check === undefined) return [];
    const cues = stage.cuesAt(inst.id, Infinity);
    const owns = (key: string) => key === inst.id || key.startsWith(`${inst.id}.`);
    const beats: CheckedBeat[] = timed.map((beat, bi) => ({
      id: beat.id,
      settled: settledTime(beat, scene.output.fps),
      cues: cues.filter((cue) => beatOf[cue.order] === beat),
      targeted: targetedByBeat[bi]!.filter((cue) => owns(cue.key)),
    }));
    const found = inst.component.check({ params: inst.params, model: inst.model, media: scene.media ?? {}, sources: scene.sources ?? {}, output: scene.output, beats, at: (time) => drawContext(scene, stage, inst, time) });
    const where = (beat: string | undefined) => (beat === undefined ? `stage "${inst.id}"` : `beat "${beat}": "${inst.id}"`);
    for (const finding of found) if ('advice' in finding) advise(`${where(finding.beat)}: ${finding.advice}`);
    return found.flatMap((finding) => ('problem' in finding ? [`${where(finding.beat)}: ${finding.problem}`] : []));
  });
}

/**
 * Strip lines outside displayed excerpt ranges from `scene.sources` after checks pass,
 * so private lines outside a `range` are never embedded in exported Presentations.
 */
function pruneSceneSources(scene: Scene, stage: Stage): void {
  const sources = scene.sources;
  if (sources === undefined) return;
  const merged = new Map<string, NeededSourceLines>();
  for (const inst of stage.instances) {
    const needed: Readonly<Record<string, NeededSourceLines>> =
      inst.component.neededLines?.({ params: inst.params, sources }) ??
      Object.fromEntries((inst.component.textFiles?.(inst.params) ?? []).map(({ path }) => [path, 'all' as const]));
    for (const [path, spec] of Object.entries(needed)) {
      const prev = merged.get(path);
      if (prev === 'all' || spec === 'all') merged.set(path, 'all');
      else merged.set(path, prev === undefined ? spec : { ...spec, ...prev, keep: new Set([...prev.keep, ...spec.keep]) });
    }
  }
  for (const [path, spec] of merged) {
    if (spec === 'all' || !Object.hasOwn(sources, path)) continue;
    const rawLines = sources[path]!.split('\n');
    if (rawLines.length > 0 && rawLines.at(-1) === '') rawLines.pop();
    let last = -1;
    for (const idx of spec.keep) if (idx > last) last = idx;
    if (last < 0) {
      sources[path] = '';
      continue;
    }
    const bridges = spec.bridges?.(spec.keep);
    const out: string[] = [];
    for (let i = 0; i <= last; i++) out.push((spec.keep.has(i) ? rawLines[i] : bridges?.get(i)) ?? '');
    sources[path] = `${out.join('\n')}\n`;
  }
}

/** A Component may only support actions that exist, so a typo in a Plugin is caught here, not at render. */
function actionProblems(stage: Stage, actions: ReadonlySet<string>): string[] {
  const problems: string[] = [];
  for (const inst of stage.instances) {
    const declared = [...inst.component.actions, ...inst.elements.flatMap((e) => e.actions)];
    for (const action of new Set(declared.filter((a) => !actions.has(a)))) {
      problems.push(`stage "${inst.id}": Component "${inst.component.type}" supports "${action}", which is neither a core Cue action nor one its Plugin declares in "actions"`);
    }
  }
  return problems;
}

/** Content showing on a Beat's settled frame that reaches into the caption band, one problem per element. */
function bandProblems(scene: Scene, stage: Stage): { problems: string[]; reported: Set<string> } {
  const bandTop = captionBand(scene.output).y;
  const problems: string[] = [];
  const reported = new Set<string>();
  for (const chapter of scene.timeline.chapters) {
    for (const beat of chapter.beats) {
      const time = settledTime(beat, scene.output.fps);
      for (const [key, box] of elementBoxes(scene, stage, time)) {
        const instance = key.split('.')[0]!;
        if (reported.has(key) || reported.has(instance) || stage.stateAt(key, time).visibility === 'hidden') continue;
        const bottom = Math.round(box.y + box.height);
        if (bottom <= bandTop) continue;
        reported.add(key);
        problems.push(
          `beat "${beat.id}": "${key}" overlaps the caption band (it reaches y=${bottom}, the band starts at y=${bandTop}); shorten its text or params, or use a smaller Component, so it fits above the band`,
        );
      }
    }
  }
  return { problems, reported };
}

/**
 * Two instances on screen together on a Beat's settled frame whose areas overlap: one problem
 * per pair, at its first Beat. Shapes listed after a picture may lie over it: that is how a
 * callout is put on Footage.
 */
function areaProblems(scene: Scene, stage: Stage): { problems: string[]; reported: Set<string> } {
  const problems: string[] = [];
  const reported = new Set<string>();
  const pairs = new Set<string>();
  const eps = 1e-9;
  const pairKey = (a: string, b: string) => (a < b ? `${a}\0${b}` : `${b}\0${a}`);
  const boxOf = (area: Area) => areaBox(area, stageArea(scene.output));
  const away = (inst: ResolvedInstance, time: number) => {
    const [now, home] = [stage.boxAt(inst, time, boxOf), boxOf(inst.area)];
    return now.x !== home.x || now.y !== home.y || now.width !== home.width;
  };
  const overlap = (a: Box | undefined, b: Box | undefined) => a !== undefined && b !== undefined && Math.min(a.x + a.width, b.x + b.width) - Math.max(a.x, b.x) > 1 && Math.min(a.y + a.height, b.y + b.height) - Math.max(a.y, b.y) > 1;
  for (const chapter of scene.timeline.chapters) {
    for (const beat of chapter.beats) {
      const time = settledTime(beat, scene.output.fps);
      const shown = stage.instances.filter((inst) => inst.on === undefined && stage.stateAt(inst.id, time).visibility !== 'hidden');
      for (let i = 0; i < shown.length; i++) {
        for (let j = i + 1; j < shown.length; j++) {
          const a = shown[i]!;
          const b = shown[j]!;
          const pair = `${a.id} ${b.id}`;
          if (reported.has(pair)) continue;
          // One that was moved lies there on purpose, over the empty part of another's area; not over anything drawn in it.
          const [mover, other] = away(a, time) ? [a, b] : away(b, time) ? [b, a] : [];
          if (mover !== undefined && other !== undefined) {
            const boxes = elementBoxes(scene, stage, time);
            // One without elements, such as a callout, is a single thing.
            const things = other.component.picture !== undefined ? [] : other.elements.length === 0 ? [other.id] : other.elements.map((el) => `${other.id}.${el.id}`);
            const covered = things.find((key) => stage.stateAt(key, time).visibility !== 'hidden' && overlap(boxes.get(key), boxes.get(mover.id)));
            if (covered === undefined) continue;
            reported.add(pair);
            pairs.add(pairKey(a.id, b.id));
            problems.push(`beat "${beat.id}": "${mover.id}" was moved onto "${covered}"; give that place another "area" of the stage, make it smaller, or hide one of them`);
            continue;
          }
          const share =
            Math.min(a.area.x + a.area.width, b.area.x + b.area.width) - Math.max(a.area.x, b.area.x) > eps &&
            Math.min(a.area.y + a.area.height, b.area.y + b.area.height) - Math.max(a.area.y, b.area.y) > eps;
          if (!share) continue;
          if (a.component.picture !== undefined && b.component.picture === undefined) continue;
          reported.add(pair);
          pairs.add(pairKey(a.id, b.id));
          if (a.component.picture === undefined && b.component.picture !== undefined) {
            problems.push(`beat "${beat.id}": "${b.id}" is drawn over "${a.id}", which is on screen in the same place; list "${a.id}" after "${b.id}" in the stage to put it on top, or give each its own "area"`);
            continue;
          }
          problems.push(
            `beat "${beat.id}": "${a.id}" and "${b.id}" are both on screen and their areas overlap ("${a.id}": ${showArea(a.area)}; "${b.id}": ${showArea(b.area)}), so one draws over the other; give each its own "area" on the stage (fractions of the stage, e.g. { y: 0, height: 0.6 } and { y: 0.6, height: 0.4 }), or hide one before the other appears`,
          );
        }
      }
    }
  }
  return { problems, reported: pairs };
}

const showArea = (a: { x: number; y: number; width: number; height: number }) =>
  a.x === 0 && a.y === 0 && a.width === 1 && a.height === 1 ? 'the whole stage' : `x ${a.x}, y ${a.y}, width ${a.width}, height ${a.height}`;

/**
 * The Plugins of the project holding `path` (a Script, or any folder or file inside the
 * project), without needing a valid Script. Throws ProjectError listing every problem.
 */
export function loadProjectPlugins(path: string): { root: string; plugins: LoadedPlugin[] } {
  const abs = resolve(path);
  const root = findRoot(existsSync(abs) && statSync(abs).isDirectory() ? abs : dirname(abs));
  if (root === undefined) {
    throw new ProjectError([`${path}: no ${SETTINGS_FILE} found in this folder or any folder above; create one at the project root containing "etoki: 1"`]);
  }
  const problems: string[] = [];
  const settings = parseFile(join(root, SETTINGS_FILE), ProjectSettingsSchema, SETTINGS_FILE, problems);
  const plugins = settings !== undefined ? loadPlugins(root, settings.plugins, SETTINGS_FILE, problems) : [];
  if (problems.length > 0) throw new ProjectError(problems);
  return { root, plugins };
}

/** The settings of the project holding the folder `from`, or undefined outside a project. Throws ProjectError when they are not valid. */
export function projectSettings(from: string): { root: string; settings: ProjectSettings } | undefined {
  const root = findRoot(resolve(from));
  if (root === undefined) return undefined;
  const problems: string[] = [];
  const settings = parseFile(join(root, SETTINGS_FILE), ProjectSettingsSchema, SETTINGS_FILE, problems);
  if (settings === undefined) throw new ProjectError(problems);
  return { root, settings };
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

/** The fields of `theme` that the author wrote, which defaults would hide. */
function givenTheme(settingsFile: string): Set<string> {
  const { theme } = parseYaml(readFileSync(settingsFile, 'utf8')) as { theme?: Record<string, unknown> };
  return new Set(Object.keys(theme ?? {}));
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
