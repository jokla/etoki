import { parse as parseYaml, YAMLParseError } from 'yaml';
import { z } from 'zod';
import { ScriptSchema, type Script } from './schema.ts';

/** A problem in a Script, worded so a person or the Director can fix it directly. */
export class ScriptError extends Error {
  readonly problems: string[];
  constructor(source: string, problems: string[]) {
    super(`${source} has ${problems.length} problem${problems.length === 1 ? '' : 's'}:\n${problems.map((p) => `  - ${p}`).join('\n')}`);
    this.name = 'ScriptError';
    this.problems = problems;
  }
}

/** Parse and validate a Script from YAML text. Throws ScriptError listing every problem found. */
export function loadScript(yamlText: string, source = 'Script'): Script {
  let data: unknown;
  try {
    data = parseYaml(yamlText);
  } catch (error) {
    if (error instanceof YAMLParseError) {
      throw new ScriptError(source, [`YAML syntax: ${error.message}`]);
    }
    throw error;
  }
  const result = ScriptSchema.safeParse(data);
  if (!result.success) {
    throw new ScriptError(source, result.error.issues.map(formatIssue));
  }
  return result.data;
}

function formatIssue(issue: z.core.$ZodIssue): string {
  const where = issue.path.length > 0 ? issue.path.map(String).join('.') : '(top level)';
  return `${where}: ${issue.message}`;
}
