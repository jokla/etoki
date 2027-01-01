/**
 * `etoki notes`: everything the Director needs to know about a project before writing a
 * Script, as Markdown: the Cue actions, every Component with its params schema, every
 * Model type with its schema, and each Plugin's Director notes, verbatim.
 */
import { relative } from 'node:path';
import { z } from 'zod';
import type { Component } from '../components/component.ts';
import { CHART_ACTIONS } from '../components/chart.ts';
import { CODE_ACTIONS } from '../components/code.ts';
import { GRAPH_ACTIONS, GraphDataSchema } from '../components/graph.ts';
import { LATENCY_BAR_ACTIONS, LatencyBarDataSchema } from '../components/latency-bar.ts';
import { TIMELINE_ACTIONS, TimelineDataSchema } from '../components/timeline.ts';
import type { LoadedPlugin } from '../plugins/load.ts';
import { componentRegistry, pluginComponents } from '../plugins/plugin.ts';
import { CORE_ACTIONS } from '../stage/state.ts';
import { ICONS_DIR, ownIcons } from '../styles/find-icon.ts';
import { INFOGRAPHIC_ACTIONS } from '../components/infographic.ts';
import { ICON_NAMES } from '../styles/icon-names.ts';
import { loadProjectPlugins, projectSettings } from './load.ts';
import { SOUND_EFFECTS } from '../sound/names.ts';
import { pluginMusic, soundBook } from '../sound/own.ts';
import { starterScores } from '../sound/score.ts';
import { stylesList } from './styles.ts';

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
  out.push(...CLEARING_NOTES);

  out.push(...VOICE_NOTES);
  out.push(...styleNotes(root));
  out.push(...soundNotes(root, plugins));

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

/** How to go from one picture to the next with one Cue. */
const CLEARING_NOTES = [
  '`all` is the whole stage: `{all focus}` sends the camera home, and `{all hide}` clears the stage for what comes next.',
  '',
  '- `{all hide}` takes away every instance that is seen or on its way in, except those with an `appear` on the same word. An element\'s `appear` counts for its instance. So `{all hide} {after appear}` puts one picture in the place of another, between Chapters or within one.',
  '- To keep an instance, such as a logo, write its `appear` on the same word too: `{logo appear}`. For a diagram that is built only in part, take the `appear` of an element that is already there: the instance\'s own brings all of its elements.',
  '- The old picture goes first, in 0.25 s or the duration you write, e.g. `{all hide 0.5s}`. What appears on that word waits until it is gone, with every other Cue at it, and then builds itself up as usual in its Style.',
  '- `{all hide 0s}` is a cut: what appears with it is there at once, whole.',
  '- Elements keep their states, as with `hide` on one instance: an instance that comes back is as it was.',
  '',
];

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

/** What Cues and `etoki.yaml` can name for the project's sound: nothing for a project that has none and brings none. */
function soundNotes(root: string, plugins: readonly LoadedPlugin[]): string[] {
  const settings = projectSettings(root)?.settings.sound;
  const { files, names } = soundBook(root, plugins, settings, []);
  const own = [...names].filter((name) => !(SOUND_EFFECTS as readonly string[]).includes(name));
  const music = (ending: 'yaml' | 'wav') => plugins.flatMap((p) => pluginMusic(p, ending).map((name) => `${p.name}/${name}`));
  const [scores, finished] = [music('yaml'), music('wav')];
  if (settings === undefined && own.length + scores.length + finished.length === 0) return [];
  const replaced = SOUND_EFFECTS.filter((name) => files.has(name)).map((name) => `\`${name}\` (${files.get(name)!.shown})`);
  return [
    '## Sound',
    '',
    settings === undefined ? 'Off: `etoki.yaml` has no `sound`, so none of this is heard.' : 'On: `etoki.yaml` has `sound`. Read the guide to composing before you change anything about it.',
    '',
    `Sound effects of Etoki, as in \`{sound success}\`: ${SOUND_EFFECTS.join(', ')}. A length, as in \`{sound rain 4s}\`, plays only so much of a long one.`,
    ...(own.length > 0 ? [`Of this project and its Plugins, as in \`{sound ${own[0]}}\`: ${own.join(', ')}.`] : []),
    ...(replaced.length > 0 ? [`Another sound is heard here for: ${replaced.join(', ')}. Write the Cue as usual.`] : []),
    `Scores of Etoki, for \`sound.bed.score\`: ${starterScores().join(', ')}.`,
    ...(scores.length > 0 ? [`Scores of Plugins, for \`sound.bed.score\`: ${scores.join(', ')}.`] : []),
    ...(finished.length > 0 ? [`Finished music of Plugins, for \`sound.bed.file\`: ${finished.join(', ')}.`] : []),
    '',
  ];
}

