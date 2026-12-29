/**
 * Zero-dependency, deterministic syntax tokenizer and Style-derived contrast-clamped palette
 * for the core `code` Component. Tokenizes full files line-by-line so multi-line comment state
 * is preserved across excerpt slices, and guarantees every line round-trips identically:
 * `tokens.map((t) => t.text).join('') === line`.
 */
import { mixColour } from '../display/list.ts';
import { readable } from '../styles/colour.ts';
import { toneOf, type Look } from '../styles/look.ts';

export type TokenKind = 'plain' | 'comment' | 'keyword' | 'string' | 'number' | 'type' | 'fn';

export interface Token {
  kind: TokenKind;
  text: string;
}

export type CodeLanguage = 'ts' | 'python' | 'yaml' | 'json' | 'bash' | 'rust' | 'go' | 'clike' | 'plain';

const EXT_LANG: Readonly<Record<string, CodeLanguage>> = {
  '.ts': 'ts',
  '.tsx': 'ts',
  '.mts': 'ts',
  '.cts': 'ts',
  '.js': 'ts',
  '.jsx': 'ts',
  '.mjs': 'ts',
  '.cjs': 'ts',
  '.py': 'python',
  '.yaml': 'yaml',
  '.yml': 'yaml',
  '.json': 'json',
  '.sh': 'bash',
  '.bash': 'bash',
  '.zsh': 'bash',
  '.rs': 'rust',
  '.go': 'go',
  '.c': 'clike',
  '.h': 'clike',
  '.cpp': 'clike',
  '.hpp': 'clike',
  '.cc': 'clike',
  '.java': 'clike',
};

const ALIAS_LANG: Readonly<Record<string, CodeLanguage>> = {
  ts: 'ts',
  typescript: 'ts',
  tsx: 'ts',
  js: 'ts',
  javascript: 'ts',
  jsx: 'ts',
  py: 'python',
  python: 'python',
  yaml: 'yaml',
  yml: 'yaml',
  json: 'json',
  sh: 'bash',
  bash: 'bash',
  shell: 'bash',
  zsh: 'bash',
  rs: 'rust',
  rust: 'rust',
  go: 'go',
  golang: 'go',
  c: 'clike',
  cpp: 'clike',
  'c++': 'clike',
  java: 'clike',
  clike: 'clike',
  plain: 'plain',
  text: 'plain',
  txt: 'plain',
};

function fileExtension(filePath: string): string {
  const slash = Math.max(filePath.lastIndexOf('/'), filePath.lastIndexOf('\\'));
  const name = slash >= 0 ? filePath.slice(slash + 1) : filePath;
  const dot = name.lastIndexOf('.');
  return dot > 0 ? name.slice(dot).toLowerCase() : '';
}

export function inferLanguage(filePath: string, override?: string): CodeLanguage {
  if (override !== undefined) {
    const key = override.trim().toLowerCase();
    return ALIAS_LANG[key] ?? 'plain';
  }
  return EXT_LANG[fileExtension(filePath)] ?? 'plain';
}

