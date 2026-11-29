/**
 * The `etoki` command. Bundled by scripts/build.mjs into dist/etoki.mjs so it runs on
 * plain Node 22+. Messages are written for people and the Director alike; any problem
 * exits non-zero.
 */
import { relative } from 'node:path';
import { parseArgs } from 'node:util';
import { loadProject } from './project/load.ts';
import { ProjectError } from './project/problems.ts';
import { renderProject, renderSnapshots } from './render/render.ts';

const USAGE = `Usage:
  etoki render <script.yaml> [--out <folder>] [--no-captions]
  etoki snapshot <script.yaml> [name...] [--out <folder>]

Commands:
  render   Write the video, Chapter clips and posters, subtitles and timeline.json into one folder per Script (default <project>/out/<script>).`;

async function main(argv: string[]): Promise<number> {
  const [command, ...rest] = argv;
  if (command === undefined || command === '--help' || command === '-h') {
    console.log(USAGE);
    return command === undefined ? 1 : 0;
  }
  if (command !== 'render' && command !== 'snapshot') {
    console.error(`Unknown command "${command}".\n\n${USAGE}`);
    return 1;
  }

  const { values, positionals } = parseArgs({
    args: rest,
    allowPositionals: true,
    allowNegative: true,
    options: { out: { type: 'string' }, captions: { type: 'boolean', default: true } },
  });
  if (command === 'snapshot') {
    if (positionals.length < 1) {
      console.error(`etoki snapshot needs a Script file.\n\n${USAGE}`);
      return 1;
    }
    const [scriptFile, ...names] = positionals;
    const project = loadProject(scriptFile!);
    const report = await renderSnapshots(project, { ...(values.out !== undefined ? { outDir: values.out } : {}), names });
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

  const project = loadProject(positionals[0]!);
  const report = await renderProject(project, { ...(values.out !== undefined ? { outDir: values.out } : {}), captions: values.captions });
  const { width, height, fps } = project.settings.output;
  const speed = report.duration / (report.renderMs / 1000);
  console.log(
    `Rendered "${project.script.title}": ${report.frames} frames, ${report.duration.toFixed(2)} s at ${width}×${height}, ${fps} fps, in ${(report.renderMs / 1000).toFixed(2)} s (${speed.toFixed(1)}× real time)`,
  );
  for (const file of report.files) {
    const shown = relative(process.cwd(), file);
    console.log(`  wrote ${shown.startsWith('..') ? file : shown}`);
  }
  return 0;
}

main(process.argv.slice(2)).then(
  (code) => {
    process.exitCode = code;
  },
  (error: unknown) => {
    if (error instanceof ProjectError) {
      console.error(error.message);
    } else if (error instanceof Error && error.name === 'TypeError' && 'code' in error && String(error.code).startsWith('ERR_PARSE_ARGS')) {
      console.error(`${error.message}\n\n${USAGE}`);
    } else {
      console.error(error instanceof Error ? (error.stack ?? error.message) : String(error));
    }
    process.exitCode = 1;
  },
);
