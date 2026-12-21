/**
 * `etoki notes`: everything the Director needs to know about a project before writing a
 * Script, as Markdown: the Cue actions, every Component with its params schema, every
 * Model type with its schema, and each Plugin's Director notes, verbatim.
 */
import { relative } from 'node:path';
import { z } from 'zod';
import type { Component } from '../components/component.ts';
import { GRAPH_ACTIONS, GraphDataSchema } from '../components/graph.ts';
import { LATENCY_BAR_ACTIONS, LatencyBarDataSchema } from '../components/latency-bar.ts';
import { TIMELINE_ACTIONS, TimelineDataSchema } from '../components/timeline.ts';
import { componentRegistry, pluginComponents } from '../plugins/plugin.ts';
import { CORE_ACTIONS } from '../stage/state.ts';
import { loadProjectPlugins } from './load.ts';

/** Markdown reference for the project holding `path` (a Script or a folder in the project). Throws ProjectError. */
export function directorNotes(path: string): string {
  const { root, plugins } = loadProjectPlugins(path);
  const owner = new Map<string, string>();
  for (const plugin of plugins) for (const c of pluginComponents(plugin.definition)) owner.set(c.type, plugin.name);
  const components = [...componentRegistry(plugins.map((p) => p.definition)).values()];

  const out: string[] = [`# Etoki project at ${root}`, ''];
  out.push('Script format: run `etoki schema` for the JSON Schema of a Script.', '');

  out.push('## Cue actions', '');
  out.push(`Core: ${CORE_ACTIONS.join(', ')}`);
  for (const plugin of plugins) for (const action of plugin.definition.actions ?? []) out.push(`${action} (Plugin ${plugin.name})`);
  out.push('', 'Which element supports which action depends on the Component; `etoki check` names the supported ones when a Cue uses another.', '');

  out.push(...VOICE_NOTES);

  out.push('## Components', '');
  for (const c of components) out.push(...component(c, owner.get(c.type)));

  const modelTypes = plugins.flatMap((p) => Object.entries(p.definition.models ?? {}).map(([type, m]) => ({ type: `${p.name}/${type}`, schema: m.schema })));
  out.push('## Model types', '');
  if (modelTypes.length === 0) out.push('None: Models are plain data (a `graph` instance takes `nodes` and `connections`).', '');
  for (const m of modelTypes) {
    out.push(`### ${m.type}`, '', `A Model file starts with \`type: ${m.type}\`; the rest must match:`, '', ...json(m.schema));
  }

  out.push('## Plugin Director notes', '');
  if (plugins.length === 0) out.push('This project lists no Plugins in etoki.yaml.', '');
  for (const plugin of plugins) {
    out.push(`<!-- Plugin ${plugin.name}: ${relative(root, plugin.notesFile)} -->`, '', plugin.notes.trim(), '');
  }
  return out.join('\n');
}

/** What the Director needs to know about the narration voice; the same for every project. */
const VOICE_NOTES = [
  '## Voice',
  '',
  'A project with a `voice` section in `etoki.yaml` is voiced: every Beat is spoken locally, and `render`, `check`, `snapshot` and `preview` use the voice. A project without it is silent, and nothing below applies.',
  '',
  '- Speech sets the length of a Beat. A Beat lasts its speech plus its hold, and `timing.wordsPerMinute` is ignored. Read the Beat lengths from `etoki check` or the word times from `timeline.json`, not from a guess.',
  '- After every edit to a narration, run `etoki check`. Speech runs longer or shorter than the reading-speed estimate, so a Cue can fall after its Beat ends. Shorten the narration or move the Cue.',
  '- The voice can say a word wrongly, such as an abbreviation. You write pronunciations in `etoki.yaml`, under `voice.pronounce`, mapping the word as written to what the voice says: plain words (`GPU: gee pee you`) or Kokoro phonemes between slashes. The caption keeps the written word. Never change the narration to fix a pronunciation.',
  '- You cannot hear the voice. Before you call a voiced explainer done, ask the author to listen to the narrated video. Ask them to name every word said wrongly and every Cue that lands early or late, then fix those in `etoki.yaml` or the Script.',
  '',
];