const KEYWORDS: Readonly<Record<Exclude<CodeLanguage, 'plain' | 'yaml' | 'json'>, ReadonlySet<string>>> = {
  ts: new Set([
    'async', 'await', 'break', 'case', 'catch', 'class', 'const', 'continue', 'default', 'delete',
    'do', 'else', 'enum', 'export', 'extends', 'false', 'finally', 'for', 'from', 'function', 'if',
    'implements', 'import', 'in', 'instanceof', 'interface', 'let', 'new', 'null', 'of', 'private',
    'protected', 'public', 'readonly', 'return', 'static', 'super', 'switch', 'this', 'throw',
    'true', 'try', 'type', 'typeof', 'undefined', 'var', 'void', 'while', 'as', 'satisfies',
  ]),
  python: new Set([
    'and', 'as', 'assert', 'async', 'await', 'break', 'class', 'continue', 'def', 'del', 'elif',
    'else', 'except', 'False', 'finally', 'for', 'from', 'global', 'if', 'import', 'in', 'is',
    'lambda', 'None', 'nonlocal', 'not', 'or', 'pass', 'raise', 'return', 'True', 'try', 'while',
    'with', 'yield',
  ]),
  bash: new Set([
    'case', 'do', 'done', 'elif', 'else', 'esac', 'export', 'fi', 'for', 'function', 'if', 'in',
    'local', 'readonly', 'return', 'select', 'then', 'until', 'while', 'true', 'false',
  ]),
  rust: new Set([
    'as', 'async', 'await', 'break', 'const', 'continue', 'crate', 'else', 'enum', 'extern',
    'false', 'fn', 'for', 'if', 'impl', 'in', 'let', 'loop', 'match', 'mod', 'move', 'mut', 'pub',
    'ref', 'return', 'self', 'Self', 'static', 'struct', 'super', 'trait', 'true', 'type', 'unsafe',
    'use', 'where', 'while',
  ]),
  go: new Set([
    'break', 'case', 'chan', 'const', 'continue', 'default', 'defer', 'else', 'fallthrough', 'false',
    'for', 'func', 'go', 'goto', 'if', 'import', 'interface', 'map', 'nil', 'package', 'range',
    'return', 'select', 'struct', 'switch', 'true', 'type', 'var',
  ]),
  clike: new Set([
    'auto', 'bool', 'break', 'case', 'catch', 'char', 'class', 'const', 'continue', 'default', 'do',
    'double', 'else', 'enum', 'extern', 'false', 'final', 'float', 'for', 'if', 'import', 'int',
    'interface', 'long', 'namespace', 'new', 'null', 'nullptr', 'package', 'private', 'protected',
    'public', 'return', 'short', 'signed', 'sizeof', 'static', 'struct', 'switch', 'template',
    'this', 'throw', 'true', 'try', 'typedef', 'unsigned', 'using', 'virtual', 'void', 'while',
  ]),
};

const BUILTIN_TYPES = new Set([
  'number', 'string', 'boolean', 'unknown', 'never', 'any', 'bigint', 'symbol', 'object',
  'i8', 'i16', 'i32', 'i64', 'u8', 'u16', 'u32', 'u64', 'f32', 'f64', 'usize', 'isize', 'str',
  'bool', 'int', 'float', 'dict', 'list', 'tuple', 'set', 'bytes',
]);

const JSON_WORDS = new Set(['true', 'false', 'null']);
const YAML_WORDS = new Set(['true', 'false', 'null', 'yes', 'no']);

const C_LIKE_COMMENTS = new Set<CodeLanguage>(['ts', 'rust', 'go', 'clike']);
const HASH_COMMENTS = new Set<CodeLanguage>(['python', 'yaml', 'bash']);

/**
 * Derive WCAG AA (>= 4.5:1) syntax colours against `surface` from the project Style's `Look`.
 * All 7 token roles stay cohesive with the active Style on both light and dark backgrounds.
 */
export function syntaxPalette(look: Look, surface: string): Record<TokenKind, string> {
  return {
    plain: readable(look.ink, surface, 4.5),
    comment: readable(mixColour(look.ink, surface, 0.35), surface, 4.5),
    keyword: readable(toneOf(look, 1), surface, 4.5),
    string: readable(toneOf(look, 2), surface, 4.5),
    number: readable(toneOf(look, 3), surface, 4.5),
    type: readable(toneOf(look, 4), surface, 4.5),
    fn: readable(toneOf(look, 5), surface, 4.5),
  };
}

function appendToken(tokens: Token[], kind: TokenKind, text: string): void {
  if (text === '') return;
  const prev = tokens.at(-1);
  if (prev !== undefined && prev.kind === kind) {
    prev.text += text;
  } else {
    tokens.push({ kind, text });
  }
}