/** The project's Style, and the names of its icons. */
function styleNotes(root: string): string[] {
  const style = projectSettings(root)?.settings.theme.style;
  const own = ownIcons(root);
  return [
    '## Style and icons',
    '',
    style !== undefined
      ? `This project's Style is \`${style}\`. It decides all colours, fonts, shapes and how things arrive, the same in every Script, so say only what things are (icon, tone) and never how they look.`
      : 'This project has no Style yet: it is drawn in the plain colours of `theme`. Before the first explainer, ask the author once which Style the project gets, and set `theme.style` in `etoki.yaml`. `etoki styles <script.yaml>` draws one of its Beats in each, on one picture to show them.',
    '',
    'The Styles:',
    '',
    '```',
    stylesList(),
    '```',
    '',
    'A project can have its own: a file such as `styles/brand.yaml` that starts with `extends: <name>` and changes `paper`, `ink`, `accent`, `tones` (five colours) or `fonts`. Name it in `theme.style`.',
    '',
    `Icons this project has drawn (\`${ICONS_DIR}/\`): ${own.length > 0 ? own.join(', ') : 'none yet'}.`,
    '',
    `Icons that come with Etoki: ${Object.keys(ICON_NAMES).sort().join(', ')}.`,
    '',
    `- Use the same icon and tone for the same thing in every Script of the project.`,
    `- Look for others with \`etoki icons <word>\`, which also finds the names of about 5,000 more (\`tabler:<name>\`).`,
    `- Only when nothing fits, draw one: \`${ICONS_DIR}/<name>.svg\`, with viewBox "0 0 24 24", fill="none", stroke="currentColor", stroke-width="2", and only <path> in it. It is then there for every later Script, in every Style.`,
    '- A tone is a colour by number, 1 to 5, which the Style decides. Without one, things get them in turn. Give one where a colour means something, such as everything on the device being 2.',
    '',
  ];
}

