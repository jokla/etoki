/** Assemblies written as code, without drawing them (seam A): their Parts, the cache, and what a mistake in the file says. */
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
import type { PreparedPart } from '../plugins/3d/src/model.ts';
import { loadVoicedProject } from '../src/voice/project.ts';
import { assemblyProject, type AssemblyProject } from './support/assembly.ts';
import { TOWER } from './support/code.ts';

const work = mkdtempSync(join(tmpdir(), 'etoki-assembly-code-test-'));
afterAll(() => rmSync(work, { recursive: true, force: true }));
let made = 0;

const load = (script: string) => loadVoicedProject(script, { openEngine: async () => expect.fail('opened a voice engine') });

/** A project whose product is this code. */
function project(code: string, more: AssemblyProject = {}) {
  const root = join(work, String(made++));
  const script = assemblyProject(root, { shapes: Buffer.from(code), file: 'device.ts', ...more });
  return { root, script, file: join(root, 'assets/device.ts'), edit: (text: string) => writeFileSync(join(root, 'assets/device.ts'), text) };
}

const problemsOf = (script: string) => load(script).then(() => [], (error: { problems?: string[] }) => error.problems ?? [String(error)]);

describe('Parts written as code', () => {
  it('are the Parts the file names, z up, in one Assembly', async () => {
    const { project: loaded } = await load(project(TOWER).script);
    const { parts } = loaded.scene.models.device as { parts: PreparedPart[] };
    expect(parts.map((p) => p.name)).toEqual(['base', 'tower-post']);
    const [base, post] = parts as [PreparedPart, PreparedPart];
    // 30 × 10 × 40 mm: the longest side, the height, is 1.
    expect(post.box.max[1] - base.box.min[1]).toBeCloseTo(1, 5);
    expect(post.box.max[0] - base.box.min[0]).toBeCloseTo(0.75, 2);
  }, 60_000);
});

describe('the cache', () => {
  const counts = async (script: string) => {
    const { prepared } = await load(script);
    return [prepared!.prepared.length, prepared!.cached];
  };

  it('prepares again when the file or any file it imports changes, even a long way down, and when the Script changes, it does not', async () => {
    const { root, script, file, edit } = project(`import { tower } from './parts/tower.ts';\nexport default () => tower();\n`);
    mkdirSync(join(root, 'assets/parts'), { recursive: true });
    const helper = (height: number) => `import { makeBox } from 'replicad';\nimport { size } from './size.ts';\nexport const tower = () => [{ name: 'post', colour: '#00a000', shape: makeBox([0, 0, 0], [size, size, ${height}]) }];\n`;
    writeFileSync(join(root, 'assets/parts/tower.ts'), helper(40));
    writeFileSync(join(root, 'assets/parts/size.ts'), 'export const size = 10;\n');
    expect(await counts(script)).toEqual([1, 0]);
    expect(await counts(script)).toEqual([0, 1]);

    writeFileSync(script, readFileSync(script, 'utf8').replace('Look at this.', 'Look at that.'));
    expect(await counts(script)).toEqual([0, 1]);

    writeFileSync(join(root, 'assets/parts/size.ts'), 'export const size = 12;\n');
    expect(await counts(script)).toEqual([1, 0]);
    writeFileSync(join(root, 'assets/parts/tower.ts'), helper(41));
    expect(await counts(script)).toEqual([1, 0]);
    edit(readFileSync(file, 'utf8') + '// a comment\n');
    expect(await counts(script)).toEqual([1, 0]);
    expect(await counts(script)).toEqual([0, 1]);
  }, 60_000);
});

describe('a mistake in the file', () => {
  const lines = (...text: string[]) => text.join('\n') + '\n';
  const said = (code: string, more?: (root: string) => void) => {
    const { root, script } = project(code);
    more?.(root);
    return problemsOf(script);
  };

  it('that is a syntax error names the file, the line and the column, as written', async () => {
    const code = lines("import { makeBox } from 'replicad';", '', 'export default () => [', "  { name: 'a', shape: makeBox([0, 0, 0], [1, 1, 1]) ,, },", '];');
    expect(await said(code)).toEqual([expect.stringMatching(/^models\/device\.yaml: \.\.\/assets\/device\.ts:4:\d+: /)]);
  });

  it('that throws names the line where it was thrown, in the file itself', async () => {
    const code = lines("import { makeBox } from 'replicad';", '', 'const sizes = [1, 2];', 'export default () => {', "  if (sizes.length > 1) throw new Error('two sizes');", '  return [];', '};');
    expect(await said(code)).toEqual(['models/device.yaml: ../assets/device.ts:5:31: two sizes']);
  });

  it('that throws a TypeError says which kind, and where', async () => {
    const code = lines('export default () => {', '  const missing = undefined as unknown as { size: number };', '  return missing.size;', '};');
    expect(await said(code)).toEqual([expect.stringMatching(/^models\/device\.yaml: \.\.\/assets\/device\.ts:3:\d+: TypeError: /)]);
  });

  it('in a file it imports names that file, not the one that imports it', async () => {
    const code = lines("import { tower } from './tower.ts';", 'export default () => tower();');
    const broken = await said(code, (root) => writeFileSync(join(root, 'assets/tower.ts'), lines('export const tower = () => {', "  throw new Error('no tower');", '};')));
    expect(broken).toEqual(['models/device.yaml: tower.ts:2:9: no tower']);
  });

  it('in an import that is not there names the line that asks for it', async () => {
    const code = lines("import { makeBox } from 'replicad';", "import { nothing } from './nothing.ts';", 'export default () => [nothing];');
    expect(await said(code)).toEqual([expect.stringMatching(/^models\/device\.yaml: \.\.\/assets\/device\.ts:2:\d+: Could not resolve/)]);
  });

  it('that is not what the Plugin asks for says what it asks for', async () => {
    expect(await said('export const parts = [];\n')).toEqual([expect.stringMatching(/device\.ts: it must default-export a function that returns the Parts/)]);
    expect(await said('export default () => [];\n')).toEqual([expect.stringMatching(/device\.ts: the function must return a list of Parts, at least one/)]);
    const code = lines("import { makeBox } from 'replicad';", 'const shape = makeBox([0, 0, 0], [1, 1, 1]);', 'export default () => [{ name: "a", shape, colour: "red" }, { name: "a", shape }, { shape: 1 }, { name: "b", shape: 3 }];');
    expect(await said(code)).toEqual([
      'models/device.yaml: ../assets/device.ts: Part 1 ("a"): the colour must be written like "#c0392b"',
      'models/device.yaml: ../assets/device.ts: Part 2 ("a"): the name is used twice',
      'models/device.yaml: ../assets/device.ts: Part 3 needs a name',
      'models/device.yaml: ../assets/device.ts: Part 3 needs a shape built with replicad, such as makeBox(...)',
      'models/device.yaml: ../assets/device.ts: Part 4 ("b") needs a shape built with replicad, such as makeBox(...)',
    ]);
  });
});