/** What a core Component's params schema cannot say on its own. */
const CORE_DETAILS: Record<string, () => string[]> = {
  footage: () => [
    'Shows a finished video, such as a recording or a cinematic render, fitted whole into its area. The file is an MP4 with H.264 video, its path relative to the Script. It stands at `start` until a Cue plays it.',
    'Name the moments the narration needs in `marks`, e.g. `marks: { lid-off: 4.2s }`. Cue `{<instance> play lid-off}` plays the video at normal speed from where it stands up to that Mark and freezes there; `{<instance> play}` plays to the end. It must freeze before the Beat ends (give the Beat a longer `hold` if `etoki check` says so), and it never goes back to an earlier Mark. `{<instance> dim}` fades the video itself, and `{<instance> appear}` brings it back.',
    'It is silent unless `sound: true`, which plays the video\'s own sound while the video plays, quietly under the voice. Leave it out unless the sound tells something, such as a click or a motor starting: you cannot hear it, so ask the author.',
    'To put a callout or another Component over the video, list it after the video in the stage; their areas may overlap.',
    '',
  ],
  graph: () => [
    'Draws a laid-out node-and-connection diagram, from its Model or from `params.nodes` and `params.connections`. Laid out with dagre, or in lanes when nodes have a `lane`: each lane a labelled band (rows when the graph runs right, columns when it runs down), in the order of `lanes` or of first use.',
    `Elements: each lane id, node id and connection id (default "from-to"). Lanes support: ${GRAPH_ACTIONS.lane.join(', ')}. Nodes support: ${GRAPH_ACTIONS.node.join(', ')}. Connections support: ${GRAPH_ACTIONS.connection.join(', ')}.`,
    '',
    'The graph (the Model, or nodes and connections in params):',
    '',
    ...json(GraphDataSchema),
  ],
  'latency-bar': () => [
    'Draws a measured span as named segments laid end to end, with its total in milliseconds, from its Model or from `params.segments`. Every segment is labelled with its name and milliseconds: inside it when they fit, else under the bar on a leader line.',
    `Cue \`{<instance> reveal 1.5s}\` grows the bar from empty (it is empty until revealed). Element: \`bar\` (${LATENCY_BAR_ACTIONS.bar.join(', ')}).`,
    '',
    'The segments (the Model, or `segments` in params):',
    '',
    ...json(LatencyBarDataSchema),
  ],
  timeline: () => [
    'Draws lanes of blocks over a clock (milliseconds) with a "now" line, from its Model.',
    'Cue `{<instance> play <from>..<to>}` (e.g. `{schedule play 0ms..16.7ms}`) moves the now line through that range of the clock; it lasts the range times the Model `timeScale`, or the duration written after the range.',
    `Elements: each lane id and block id (supporting ${TIMELINE_ACTIONS.lane.join(', ')}) and \`now\` (${TIMELINE_ACTIONS.now.join(', ')}).`,
    '',
    'The timeline (the Model):',
    '',
    ...json(TimelineDataSchema),
  ],
};

function component(c: Component<any>, plugin: string | undefined): string[] {
  const details = plugin === undefined ? (CORE_DETAILS[c.type]?.() ?? []) : [];
  return [`### ${c.type}`, '', `${plugin !== undefined ? `Plugin ${plugin}` : 'Core'}. The whole instance supports: ${c.actions.join(', ')}.`, '', ...details, 'params:', '', ...json(c.params)];
}

function json(schema: z.ZodType): string[] {
  let text: string;
  try {
    text = JSON.stringify(z.toJSONSchema(schema, { io: 'input', unrepresentable: 'any' }), null, 2);
  } catch {
    text = '{} (this schema cannot be shown as JSON Schema)';
  }
  return ['```json', text, '```', ''];
}
