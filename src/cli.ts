/**
 * The `etoki` command. Bundled by scripts/build.mjs into dist/etoki.mjs so it runs on
 * plain Node 22+. Messages are written for people and the Director alike; any problem
 * exits non-zero.
 */
import { readFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { relative } from 'node:path';
import { parseArgs } from 'node:util';
import { BrowserError } from './browser.ts';
import { preparedLine } from './plugins/prepare.ts';
import { InitError, initProject, PLUGIN_FLAGS } from './project/init.ts';
import { projectSettings } from './project/load.ts';
import { directorNotes } from './project/notes.ts';
import { ProjectError } from './project/problems.ts';
import { modelSheet } from './project/sheet.ts';
import { directorFiles, installDirector } from './project/skill.ts';
import { styleSheet, stylesList } from './project/styles.ts';
import { ICONS_DIR, searchIcons } from './styles/find-icon.ts';
import { scriptJsonSchema } from './script/schema.ts';
import { startPreview } from './preview/server.ts';
import { parseOutputs, realTime, renderProject, renderSnapshots } from './render/render.ts';
import { GraphicsError } from './render/renderer.ts';
import { setUp } from './setup.ts';
import { checkSound } from './sound/check.ts';
import { SoundFilesError } from './sound/library.ts';
import { recordingsWanted } from './sound/project.ts';
import { scoreJsonSchema } from './sound/score.ts';
import { STYLE_NAMES } from './styles/look.ts';
import { VoiceModelError } from './voice/model.ts';
import { loadVoicedProject, localVoice, spokeLine } from './voice/project.ts';

const USAGE = `Usage:
  etoki init <folder> [--3d] [--flow] [--fun] [--no-voice] [--no-setup] [--packages <folder>]
  etoki setup
  etoki skill [--user]
  etoki check <script.yaml> [--sound]
  etoki render <script.yaml> [--out <folder>] [--no-captions] [--no-voice] [--only <outputs>] [--gpu]
  etoki snapshot <script.yaml> [name...] [--every-beat] [--out <folder>]
  etoki preview <script.yaml> [--port <number>]
  etoki schema [score]
  etoki notes <project folder | script.yaml>
  etoki parts <model.yaml> [--out <folder>]
  etoki styles [<script.yaml> [--beat <id>] [--out <folder>]]
  etoki icons [<word>...]

Commands:
  init     Create a project in a new folder: settings, a sample Script, Etoki at a fixed version and the Director for AI assistants. Then install it and do "setup".
           --3d adds the 3D Plugin, --flow the flow Plugin, --fun the fun sounds; --no-voice leaves the voice out; --no-setup downloads neither Chromium nor the voice; --packages installs from a folder with Etoki's package files instead of npm.
  setup    Download what is missing: Chromium (about 130 MB) and, in a project with a voice, the voice model (about 330 MB) and, for a Bed, the recorded instruments of its Score (none to 231 MB). Once per user; run again, it says that all is there.
  skill    Write the Director, the AI skill, into this project, or with --user into your home folder for every project. Run it again after updating Etoki.
  check    List every problem in the project (Script, Models, Cues, layout); exit non-zero if any. --sound also makes the project's sound and measures it.
  render   Check the project, then write the video, Chapter clips and posters, Presentation, Snapshots, subtitles and timeline.json into one folder per Script (default <project>/out/<script>). --only writes just the outputs named, comma-separated, from: video, clips, presentation, snapshots, vtt, timeline.
  --gpu    (render, snapshot) Draw on the graphics card, as "output: renderer: gpu" does. Faster, but the files are not the same bytes on another machine, and timeline.json records it. If no graphics card can be used it stops; it never falls back to software.
  snapshot Export only the Snapshots (SVG, PNG and Excalidraw), all or the named ones; --every-beat adds the settled frame of every Beat, named after the Beat.
  preview  Serve the Presentation at http://127.0.0.1:<port>/ and reload it when the Script, a Model or a Plugin is saved; problems are shown in the page and here.
  schema   Print the JSON Schema of a Script, or with "score" of a Score.
  notes    Print what a project offers a Script author: Cue actions, Components and their params, Model types and every Plugin's Director notes.
  parts    Write a sheet of a Model, pictures and a list of what is in it, into <project>/out/parts/<model>/, and print the list. The Model's Plugin makes it; its Director notes say what is on it. Cached like preparing.
  styles   List the Styles a project can have ("theme: { style: <name> }" in etoki.yaml). With a Script, draw one of its Beats in each, all on one picture, into <project>/out/styles/<script>/. Without --beat it takes the fullest.
  icons    Find icons by what they show or stand for: the project's own (icons/<name>.svg), Etoki's, and about 5,000 more from Tabler. Without words, list the first two.

Models that a Plugin prepares, such as ones that point at a CAD file:
  check, render, snapshot and preview prepare them first. The result is kept in <project>/.etoki/prepared/ until the Model, a file it points at or the Plugin changes.

Voice (when etoki.yaml has a voice section):
  check, render, snapshot and preview speak the narration first and use the voice's timings; check then lists each Beat's length.
  render --no-voice leaves the voice out of the video, clips and Presentation, but still prepares it (and may download the model): the voice's timings set the timeline.
  Speech is cached per Beat in <project>/.etoki/voice/. The Kokoro model is downloaded once (about 330 MB) into ~/.cache/etoki/voice/.
  ETOKI_VOICE_MODEL=<folder> uses the model files in that folder instead and never downloads (for offline machines).

Sound (when etoki.yaml has a sound section):
  The video, clips and Presentation have a Bed and Sound effects as it says. Recorded instruments are downloaded once per user into ~/.cache/etoki/sound/, each file checked.
  ETOKI_SOUND_FILES=<folder> uses the recordings in that folder instead and never downloads.`;

/**
 * Load a project; when it is voiced, prepare the voice first (speaking only what the cache
 * lacks) and say how many Beats were spoken. The same for Models that Plugins prepare. Download
 * notices go to stderr.
 */
async function loadWithVoice(scriptPath: string) {
  const started = performance.now();
  const loaded = await loadVoicedProject(scriptPath, localVoice((line) => console.error(line)));
  if (loaded.voice !== undefined) console.log(spokeLine(loaded.voice, performance.now() - started - (loaded.prepared?.prepared.reduce((ms, m) => ms + m.ms, 0) ?? 0)));
  if (loaded.prepared !== undefined) console.log(preparedLine(loaded.prepared));
  return loaded;
}

async function main(argv: string[]): Promise<number> {
  const [command, ...rest] = argv;
  if (command === undefined || command === '--help' || command === '-h') {
    console.log(USAGE);
    return command === undefined ? 1 : 0;
  }
  if (command === 'init') {
    const { values, positionals } = parseArgs({
      args: rest,
      allowPositionals: true,
      allowNegative: true,
      options: { '3d': { type: 'boolean', default: false }, flow: { type: 'boolean', default: false }, fun: { type: 'boolean', default: false }, voice: { type: 'boolean', default: true }, setup: { type: 'boolean', default: true }, packages: { type: 'string' } },
    });
    if (positionals.length !== 1) {
      console.error(`etoki init needs the name of one new folder.\n\n${USAGE}`);
      return 1;
    }
    const folder = positionals[0]!;
    initProject(folder, { plugins: PLUGIN_FLAGS.filter((flag) => values[flag]), voice: values.voice, setup: values.setup, ...(values.packages !== undefined ? { packages: values.packages } : {}), log: (line) => console.log(line) });
    console.log(`
Your project is ready. Next:
  cd ${/^[\w./-]+$/.test(folder) ? folder : JSON.stringify(folder)}
  ${values.setup ? '' : 'npx etoki setup\n  '}npx etoki render scripts/hello.yaml
Then open the folder in your AI assistant and ask, for example: "Make an explainer from docs/design.md".`);
    return 0;
  }
  if (command === 'setup') {
    if (rest.length > 0) {
      console.error(`etoki setup takes nothing else; run it in the project's folder.\n\n${USAGE}`);
      return 1;
    }
    const project = projectSettings(process.cwd());
    await setUp({ voice: project?.settings.voice?.name, recordings: project === undefined ? [] : recordingsWanted(project.root, project.settings), log: (line) => console.log(line) });
    if (project === undefined) console.log('No Etoki project here, so no voice model was looked for; run this in a project with a voice for that.');
    return 0;
  }
  if (command === 'skill') {
    const { values, positionals } = parseArgs({ args: rest, allowPositionals: true, options: { user: { type: 'boolean', default: false } } });
    if (positionals.length > 0) {
      console.error(`etoki skill takes only --user.\n\n${USAGE}`);
      return 1;
    }
    const base = values.user ? homedir() : projectSettings(process.cwd())?.root;
    if (base === undefined) throw new InitError('No Etoki project here (no etoki.yaml in this folder or above). Run this in a project, or add --user to have the Director in all of yours.');
    for (const file of installDirector(base, directorFiles())) console.log(`  wrote ${file}`);
    return 0;
  }
  if (command === 'check') {
    const { values, positionals } = parseArgs({ args: rest, allowPositionals: true, options: { sound: { type: 'boolean', default: false } } });
    if (positionals.length !== 1) {
      console.error(`etoki check needs exactly one Script file.\n\n${USAGE}`);
      return 1;
    }
    const { project, voice } = await loadWithVoice(positionals[0]!);
    const sound = values.sound ? await checkSound(project, voice, (line) => console.error(line)) : undefined;
    if (sound !== undefined && sound.problems.length > 0) throw new ProjectError(sound.problems);
    console.log(`No problems found in "${project.script.title}" (${project.timeline.chapters.length} Chapters, ${project.timeline.duration.toFixed(2)} s).`);
    for (const advice of [...project.advice, ...(sound?.advice ?? [])]) console.log(`Suggestion: ${advice}`);
    if (sound !== undefined) {
      console.log('Sound:');
      for (const line of sound.measured) console.log(`  ${line}`);
    }
    // With a voice, speech sets each Beat's length: listed so the Director can reason about pacing.
    if (voice !== undefined) {
      console.log(`Beat lengths, spoken with ${voice.settings.name}:`);
      for (const chapter of project.timeline.chapters) {
        for (const beat of chapter.beats) {
          console.log(`  ${chapter.id} / ${beat.id}: ${(beat.end - beat.start).toFixed(2)} s (spoken ${(beat.narrationEnd - beat.start).toFixed(2)} s)`);
        }
      }
    }
    return 0;
  }
  if (command === 'schema') {
    if (rest.length > 1 || (rest.length === 1 && rest[0] !== 'score')) {
      console.error(`etoki schema takes nothing, or "score".\n\n${USAGE}`);
      return 1;
    }
    console.log(JSON.stringify(rest[0] === 'score' ? scoreJsonSchema() : scriptJsonSchema(), null, 2));
    return 0;
  }
  if (command === 'notes') {
    if (rest.length !== 1 || rest[0]!.startsWith('-')) {
      console.error(`etoki notes needs the project folder or one of its Scripts.\n\n${USAGE}`);
      return 1;
    }
    console.log(directorNotes(rest[0]!));
    return 0;
  }
  if (command === 'parts') {
    const { values, positionals } = parseArgs({ args: rest, allowPositionals: true, options: { out: { type: 'string' } } });
    if (positionals.length !== 1) {
      console.error(`etoki parts needs exactly one Model file.\n\n${USAGE}`);
      return 1;
    }
    const sheet = await modelSheet(positionals[0]!, values.out);
    console.log(sheet.text);
    console.log(`\nSheet${sheet.cached ? ' (from the cache)' : ''}:`);
    for (const file of sheet.files) {
      const shown = relative(process.cwd(), file);
      console.log(`  wrote ${shown.startsWith('..') ? file : shown}`);
    }
    return 0;
  }
  if (command === 'styles') {
    const { values, positionals } = parseArgs({ args: rest, allowPositionals: true, options: { beat: { type: 'string' }, out: { type: 'string' } } });
    if (positionals.length > 1) {
      console.error(`etoki styles takes at most one Script file.\n\n${USAGE}`);
      return 1;
    }
    if (positionals.length === 0) {
      console.log(`${stylesList()}\n\nChoose one in etoki.yaml:\n  theme:\n    style: ${STYLE_NAMES[0]}\nTo see your own content in each: etoki styles <script.yaml>`);
      return 0;
    }
    const sheet = await styleSheet(positionals[0]!, localVoice((line) => console.error(line)), { ...(values.beat !== undefined ? { beat: values.beat } : {}), ...(values.out !== undefined ? { out: values.out } : {}) });
    console.log(`Beat "${sheet.beat}" in ${sheet.files.length - 1} Styles:`);
    for (const file of sheet.files) {
      const shown = relative(process.cwd(), file);
      console.log(`  wrote ${shown.startsWith('..') ? file : shown}`);
    }
    if (sheet.kept.length > 0) console.log(`etoki.yaml gives ${sheet.kept.map((key) => `theme.${key}`).join(', ')}, which comes before what a Style says; remove it to see and use the Styles' own.`);
    return 0;
  }
  if (command === 'icons') {
    if (rest.some((word) => word.startsWith('-'))) {
      console.error(`etoki icons takes only words.\n\n${USAGE}`);
      return 1;
    }
    const most = 40;
    const found = searchIcons(rest.flatMap((words) => words.split(/\s+/)).filter((word) => word !== ''), projectSettings(process.cwd())?.root);
    if (found.length === 0) {
      console.log(`No icon for "${rest.join(' ')}". Try another word for it, or draw one: ${ICONS_DIR}/<name>.svg, 24 by 24, lines 2 wide, paths only, no colours.`);
      return 1;
    }
    for (const [from, title] of [['project', `This project's (${ICONS_DIR}/)`], ['etoki', "Etoki's"], ['tabler', 'Tabler']] as const) {
      const names = found.slice(0, rest.length === 0 ? undefined : most).filter((icon) => icon.from === from).map((icon) => icon.name);
      if (names.length > 0) console.log(`${title}: ${names.join(', ')}`);
    }
    if (rest.length > 0 && found.length > most) console.log(`and ${found.length - most} more; add a word to narrow it down`);
    return 0;
  }
  if (command === 'preview') {
    const { values, positionals } = parseArgs({ args: rest, allowPositionals: true, options: { port: { type: 'string' } } });
    if (positionals.length !== 1) {
      console.error(`etoki preview needs exactly one Script file.\n\n${USAGE}`);
      return 1;
    }
    const preview = await startPreview(positionals[0]!, {
      pageScript: readFileSync(new URL('./presentation.js', import.meta.url), 'utf8'),
      soundPageScript: readFileSync(new URL('./presentation-sound.js', import.meta.url), 'utf8'),
      port: values.port === undefined ? 4173 : Number(values.port),
      log: (line) => console.error(line),
    });
    console.log(`Previewing at ${preview.url} (Ctrl+C to stop)`);
    await new Promise<void>((done) => process.once('SIGINT', done));
    await preview.close();
    return 0;
  }
  if (command !== 'render' && command !== 'snapshot') {
    console.error(`Unknown command "${command}".\n\n${USAGE}`);
    return 1;
  }

  const { values, positionals } = parseArgs({
    args: rest,
    allowPositionals: true,
    allowNegative: true,
    options: { out: { type: 'string' }, only: { type: 'string' }, captions: { type: 'boolean', default: true }, voice: { type: 'boolean', default: true }, 'every-beat': { type: 'boolean', default: false }, gpu: { type: 'boolean', default: false } },
  });
  if (command === 'snapshot') {
    if (positionals.length < 1) {
      console.error(`etoki snapshot needs a Script file.\n\n${USAGE}`);
      return 1;
    }
    const [scriptFile, ...names] = positionals;
    const { project } = await loadWithVoice(scriptFile!);
    const report = await renderSnapshots(project, { ...(values.out !== undefined ? { outDir: values.out } : {}), names, everyBeat: values['every-beat'], ...(values.gpu ? { renderer: 'gpu' as const } : {}) });
    console.log(`Exported ${report.names.length} Snapshot${report.names.length === 1 ? '' : 's'} of "${project.script.title}" in ${(report.renderMs / 1000).toFixed(2)} s`);
    for (const file of report.files) {
      const shown = relative(process.cwd(), file);
      console.log(`  wrote ${shown.startsWith('..') ? file : shown}`);
    }
    return 0;
  }
  if (positionals.length !== 1) {
    console.error(`etoki render needs exactly one Script file.\n\n${USAGE}`);
    return 1;
  }

  // An unknown output name is reported before any work, so nothing is written.
  const only = values.only === undefined ? undefined : parseOutputs(values.only);
  const { project, voice } = await loadWithVoice(positionals[0]!);
  // What was drawn counts for the video's speed; the other outputs are timed as a whole, writing included.
  const started = performance.now();
  const report = await renderProject(project, {
    ...(values.out !== undefined ? { outDir: values.out } : {}),
    captions: values.captions,
    log: (line) => console.error(line),
    voiceTrack: values.voice,
    ...(values.gpu ? { renderer: 'gpu' as const } : {}),
    ...(only !== undefined ? { only } : {}),
    ...(voice !== undefined ? { voice } : {}),
  });
  const { width, height, fps } = project.settings.output;
  if (report.video !== undefined) {
    const speed = report.video.duration / (report.video.renderMs / 1000);
    console.log(
      `Rendered "${project.script.title}": ${report.video.frames} frames, ${report.video.duration.toFixed(2)} s at ${width}×${height}, ${fps} fps, in ${(report.video.renderMs / 1000).toFixed(2)} s (${realTime(speed)}× real time)`,
    );
  } else {
    console.log(`Rendered ${only?.join(', ') ?? 'outputs'} of "${project.script.title}" in ${((performance.now() - started) / 1000).toFixed(2)} s`);
  }
  for (const file of report.files) {
    const shown = relative(process.cwd(), file);
    console.log(`  wrote ${shown.startsWith('..') ? file : shown}`);
  }
  for (const warning of report.warnings) console.error(`Warning: ${warning}`);
  return 0;
}

main(process.argv.slice(2)).then(
  (code) => {
    process.exitCode = code;
  },
  (error: unknown) => {
    if (error instanceof ProjectError || error instanceof InitError || error instanceof BrowserError || error instanceof VoiceModelError || error instanceof SoundFilesError || error instanceof GraphicsError) {
      console.error(error.message);
    } else if (error instanceof Error && error.name === 'TypeError' && 'code' in error && String(error.code).startsWith('ERR_PARSE_ARGS')) {
      console.error(`${error.message}\n\n${USAGE}`);
    } else {
      console.error(error instanceof Error ? (error.stack ?? error.message) : String(error));
    }
    process.exitCode = 1;
  },
);