interface LexState {
  inBlockComment: boolean;
  inTemplate: boolean;
  inTripleQuote: '"""' | "'''" | null;
}

const freshLexState = (): LexState => ({ inBlockComment: false, inTemplate: false, inTripleQuote: null });

/**
 * Tokenize an array of lines preserving multi-line block comment, template literal,
 * and Python triple-quoted string state across lines.
 */
export function tokenizeFile(lines: readonly string[], language: CodeLanguage): Token[][] {
  if (language === 'plain') {
    return lines.map((line) => (line === '' ? [] : [{ kind: 'plain', text: line }]));
  }
  const state = freshLexState();
  return lines.map((line) => {
    if (language === 'yaml') return tokenizeYamlLine(line);
    if (language === 'json') return tokenizeJsonLine(line);
    return tokenizeCodeLine(line, language, state);
  });
}

const delimiterOf = (state: LexState): string => (state.inBlockComment ? '/*' : state.inTemplate ? '`' : (state.inTripleQuote ?? ''));
const closerOf = (state: LexState): string => (state.inBlockComment ? '*/' : delimiterOf(state));

/**
 * When only the lines in `keep` survive, a comment or multi-line string may open or close on a
 * line that is gone. Returns the delimiters to write in place of removed lines (by index) so
 * every kept line is tokenized as in the full file, without any of the removed text.
 */
export function multiLineBridges(lines: readonly string[], language: CodeLanguage, keep: (index: number) => boolean): Map<number, string> {
  const bridges = new Map<number, string>();
  if (language === 'plain' || language === 'yaml' || language === 'json') return bridges;
  const state = freshLexState();
  let shown = freshLexState();
  lines.forEach((line, i) => {
    const kept = keep(i);
    if (kept && delimiterOf(shown) !== delimiterOf(state)) bridges.set(i - 1, closerOf(shown) + delimiterOf(state));
    tokenizeCodeLine(line, language, state);
    if (kept) shown = { ...state };
  });
  return bridges;
}

