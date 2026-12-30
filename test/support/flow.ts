/** Small projects that show a flow, for the tests of the flow Plugin. */
import { join } from 'node:path';
import { writeProject } from './project.ts';

export const pluginFlow = join(import.meta.dirname, '../../plugins/flow');

export interface FlowProject {
  /** The Model file, without its type. */
  model: string;
  /** The Beats, as YAML list items; default one that runs to the end. */
  beats?: string[];
  /** One of Etoki's Styles; none when absent. */
  style?: string;
  visible?: boolean;
  params?: string;
  /** The instance's `area`. */
  area?: string;
}

/** Write a project that shows the flow as `line`. Returns the Script. */
export const flowProject = (root: string, { model, beats = ['{ id: run, duration: 12s, say: "It {line play end 10s} runs." }'], style, visible = true, params = '{}', area }: FlowProject): string =>
  writeProject(root, {
    settings: `plugins: [${JSON.stringify(pluginFlow)}]${style === undefined ? '' : `\ntheme: { style: ${style} }`}`,
    files: { 'models/flow.yaml': `type: flow/flow\n${model}` },
    script: `etoki: 1\ntitle: A flow\nmodels: { flow: ../models/flow.yaml }\nstage:\n  - { id: line, component: flow/line, model: flow, visible: ${visible}, params: ${params}${area === undefined ? '' : `, area: ${area}`} }\nchapters:\n  - id: only\n    beats:\n${beats.map((beat) => `      - ${beat}\n`).join('')}`,
  });