/** What a core Component's params schema cannot say on its own. */
const CORE_DETAILS: Record<string, () => string[]> = {
  code: () => [
    'Shows real source files on disk in embedded JetBrains Mono with syntax colours derived from the active Style (contrast-clamped for legibility on both light and dark Styles). Use `file` for a single file, or `versions` (an ordered map of named files) to transition between versions.',
    'Use optional `range` to slice an excerpt from a larger file. Name lines under `lines` to expose them as Elements: exact substring match (survives edits without touching the file), 1-based line number (`12`) or range (`"12..15"`), `{ from, to }` endpoints, or optional stripped in-file comment anchors (`@anchor` matching `// etoki:anchor`, `# etoki:anchor`, or `etoki:start anchor`..`etoki:end anchor`).',
    `Cue \`{<instance> show <version> <duration>}\` transitions between named \`versions\`: unchanged lines slide to their new positions while removed lines fade out and added lines fade in. Settled frames contain only the active version. Elements: each named line id (${CODE_ACTIONS.line.join(', ')}).`,
    '',
  ],
  footage: () => [
    'Shows a finished video, such as a recording or a cinematic render, fitted whole into its area. The file is an MP4 with H.264 video, its path relative to the Script. It stands at `start` until a Cue plays it.',
    'Name the moments the narration needs in `marks`, e.g. `marks: { lid-off: 4.2s }`. Cue `{<instance> play lid-off}` plays the video at normal speed from where it stands up to that Mark and freezes there; `{<instance> play}` plays to the end. It must freeze before the Beat ends (give the Beat a longer `hold` if `etoki check` says so), and it never goes back to an earlier Mark. `{<instance> dim}` fades the video itself, and `{<instance> appear}` brings it back.',
    'It is silent unless it has `sound: true`, which plays the video\'s own sound while the video plays, quietly under the voice, or `sound: alone`, which plays it at its full level where nobody speaks: the Bed fades out before it and comes back after. You cannot hear it: when the file has sound, ask the author once whether it stays silent (the default, right for most screen recordings), is heard with the voice (a click, a motor), or alone (somebody speaks in it, or it has music).',
    'To put a callout or another Component over the video, list it after the video in the stage; their areas may overlap.',
    '',
  ],
  graph: () => [
    'Draws a laid-out node-and-connection diagram, from its Model or from `params.nodes` and `params.connections`. Laid out with dagre, or in lanes when nodes have a `lane`: each lane a labelled band (rows when the graph runs right, columns when it runs down), in the order of `lanes` or of first use.',
    `Elements: each lane id, node id and connection id (default "from-to"). Lanes support: ${GRAPH_ACTIONS.lane.join(', ')}. Nodes support: ${GRAPH_ACTIONS.node.join(', ')}. Connections support: ${GRAPH_ACTIONS.connection.join(', ')}.`,
    'With an `icon` on its nodes, a graph is drawn large, as pictures joined by lines, and fills its area: prefer this for the few things an explainer is about (up to about eight), and boxes for detail. In lanes, a node\'s icon goes into its box.',
    'To let a diagram change, from before to after say, give it Versions: `versions: [before, after]`. The first one is shown at the start. `in: before` (or a list) on a node or connection says which Versions it is in, all of them by default, and `label`, `note`, `icon`, `tone`, `lane` and a connection\'s `label` take one value for each: `tone: { before: 4, after: 2 }`. Write a thing that stays once, so that it is seen to stay.',
    'Cue `{<instance> show after}` goes to another Version, forwards or back, in 1.8 s or the duration given, in three steps that overlap a little: what leaves fades out, then what stays glides to its new place, then what is new fades in, without an `appear` of its own. What is new is seen only towards the end, so name it a moment after the Cue. To leave out something new, `hide` it on the same word. Each Version is laid out by itself, all at one scale.',
    'Before a `show`, send the camera home, and end a `dim` that keeps something clear that leaves. A `show` has to end before its Beat settles and before the next one starts. A Cue at a node or connection has to come while a Version that has it is shown; `etoki check` names the others.',
    '',
    'The graph (the Model, or nodes and connections in params):',
    '',
    ...json(GraphDataSchema),
  ],
  chart: () => [
    'Draws amounts to scale. Use it to compare amounts, or to show one changing or developing; use `infographic` for a few numbers to remember, and `latency-bar` for one span made of steps.',
    'Layouts: `bars`, one for each of up to 12 `items`, with its number; `gauge`, a track as long as `total`, filled by up to 5 `items` one after the other; `lines`, one for each of up to 5 `series`. Bars and gauges start at zero, so their values are never negative.',
    'With `series` (up to 5), each item of `bars` has `values` by the id of the series instead of one `value`: side by side (up to 16 bars in all), or on top of each other with `stacked: true` and their sum written out. A part of a stack too thin for its number has none.',
    'A line in `lines` is either measured or made up, and all lines of one chart are the same:',
    '- `points`, when you have data: `points: [[1, 2.1], [2, 1.8]]`, each `[x, y]`, from left to right. They stand on axes with numbers, joined by straight lines. The axis starts at zero where that is near and elsewhere where it is not; `min: 0` has it start there. Values may be negative. To let the line change, write one list for each Version, `points: { before: [...], after: [...] }`, with the same x values in all.',
    '- `shape`, for an illustration without data, such as "it wobbles, then settles". Such a chart carries no numbers anywhere, so `prefix`, `suffix` and `decimals` are errors, and so is a number in its title, labels or axis names. Never use one for something that was measured. `wave` swings about its `level` with a `height`, `cycles` (0 to 20), `damping` (0 to 20: 3 settles by the end) and `noise` (0 to 1); `rise` and `fall` go from `from` to `to` with a `steepness` (0 straight, 8 a bend, 50 a sudden step). Each of these numbers can have Versions.',
    '- A noisy wave that settles: `{ id: calm, label: Rounds, shape: wave, level: { before: 2.4, after: 1.4 }, damping: { before: 0, after: 4 }, noise: 0.4 }` and `{calm show after 2s}`. A level that collapses: `{ id: trust, label: Trust, shape: fall, to: { before: 1, after: 0.1 }, steepness: 20 }`.',
    '- `x` and `y` name the axes in a few words. Each line is named at its end, or in a key where there is no room.',
    '`limits` (up to 3) are named values drawn across bars or lines. The scale covers every Version and limit and never moves; `max`, and `min` for `lines`, can only widen it.',
    `Elements: each item id, or in a chart with \`series\` each series id (a line, or all bars of that series, not a single one) (${CHART_ACTIONS.value.join(', ')}); each limit id (${CHART_ACTIONS.limit.join(', ')}).`,
    'To let amounts change, give them Versions: `value: { together: 28, staggered: 14 }`. The first one written is shown at the start. Cue `{load show staggered 1.2s}` moves the whole chart to another (1.2 s is the default), `{frame-0 show staggered}` one bar. All values have the same Versions, or one number that stays. Once a value has left its first Version, a dashed outline, or the old line drawn faintly, shows where it started, so the Snapshot tells the change; a bar or fill that started at zero leaves no outline. `trace: false` leaves it out.',
    'Cues `{frame-0 appear} {frame-0 reveal}` on the same word let a bar or fill grow from zero, or draw a line from left to right, `{load appear} {load reveal}` the whole chart; `appear` alone shows it finished. In a stack or a gauge, what has not appeared takes no room yet.',
    'A `show` or `reveal` has to end before its Beat settles, and before the next one on the same value starts.',
    'The data comes from these params, or, with the same fields, from a Model; then only `title` and `trace` may stand here too. A Plugin can compute it and draw it with `chart`.',
    '',
  ],
  infographic: () => [
    'Says a few things with an icon, a few words and a sentence each. It lays itself out; give it the whole stage, or a half beside something else.',
    'Layouts: `steps` (up to 6 in a row, joined: how something happens), `cards` (up to 9 in a grid: things of one kind), `list` (up to 6, one under the other: for a half of the stage), `figures` (up to 5 large numbers, each a `value`), `compare` (`left` and `right`, each item on a `side`), `switches` (up to 6 that are on or off, one under the other: for a half of the stage).',
    `Elements: each item id (${INFOGRAPHIC_ACTIONS.item.join(', ')}; in \`figures\` also show and reveal, in \`switches\` also show). Let items appear as the narration names them.`,
    'A `value` in `figures` is a number, with what goes around it in `prefix` and `suffix` exactly as it should be written (`" ms"`, `"%"`), or a text such as `23 ms`, which stands still. Digits after the point are those of the most precise number unless `decimals` says otherwise, and thousands get a comma.',
    'To let a figure change, give it Versions: `value: { before: 2.08, after: 1.32 }`. The first one written is shown at the start. Cue `{rounds show after 1.2s}` counts to another (1.2 s is the default); aimed at the instance, it moves every figure at once. All figures of an instance have the same Versions, or one number that stays. Once a figure has left its first Version, a small "from 2.08" stands under it, so the Snapshot tells the change; `trace: false` on the instance leaves it out.',
    'Cues `{rounds appear} {rounds reveal}` on the same word count a figure up from zero, in 1.2 s or the duration given; `appear` alone shows it finished.',
    'In `switches`, an item is off unless it says `on: true`. Cues `{cap show on}` and `{cap show off}` flip it. A switch and the metric it changes are two Cues on the same word.',
    'A `show` or `reveal` has to end before its Beat settles, and before the next one on the same value starts; `etoki check` says how much `hold` is missing.',
    'Keep a `label` to a few words and a `text` to one short sentence: the narration says the rest. Text gets smaller where there is much of it, and `etoki check` says when it no longer fits.',
    '',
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