function tokenizeYamlLine(line: string): Token[] {
  const tokens: Token[] = [];
  let i = 0;
  // Leading indent.
  while (i < line.length && (line[i] === ' ' || line[i] === '\t')) i++;
  if (i > 0) appendToken(tokens, 'plain', line.slice(0, i));

  // Whole-line comment.
  if (line[i] === '#') {
    appendToken(tokens, 'comment', line.slice(i));
    return tokens;
  }

  // Optional list dash.
  if (line[i] === '-' && (i + 1 === line.length || line[i + 1] === ' ')) {
    appendToken(tokens, 'plain', '-');
    i++;
    while (i < line.length && line[i] === ' ') {
      appendToken(tokens, 'plain', ' ');
      i++;
    }
  }

  // Key: value detection.
  const keyMatch = /^([A-Za-z0-9_.-]+)(\s*:)(\s|$)/.exec(line.slice(i));
  if (keyMatch !== null) {
    appendToken(tokens, 'keyword', keyMatch[1]!);
    appendToken(tokens, 'plain', keyMatch[2]!);
    i += keyMatch[1]!.length + keyMatch[2]!.length;
  }

  // Remainder: strings, numbers, booleans, inline comments.
  while (i < line.length) {
    const ch = line[i]!;
    if (ch === '#' && (i === 0 || /\s/.test(line[i - 1]!))) {
      appendToken(tokens, 'comment', line.slice(i));
      break;
    }
    if (ch === '"' || ch === "'") {
      const end = readQuoted(line, i, ch);
      appendToken(tokens, 'string', line.slice(i, end));
      i = end;
      continue;
    }
    if (/[0-9]/.test(ch) && (i === 0 || /[\s:,[\]{}]/.test(line[i - 1]!))) {
      const m = /^-?\d+(?:\.\d+)?(?:ms|s)?/.exec(line.slice(i));
      if (m !== null && (i + m[0].length === line.length || /[\s#,\]}]/.test(line[i + m[0].length]!))) {
        appendToken(tokens, 'number', m[0]);
        i += m[0].length;
        continue;
      }
    }
    if (/[A-Za-z_]/.test(ch) && (i === 0 || /[\s:,[\]{}]/.test(line[i - 1]!))) {
      const m = /^[A-Za-z_][A-Za-z0-9_-]*/.exec(line.slice(i));
      if (m !== null) {
        appendToken(tokens, YAML_WORDS.has(m[0].toLowerCase()) ? 'keyword' : 'plain', m[0]);
        i += m[0].length;
        continue;
      }
    }
    appendToken(tokens, 'plain', ch);
    i++;
  }
  return tokens;
}

function tokenizeJsonLine(line: string): Token[] {
  const tokens: Token[] = [];
  let i = 0;
  while (i < line.length) {
    const ch = line[i]!;
    if (ch === '"') {
      const end = readQuoted(line, i, '"');
      const rest = line.slice(end).trimStart();
      appendToken(tokens, rest.startsWith(':') ? 'keyword' : 'string', line.slice(i, end));
      i = end;
      continue;
    }
    if ((ch === '-' && /[0-9]/.test(line[i + 1] ?? '')) || /[0-9]/.test(ch)) {
      const m = /^-?\d+(?:\.\d+)?(?:[eE][+-]?\d+)?/.exec(line.slice(i));
      if (m !== null) {
        appendToken(tokens, 'number', m[0]);
        i += m[0].length;
        continue;
      }
    }
    if (/[A-Za-z]/.test(ch)) {
      const m = /^[A-Za-z]+/.exec(line.slice(i));
      if (m !== null) {
        appendToken(tokens, JSON_WORDS.has(m[0]) ? 'keyword' : 'plain', m[0]);
        i += m[0].length;
        continue;
      }
    }
    appendToken(tokens, 'plain', ch);
    i++;
  }
  return tokens;
}

function readDelimited(line: string, start: number, delim: string): { end: number; closed: boolean } {
  let i = start;
  while (i < line.length) {
    if (line[i] === '\\' && i + 1 < line.length) {
      i += 2;
      continue;
    }
    if (line.startsWith(delim, i)) {
      return { end: i + delim.length, closed: true };
    }
    i++;
  }
  return { end: line.length, closed: false };
}

function tokenizeCodeLine(
  line: string,
  language: Exclude<CodeLanguage, 'plain' | 'yaml' | 'json'>,
  state: LexState,
): Token[] {
  const tokens: Token[] = [];
  const words = KEYWORDS[language];
  const hasCComments = C_LIKE_COMMENTS.has(language);
  const hasHashComments = HASH_COMMENTS.has(language);
  const hasTemplates = language === 'ts' || language === 'go';
  let i = 0;

  while (i < line.length) {
    if (state.inBlockComment) {
      const close = line.indexOf('*/', i);
      if (close === -1) {
        appendToken(tokens, 'comment', line.slice(i));
        break;
      }
      appendToken(tokens, 'comment', line.slice(i, close + 2));
      i = close + 2;
      state.inBlockComment = false;
      continue;
    }

    if (state.inTripleQuote !== null) {
      const { end, closed } = readDelimited(line, i, state.inTripleQuote);
      appendToken(tokens, 'string', line.slice(i, end));
      i = end;
      if (closed) state.inTripleQuote = null;
      continue;
    }

    if (state.inTemplate) {
      const { end, closed } = readDelimited(line, i, '`');
      appendToken(tokens, 'string', line.slice(i, end));
      i = end;
      if (closed) state.inTemplate = false;
      continue;
    }

    const ch = line[i]!;
    const next = line[i + 1];

    if (hasCComments && ch === '/' && next === '/') {
      appendToken(tokens, 'comment', line.slice(i));
      break;
    }
    if (hasCComments && ch === '/' && next === '*') {
      const close = line.indexOf('*/', i + 2);
      if (close === -1) {
        appendToken(tokens, 'comment', line.slice(i));
        state.inBlockComment = true;
        break;
      }
      appendToken(tokens, 'comment', line.slice(i, close + 2));
      i = close + 2;
      continue;
    }
    if (hasHashComments && ch === '#' && (language !== 'bash' || i === 0 || /\s/.test(line[i - 1]!))) {
      appendToken(tokens, 'comment', line.slice(i));
      break;
    }

    // Python triple-quoted strings / docstrings.
    if (language === 'python' && (line.startsWith('"""', i) || line.startsWith("'''", i))) {
      const delim = line.slice(i, i + 3) as '"""' | "'''";
      const { end, closed } = readDelimited(line, i + 3, delim);
      appendToken(tokens, 'string', line.slice(i, end));
      i = end;
      if (!closed) state.inTripleQuote = delim;
      continue;
    }

    // Multi-line JS/TS/Go template / raw strings.
    if (ch === '`' && hasTemplates) {
      const { end, closed } = readDelimited(line, i + 1, '`');
      appendToken(tokens, 'string', line.slice(i, end));
      i = end;
      if (!closed) state.inTemplate = true;
      continue;
    }

    // Rust lifetimes vs char literals.
    if (language === 'rust' && ch === "'") {
      const charLit = /^'(?:\\.|[^'\\])'/.exec(line.slice(i));
      if (charLit !== null) {
        appendToken(tokens, 'string', charLit[0]);
        i += charLit[0].length;
        continue;
      }
      const lifetime = /^'[A-Za-z_][A-Za-z0-9_]*/.exec(line.slice(i));
      if (lifetime !== null) {
        appendToken(tokens, 'type', lifetime[0]);
        i += lifetime[0].length;
        continue;
      }
      appendToken(tokens, 'plain', ch);
      i++;
      continue;
    }

    // JSX / English apostrophe inside a word (e.g. `Don't`).
    if (language === 'ts' && ch === "'" && i > 0 && /[A-Za-z]/.test(line[i - 1]!) && /[A-Za-z]/.test(line[i + 1] ?? '')) {
      appendToken(tokens, 'plain', ch);
      i++;
      continue;
    }

    if (ch === '"' || ch === "'") {
      const end = readQuoted(line, i, ch);
      appendToken(tokens, 'string', line.slice(i, end));
      i = end;
      continue;
    }

    if (/[0-9]/.test(ch)) {
      const m = /^(?:0[xXbBoO][0-9a-fA-F_]+|\d[\d_]*(?:\.\d[\d_]*)?(?:[eE][+-]?\d+)?)/.exec(line.slice(i));
      if (m !== null) {
        appendToken(tokens, 'number', m[0]);
        i += m[0].length;
        continue;
      }
    }

    if (/[A-Za-z_$]/.test(ch)) {
      const m = /^[A-Za-z_$][A-Za-z0-9_$]*/.exec(line.slice(i))!;
      const word = m[0];
      const after = line.slice(i + word.length);
      if (words.has(word)) {
        appendToken(tokens, 'keyword', word);
      } else if (BUILTIN_TYPES.has(word) || /^[A-Z][A-Za-z0-9_]*$/.test(word)) {
        appendToken(tokens, 'type', word);
      } else if (/^\s*\(/.test(after)) {
        appendToken(tokens, 'fn', word);
      } else {
        appendToken(tokens, 'plain', word);
      }
      i += word.length;
      continue;
    }

    appendToken(tokens, 'plain', ch);
    i++;
  }

  return tokens;
}

function readQuoted(line: string, start: number, quote: string): number {
  let i = start + 1;
  while (i < line.length) {
    const ch = line[i]!;
    if (ch === '\\' && i + 1 < line.length) {
      i += 2;
      continue;
    }
    if (ch === quote) return i + 1;
    i++;
  }
  return line.length;
}
