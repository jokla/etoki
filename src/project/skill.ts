/** Putting the Director, an Agent Skill, where AI assistants find it. */
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { InitError } from './init.ts';

/** Claude Code reads the first; Copilot, Codex, Cursor, Gemini CLI and others the second. In a project and in the user's home alike. */
export const SKILL_FOLDERS = ['.claude/skills/director', '.agents/skills/director'] as const;

/** The Director's files, which the build copies next to the CLI, by path within the skill. */
export function directorFiles(folder = fileURLToPath(new URL('./skill/director', import.meta.url))): Record<string, string> {
  const files = readdirSync(folder, { recursive: true, withFileTypes: true }).filter((f) => f.isFile());
  return Object.fromEntries(
    files.map((f) => {
      const file = join(f.parentPath, f.name);
      return [file.slice(folder.length + 1).split(sep).join('/'), readFileSync(file, 'utf8')];
    }),
  );
}

/** Write the Director under `base` (a project or a home folder), over an older copy of it. Returns the files written. */
export function installDirector(base: string, files: Readonly<Record<string, string>>): string[] {
  // "director" is a word others may use too: a skill that is not Etoki's is left alone.
  for (const folder of SKILL_FOLDERS) {
    const skill = join(base, folder, 'SKILL.md');
    if (existsSync(skill) && !readFileSync(skill, 'utf8').includes('Etoki')) {
      throw new InitError(`${skill} is another skill named "director", so nothing was written; rename its folder first, then run this again.`);
    }
  }
  return SKILL_FOLDERS.flatMap((folder) =>
    Object.entries(files).map(([name, content]) => {
      const file = join(base, folder, name);
      mkdirSync(dirname(file), { recursive: true });
      writeFileSync(file, content);
      return file;
    }),
  );
}
