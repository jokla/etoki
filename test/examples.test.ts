/** Every example in the repository still loads: its Script, Models, Style and Plugins, with the Models prepared and a stand-in for the voice. */
import { globSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { fakeVoiceEngine } from '../src/voice/fake.ts';
import { loadVoicedProject } from '../src/voice/project.ts';

const examples = join(import.meta.dirname, '../examples');
const scripts = globSync('**/scripts/*.yaml', { cwd: examples, exclude: (path) => /node_modules|\.etoki|^out$/.test(String(path)) }).sort();

describe('the examples', () => {
  it('are found', () => {
    expect(scripts).toContain(join('frame-scheduling', 'scripts', 'frame-scheduling.yaml'));
  });

  it.each(scripts)('%s loads without a problem', async (script) => {
    const { project } = await loadVoicedProject(join(examples, script), { openEngine: async () => fakeVoiceEngine() });
    expect(project.scene.timeline.chapters.length).toBeGreaterThan(0);
  }, 60_000);
});
