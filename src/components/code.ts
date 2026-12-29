/**
 * Core `code` Component: reads real source files (loaded into `Scene.sources`), renders them in
 * embedded JetBrains Mono with Style-derived WCAG AA syntax colouring, exposes named line
 * selectors as ordinary Cue-addressable Elements, and transitions smoothly between named
 * `versions` via `{code show <version> <duration>}`.
 */
import { z } from 'zod';
import { MONO_ADVANCE, mixColour, type DisplayNode, type TextSpan } from '../display/list.ts';
import { closest } from '../project/closest.ts';
import { Id } from '../script/schema.ts';
import { ACTION_PRESETS, DIMMED, ease, transitionLength, type CoreAction, type ResolvedCue } from '../stage/state.ts';
import { readable } from '../styles/colour.ts';
import { toneOf } from '../styles/look.ts';
import { kitOf } from '../styles/style.ts';
import { diffLines } from './code-diff.ts';
import { inferLanguage, syntaxPalette, tokenizeFile, type Token, type TokenKind } from './code-syntax.ts';
import { defineComponent, type CheckFinding, type DrawContext, type ElementDecl, type Sources } from './component.ts';

const EndpointSchema = z.union([z.number().int().min(1), z.string().min(1)]);

const LineSelectorSchema = z.union([
  z.number().int().min(1),
  z.string().min(1),
  z.object({ from: EndpointSchema, to: EndpointSchema }).strict(),
]);

type LineSelector = z.infer<typeof LineSelectorSchema>;

const VersionSchema = z
  .object({
    file: z.string().min(1),
    title: z.string().min(1).optional(),
    language: z.string().min(1).optional(),
    range: LineSelectorSchema.optional(),
    lines: z.record(Id, LineSelectorSchema).optional(),
  })
  .strict();

export const CodeParamsSchema = z
  .object({
    file: z.string().min(1).optional(),
    title: z.string().min(1).optional(),
    language: z.string().min(1).optional(),
    range: LineSelectorSchema.optional(),
    lines: z.record(Id, LineSelectorSchema).optional(),
    versions: z.record(Id, VersionSchema).optional(),
    lineNumbers: z.boolean().default(true),
  })
  .strict()
  .superRefine((params, ctx) => {
    const hasFile = params.file !== undefined;
    const hasVersions = params.versions !== undefined;
    if (!hasFile && !hasVersions) {
      ctx.addIssue({ code: 'custom', message: 'give either "file" (single source file) or "versions" (a map of named version files)' });
    } else if (hasFile && hasVersions) {
      ctx.addIssue({ code: 'custom', message: 'use either "file" or "versions", not both' });
    } else if (hasVersions && Object.keys(params.versions!).length === 0) {
      ctx.addIssue({ code: 'custom', path: ['versions'], message: '"versions" needs at least one named version' });
    }
  });

export type CodeParams = z.infer<typeof CodeParamsSchema>;

export const CODE_ACTIONS = {
  instance: [...ACTION_PRESETS.instance, 'show'],
  line: ACTION_PRESETS.part,
} as const satisfies Record<string, readonly CoreAction[]>;

interface VersionSpec {
  id: string;
  file: string;
  title: string;
  language?: string | undefined;
  range?: LineSelector | undefined;
  lines: Record<string, LineSelector>;
}

interface SourceLine {
  /** Original 1-based line number in the file. */
  lineNumber: number;
  /** Cleaned line text with any `etoki:` anchor comments removed. */
  text: string;
  tokens: Token[];
}

interface ResolvedSpan {
  id: string;
  /** Inclusive 0-based indices into `excerpt`. */
  start: number;
  end: number;
}

interface ResolvedVersion {
  spec: VersionSpec;
  lines: SourceLine[];
  spans: ResolvedSpan[];
  spanById: ReadonlyMap<string, ResolvedSpan>;
  problems: string[];
}

const DEFAULT_VERSION_ID = 'default';
/** Default duration for `{code show <version>}` transitions when no explicit duration is given. */
export const DEFAULT_SHOW_TRANSITION = 1.2;
const MAX_CODE_FONT = 36;
const MIN_READABLE_1080 = 24;
const LINE_HEIGHT_RATIO = 1.45;
const HEADER_FONT = 26;
const DURATION_RE = /^\d+(\.\d+)?(ms|s)$/;
const LINE_RANGE_RE = /^(\d+)\.\.(\d+)$/;

function showLength(args: readonly string[]): number {
  const arg = args.find((a) => DURATION_RE.test(a));
  return arg !== undefined ? transitionLength(args) : DEFAULT_SHOW_TRANSITION;
}

function clamp01(value: number): number {
  return Math.min(1, Math.max(0, value));
}

// Comment anchor patterns (standalone line markers and inline trailing markers).
const STANDALONE_START_RE = /^\s*(?:\/\/|#|--|\/\*)\s*etoki:start\s+([a-z][a-z0-9-]*)\s*(?:\*\/)?\s*$/;
const STANDALONE_END_RE = /^\s*(?:\/\/|#|--|\/\*)\s*etoki:end\s+([a-z][a-z0-9-]*)\s*(?:\*\/)?\s*$/;
const INLINE_ANCHOR_RE = /\s*(?:\/\/|#|--)\s*etoki:([a-z][a-z0-9-]*)\s*$|\s*\/\*\s*etoki:([a-z][a-z0-9-]*)\s*\*\/\s*$/;

function fileBaseName(filePath: string): string {
  const slash = Math.max(filePath.lastIndexOf('/'), filePath.lastIndexOf('\\'));
  return slash >= 0 ? filePath.slice(slash + 1) : filePath;
}

function versionSpecs(params: CodeParams): VersionSpec[] {
  if (params.versions !== undefined) {
    return Object.entries(params.versions).map(([id, v]) => ({
      id,
      file: v.file,
      title: v.title ?? fileBaseName(v.file),
      language: v.language ?? params.language,
      range: v.range ?? params.range,
      lines: { ...(params.lines ?? {}), ...(v.lines ?? {}) },
    }));
  }
  return [
    {
      id: DEFAULT_VERSION_ID,
      file: params.file!,
      title: params.title ?? fileBaseName(params.file!),
      language: params.language,
      range: params.range,
      lines: params.lines ?? {},
    },
  ];
}

function parseSource(rawText: string, filePath: string, languageOverride?: string): {
  lines: SourceLine[];
  anchors: Map<string, [number, number]>;
  problems: string[];
} {
  const problems: string[] = [];
  const rawLines = rawText.replace(/\r\n/g, '\n').split('\n');
  // Drop a single trailing empty line produced by a final newline in the file.
  if (rawLines.length > 0 && rawLines.at(-1) === '') rawLines.pop();

  const cleaned: { lineNumber: number; text: string }[] = [];
  const anchors = new Map<string, [number, number]>();
  const openAnchors = new Map<string, number>();

  rawLines.forEach((raw, idx) => {
    const lineNumber = idx + 1;
    const startMatch = STANDALONE_START_RE.exec(raw);
    if (startMatch !== null) {
      const id = startMatch[1]!;
      if (openAnchors.has(id)) {
        problems.push(`"${filePath}": line ${lineNumber}: anchor "etoki:start ${id}" is already open`);
      } else {
        openAnchors.set(id, cleaned.length);
      }
      return;
    }
    const endMatch = STANDALONE_END_RE.exec(raw);
    if (endMatch !== null) {
      const id = endMatch[1]!;
      const startIdx = openAnchors.get(id);
      if (startIdx === undefined) {
        problems.push(`"${filePath}": line ${lineNumber}: "etoki:end ${id}" has no matching "etoki:start ${id}"`);
      } else {
        openAnchors.delete(id);
        if (cleaned.length > startIdx) {
          anchors.set(id, [startIdx, cleaned.length - 1]);
        } else {
          problems.push(`"${filePath}": anchor "${id}" wraps no lines`);
        }
      }
      return;
    }

    let text = raw;
    const inlineMatch = INLINE_ANCHOR_RE.exec(raw);
    if (inlineMatch !== null) {
      const id = inlineMatch[1] ?? inlineMatch[2]!;
      text = raw.slice(0, inlineMatch.index);
      anchors.set(id, [cleaned.length, cleaned.length]);
    }
    cleaned.push({ lineNumber, text });
  });

  for (const id of openAnchors.keys()) {
    problems.push(`"${filePath}": anchor "etoki:start ${id}" is never closed with "etoki:end ${id}"`);
  }

  const lang = inferLanguage(filePath, languageOverride);
  const tokenized = tokenizeFile(
    cleaned.map((l) => l.text),
    lang,
  );
  const lines: SourceLine[] = cleaned.map((l, i) => ({
    lineNumber: l.lineNumber,
    text: l.text,
    tokens: tokenized[i]!,
  }));
  return { lines, anchors, problems };
}

function resolveEndpoint(
  endpoint: string | number,
  lines: readonly SourceLine[],
  anchors: ReadonlyMap<string, [number, number]>,
  filePath: string,
  label: string,
  scope: 'file' | 'excerpt',
): { start: number; end: number } | { error: string } {
  if (typeof endpoint === 'number') {
    const idx = lines.findIndex((l) => l.lineNumber === endpoint);
    if (idx === -1) {
      const where = lines.length === 0 ? 'the file is empty' : `${scope} has lines ${lines[0]!.lineNumber}..${lines.at(-1)!.lineNumber}`;
      return { error: `${label} in "${filePath}": line ${endpoint} is out of range (${where})` };
    }
    return { start: idx, end: idx };
  }
  if (endpoint.startsWith('@')) {
    const anchorName = endpoint.slice(1);
    const found = anchors.get(anchorName);
    if (found === undefined) {
      const known = [...anchors.keys()];
      const near = closest(anchorName, known);
      return {
        error: `${label} in "${filePath}": anchor "${endpoint}" not found${near !== undefined ? `; did you mean "@${near}"?` : known.length > 0 ? ` (anchors: ${known.map((k) => `@${k}`).join(', ')})` : ' (no etoki anchors in file)'}`,
      };
    }
    return { start: found[0], end: found[1] };
  }
  const matches: number[] = [];
  for (let i = 0; i < lines.length; i++) {
    if (lines[i]!.text.includes(endpoint)) matches.push(i);
  }
  if (matches.length === 0) {
    const trimmed = lines.map((l) => l.text.trim()).filter((t) => t !== '');
    const near = closest(endpoint.trim(), trimmed);
    return {
      error: `${label} in "${filePath}": line matching "${endpoint}" not found in ${scope}${near !== undefined ? `; closest line: "${near}"` : ''}`,
    };
  }
  if (matches.length > 1) {
    const nums = matches.map((i) => lines[i]!.lineNumber).join(', ');
    return {
      error: `${label} in "${filePath}": "${endpoint}" matches ${matches.length} lines (${nums}); use a more specific substring, a line number, or an @anchor`,
    };
  }
  return { start: matches[0]!, end: matches[0]! };
}

function resolveSelector(
  selector: LineSelector,
  lines: readonly SourceLine[],
  anchors: ReadonlyMap<string, [number, number]>,
  filePath: string,
  label: string,
  scope: 'file' | 'excerpt',
): { start: number; end: number } | { error: string } {
  if (typeof selector === 'string') {
    const rangeMatch = LINE_RANGE_RE.exec(selector.trim());
    if (rangeMatch !== null) {
      const a = Number(rangeMatch[1]);
      const b = Number(rangeMatch[2]);
      if (a > b) return { error: `${label} in "${filePath}": range "${selector}" ends before it starts` };
      const start = resolveEndpoint(a, lines, anchors, filePath, label, scope);
      if ('error' in start) return start;
      const end = resolveEndpoint(b, lines, anchors, filePath, label, scope);
      if ('error' in end) return end;
      return { start: start.start, end: end.end };
    }
    return resolveEndpoint(selector, lines, anchors, filePath, label, scope);
  }
  if (typeof selector === 'number') {
    return resolveEndpoint(selector, lines, anchors, filePath, label, scope);
  }
  const from = resolveEndpoint(selector.from, lines, anchors, filePath, label, scope);
  if ('error' in from) return from;
  const to = resolveEndpoint(selector.to, lines, anchors, filePath, label, scope);
  if ('error' in to) return to;
  if (from.start > to.end) {
    return { error: `${label} in "${filePath}": selector ends before it starts` };
  }
  return { start: from.start, end: to.end };
}

function resolveVersion(spec: VersionSpec, sources: Sources): ResolvedVersion {
  const raw = sources[spec.file];
  if (raw === undefined) {
    return {
      spec,
      lines: [],
      spans: [],
      spanById: new Map(),
      problems: [`source file "${spec.file}" is not loaded`],
    };
  }
  const parsed = parseSource(raw, spec.file, spec.language);
  const problems = [...parsed.problems];
  let excerpt = parsed.lines;
  let offset = 0;

  if (spec.range !== undefined) {
    const sliced = resolveSelector(spec.range, parsed.lines, parsed.anchors, spec.file, 'range', 'file');
    if ('error' in sliced) {
      problems.push(sliced.error);
      return { spec, lines: [], spans: [], spanById: new Map(), problems };
    }
    offset = sliced.start;
    excerpt = parsed.lines.slice(sliced.start, sliced.end + 1);
  }

  // Re-map anchors into excerpt coordinates, dropping anchors outside the slice.
  const excerptAnchors = new Map<string, [number, number]>();
  for (const [id, [a, b]] of parsed.anchors) {
    if (a >= offset && b < offset + excerpt.length) {
      excerptAnchors.set(id, [a - offset, b - offset]);
    }
  }

  const spans: ResolvedSpan[] = [];
  const spanById = new Map<string, ResolvedSpan>();
  for (const [id, selector] of Object.entries(spec.lines)) {
    const res = resolveSelector(selector, excerpt, excerptAnchors, spec.file, `line "${id}"`, spec.range !== undefined ? 'excerpt' : 'file');
    if ('error' in res) {
      problems.push(res.error);
      continue;
    }
    const span: ResolvedSpan = { id, start: res.start, end: res.end };
    spans.push(span);
    spanById.set(id, span);
  }

  // Reject overlapping named line Elements within the same version.
  const sorted = [...spans].sort((a, b) => a.start - b.start || a.end - b.end);
  for (let i = 0; i < sorted.length; i++) {
    for (let j = i + 1; j < sorted.length; j++) {
      const a = sorted[i]!;
      const b = sorted[j]!;
      if (b.start <= a.end) {
        problems.push(
          `version "${spec.id}": line "${a.id}" and line "${b.id}" overlap (lines ${excerpt[b.start]!.lineNumber}..${excerpt[Math.min(a.end, b.end)]!.lineNumber}); give each named Element disjoint lines`,
        );
      }
    }
  }

  return { spec, lines: excerpt, spans, spanById, problems };
}

function versionStateAt(
  versions: readonly ResolvedVersion[],
  cues: readonly ResolvedCue[],
  time: number,
): { from: ResolvedVersion; to: ResolvedVersion; progress: number; settled: boolean } {
  const showCues = cues.filter((c) => c.action === 'show' && c.time <= time);
  let current = versions[0]!;
  let from = current;
  let progress = 1;
  let settled = true;
  for (const cue of showCues) {
    const targetId = cue.args[0];
    const target = versions.find((v) => v.spec.id === targetId);
    if (target === undefined) continue;
    const len = showLength(cue.args);
    const p = len <= 0 ? 1 : clamp01((time - cue.time) / len);
    from = current;
    current = target;
    progress = p;
    settled = p >= 1 || from === current;
  }
  return { from, to: current, progress, settled };
}

function contextDimAt(elementIds: readonly string[], cuesOf: (id: string) => readonly ResolvedCue[], time: number): number {
  const changes: { time: number; to: number; length: number }[] = [];
  for (const id of elementIds) {
    for (const cue of cuesOf(id)) {
      if (cue.time > time) continue;
      if (cue.action === 'undim') changes.push({ time: cue.time, to: 1, length: transitionLength(cue.args) });
      else if (cue.action === 'restore') changes.push({ time: cue.time, to: 0, length: transitionLength(cue.args) });
    }
  }
  changes.sort((a, b) => a.time - b.time);
  let value = 0;
  for (let i = 0; i < changes.length; i++) {
    const c = changes[i]!;
    const next = changes[i + 1];
    const until = next !== undefined && next.time <= time ? next.time : time;
    const len = c.length;
    const p = len <= 0 ? 1 : Math.min(1, Math.max(0, (until - c.time) / len));
    value = value + (c.to - value) * ease(p);
  }
  return value;
}

interface CardMetrics {
  x: number;
  y: number;
  width: number;
  height: number;
  pad: number;
  headerHeight: number;
  gutterWidth: number;
  barWidth: number;
  barGap: number;
  codeFont: number;
  lineHeight: number;
  codeX: number;
  codeTop: number;
  maxChars: number;
  maxLines: number;
  up: number;
}

function computeMetrics(params: CodeParams, versions: readonly ResolvedVersion[], area: { x: number; y: number; width: number; height: number }): CardMetrics {
  const up = Math.max(1, Math.min(area.width / 1920, area.height / 918));
  const outerMargin = 20 * up;
  const pad = 28 * up;
  const showHeader = versions.some((v) => v.spec.title !== '');
  const headerHeight = showHeader ? Math.round((HEADER_FONT * 1.35 + 16) * up) : 0;
  const maxLines = Math.max(1, ...versions.map((v) => v.lines.length));
  const maxChars = Math.max(1, ...versions.flatMap((v) => v.lines.map((l) => l.text.length)));
  const maxLineNum = Math.max(1, ...versions.flatMap((v) => v.lines.map((l) => l.lineNumber)));
  const numDigits = String(maxLineNum).length;

  const cardWidth = Math.max(100, area.width - 2 * outerMargin);
  const availHeight = Math.max(80, area.height - 2 * outerMargin - headerHeight - 2 * pad);
  const barWidth = 5 * up;
  const barGap = 12 * up;
  // Width budget = pad + bar + barGap + (gutter + gap) + code + pad
  const gutterCols = params.lineNumbers ? numDigits + 1.5 : 0;
  const innerWidth = Math.max(60, cardWidth - 2 * pad - barWidth - barGap);
  const fitByWidth = innerWidth / ((maxChars + gutterCols) * MONO_ADVANCE);
  const fitByHeight = availHeight / (maxLines * LINE_HEIGHT_RATIO);
  const codeFont = Math.min(MAX_CODE_FONT * up, fitByWidth, fitByHeight);
  const lineHeight = codeFont * LINE_HEIGHT_RATIO;
  const gutterWidth = params.lineNumbers ? gutterCols * codeFont * MONO_ADVANCE : 0;
  const contentHeight = maxLines * lineHeight;
  const cardHeight = Math.min(area.height - 2 * outerMargin, headerHeight + 2 * pad + contentHeight);
  const x = Math.round(area.x + (area.width - cardWidth) / 2);
  const y = Math.round(area.y + (area.height - cardHeight) / 2);
  const codeX = x + pad + barWidth + barGap + gutterWidth;
  const codeTop = y + headerHeight + (cardHeight - headerHeight - contentHeight) / 2;

  return { x, y, width: cardWidth, height: cardHeight, pad, headerHeight, gutterWidth, barWidth, barGap, codeFont, lineHeight, codeX, codeTop, maxChars, maxLines, up };
}

function spansOf(tokens: readonly Token[], palette: Record<TokenKind, string>): TextSpan[] {
  return tokens.map((t) => ({ text: t.text, fill: palette[t.kind] }));
}

function lineNode(
  line: SourceLine,
  yBaseline: number,
  metrics: CardMetrics,
  palette: Record<TokenKind, string>,
  lineNumFill: string,
  showLineNumbers: boolean,
  lineNumOpacity = 1,
): DisplayNode[] {
  const nodes: DisplayNode[] = [];
  if (showLineNumbers && lineNumOpacity > 0.01) {
    const label = String(line.lineNumber);
    nodes.push({
      kind: 'text',
      x: metrics.codeX - metrics.codeFont * MONO_ADVANCE * 1.1,
      y: yBaseline,
      lines: [label],
      fontSize: metrics.codeFont,
      align: 'end',
      fill: lineNumFill,
      mono: true,
      ...(lineNumOpacity < 1 ? { opacity: lineNumOpacity } : {}),
    });
  }
  if (line.text.length > 0) {
    const spans = spansOf(line.tokens, palette);
    nodes.push({
      kind: 'text',
      x: metrics.codeX,
      y: yBaseline,
      lines: [line.text],
      fontSize: metrics.codeFont,
      fill: palette.plain,
      mono: true,
      spans,
    });
  }
  return nodes;
}

function baselineFor(index: number, metrics: CardMetrics): number {
  return metrics.codeTop + index * metrics.lineHeight + metrics.lineHeight * 0.5 + metrics.codeFont * 0.34;
}

export const code = defineComponent<CodeParams>({
  type: 'code',
  params: CodeParamsSchema,
  actions: CODE_ACTIONS.instance,
  textFiles(params) {
    if (params.versions !== undefined) {
      return Object.entries(params.versions).map(([id, v]) => ({ path: v.file, param: `versions.${id}.file` }));
    }
    return [{ path: params.file!, param: 'file' }];
  },
  elements({ params }): ElementDecl[] {
    const ids = new Set<string>();
    for (const v of versionSpecs(params)) {
      for (const id of Object.keys(v.lines)) ids.add(id);
    }
    return [...ids].map((id) => ({ id, actions: CODE_ACTIONS.line }));
  },
  checkCue({ element, action, args, params }) {
    if (action !== 'show') return undefined;
    if (element !== undefined) return `"show" switches a whole code block's version; write it on the instance, not "${element}"`;
    if (params.versions === undefined) return `"show" requires "versions" on the code instance; define named versions to switch between`;
    if (args.length === 0) return `"show" needs a version name, e.g. {code show ${Object.keys(params.versions)[0]}}`;
    const target = args[0]!;
    const known = Object.keys(params.versions);
    if (!known.includes(target)) {
      const near = closest(target, known);
      return `there is no version "${target}"${near !== undefined ? `; did you mean "${near}"?` : ''} (versions: ${known.join(', ')})`;
    }
    const rest = args.slice(1);
    const bad = rest.find((a) => !DURATION_RE.test(a));
    if (rest.length > 1 || bad !== undefined) {
      return `write the version name and an optional duration, e.g. {code show ${target} 0.8s}`;
    }
    return undefined;
  },
  cueLength({ action, args }) {
    return action === 'show' ? showLength(args) : undefined;
  },
  check({ params, sources = {}, beats, output, at }): CheckFinding[] {
    const findings: CheckFinding[] = [];
    const specs = versionSpecs(params);
    const versions = specs.map((spec) => resolveVersion(spec, sources));
    for (const v of versions) {
      for (const p of v.problems) findings.push({ problem: p });
    }
    if (findings.length > 0) return findings;

    // Check `show` transitions finish before each Beat's settled frame.
    const allShowCues: ResolvedCue[] = [];
    for (const beat of beats) {
      for (const cue of beat.cues) {
        if (cue.action !== 'show') continue;
        allShowCues.push(cue);
        const len = showLength(cue.args);
        const over = cue.time + len - beat.settled;
        if (over > 1e-6) {
          const need = `${Math.ceil(over * 100 - 1e-6) / 100}s`;
          findings.push({ beat: beat.id, problem: `{show ${cue.args[0]}} is still transitioning when the Beat ends (${need} left); add that much to the Beat's "hold" or use a shorter duration` });
        }
      }
    }

    // Check that every Cue targeting a named line Element hits an Element present in the active version.
    const allElementIds = [...new Set(versions.flatMap((v) => v.spans.map((s) => s.id)))];
    for (let bi = 0; bi < beats.length; bi++) {
      const beat = beats[bi]!;
      const prevSettled = bi === 0 ? -Infinity : beats[bi - 1]!.settled;
      const ctx = at(beat.settled);
      const { to: active } = versionStateAt(versions, ctx.cues(), beat.settled);
      for (const elId of allElementIds) {
        if (active.spanById.has(elId)) continue;
        const beatCues = ctx.cues(elId).filter((c) => c.time > prevSettled && c.time <= beat.settled);
        const curCue = beatCues.findLast((c) => c.action === 'highlight' || c.action === 'pulse' || c.action === 'undim');
        if (curCue !== undefined) {
          const homeVersions = versions.filter((v) => v.spanById.has(elId)).map((v) => v.spec.id);
          findings.push({
            beat: beat.id,
            problem: `line "${elId}" is not in version "${active.spec.id}" (it exists in: ${homeVersions.join(', ')}); switch versions before targeting it or add "${elId}" to "${active.spec.id}"`,
          });
        }
      }
    }

    // Check readable font size on the Stage.
    if (beats.length > 0) {
      const sampleCtx = at(beats[0]!.settled);
      const metrics = computeMetrics(params, versions, sampleCtx.area);
      const frameScale = Math.min(output.width, output.height) / 1080;
      const minFont = MIN_READABLE_1080 * frameScale;
      if (metrics.codeFont < minFont - 0.05) {
        findings.push({
          problem: `code excerpt needs ${metrics.codeFont.toFixed(1)} px text to fit (${metrics.maxLines} lines, up to ${metrics.maxChars} chars wide), below the ${Math.round(minFont)} px readable minimum for ${output.width}×${output.height}; narrow the "range", shorten long lines, or give this instance a larger "area"`,
        });
      }
    }

    return findings;
  },
  draw(context: DrawContext<CodeParams>) {
    const { params, area, cues, state, time, sources = {} } = context;
    const kit = kitOf(context);
    const specs = versionSpecs(params);
    const versions = specs.map((spec) => resolveVersion(spec, sources));
    const metrics = computeMetrics(params, versions, area);
    const { from, to, progress, settled } = versionStateAt(versions, cues(), time);

    const panelGround = kit.styled ? (kit.material.ground?.(kit.look, kit.look.surface, false) ?? kit.look.surface) : kit.look.surface;
    const dividerStroke = mixColour(kit.look.ink, panelGround, 0.78);
    const headerFill = readable(mixColour(kit.look.ink, panelGround, 0.2), panelGround, 4.5);
    const lineNumFill = readable(mixColour(kit.look.ink, panelGround, 0.42), panelGround, 4.5);
    const highlightBg = mixColour(panelGround, kit.look.accent, 0.16);
    const addTintBg = mixColour(panelGround, toneOf(kit.look, 2), 0.18);
    const accentBar = readable(kit.look.accent, panelGround, 3.2);
    const palette = syntaxPalette(kit.look, panelGround);
    const hiPalette = syntaxPalette(kit.look, highlightBg);
    const hiLineNumFill = readable(mixColour(kit.look.ink, highlightBg, 0.42), highlightBg, 4.5);

    const children: DisplayNode[] = [
      // Outer card dressed by the project Style Material (slab).
      {
        kind: 'rect',
        x: metrics.x,
        y: metrics.y,
        width: metrics.width,
        height: metrics.height,
        radius: 18 * metrics.up,
        fill: kit.look.surface,
        stroke: mixColour(kit.look.ink, panelGround, 0.65),
        strokeWidth: 2 * metrics.up,
      },
    ];

    if (metrics.headerHeight > 0) {
      const headerY = metrics.y + metrics.headerHeight * 0.56;
      const showCrossfade = !settled && from.spec.title !== to.spec.title;
      if (showCrossfade) {
        const e = ease(progress);
        children.push(
          {
            kind: 'text',
            x: metrics.x + metrics.pad,
            y: headerY,
            lines: [from.spec.title],
            fontSize: HEADER_FONT * metrics.up,
            fontWeight: 600,
            fill: headerFill,
            mono: true,
            opacity: 1 - e,
          },
          {
            kind: 'text',
            x: metrics.x + metrics.pad,
            y: headerY,
            lines: [to.spec.title],
            fontSize: HEADER_FONT * metrics.up,
            fontWeight: 600,
            fill: headerFill,
            mono: true,
            opacity: e,
          },
        );
      } else {
        children.push({
          kind: 'text',
          x: metrics.x + metrics.pad,
          y: headerY,
          lines: [to.spec.title],
          fontSize: HEADER_FONT * metrics.up,
          fontWeight: 600,
          fill: headerFill,
          mono: true,
        });
      }
      children.push({
        kind: 'line',
        points: [
          [metrics.x, metrics.y + metrics.headerHeight],
          [metrics.x + metrics.width, metrics.y + metrics.headerHeight],
        ],
        stroke: dividerStroke,
        strokeWidth: 1.5 * metrics.up,
      });
    }

    const allElementIds = [...new Set(versions.flatMap((v) => v.spans.map((s) => s.id)))];
    const ctxDim = contextDimAt(allElementIds, cues, time);
    const ctxOpacity = 1 - DIMMED * ctxDim;

    if (settled) {
      const spanByLine = new Map<number, ResolvedSpan>();
      for (const span of to.spans) {
        for (let i = span.start; i <= span.end; i++) spanByLine.set(i, span);
      }
      let i = 0;
      while (i < to.lines.length) {
        const span = spanByLine.get(i);
        if (span !== undefined && span.start === i) {
          const elState = state(span.id);
          const lit = Math.min(1, Math.max(elState.highlight, elState.pulse));
          const bandTop = metrics.codeTop + span.start * metrics.lineHeight;
          const bandHeight = (span.end - span.start + 1) * metrics.lineHeight;
          const groupChildren: DisplayNode[] = [];
          if (lit > 0.01) {
            groupChildren.push(
              {
                kind: 'rect',
                x: metrics.x + 5 * metrics.up,
                y: bandTop,
                width: metrics.width - 10 * metrics.up,
                height: bandHeight,
                fill: highlightBg,
                opacity: lit,
                plain: true,
              },
              {
                kind: 'rect',
                x: metrics.x + metrics.pad,
                y: bandTop + 3 * metrics.up,
                width: metrics.barWidth,
                height: Math.max(1, bandHeight - 6 * metrics.up),
                radius: metrics.barWidth / 2,
                fill: accentBar,
                opacity: lit,
                plain: true,
              },
            );
          }
          const linePalette = lit > 0.4 ? hiPalette : palette;
          const numFill = lit > 0.4 ? hiLineNumFill : lineNumFill;
          for (let j = span.start; j <= span.end; j++) {
            groupChildren.push(...lineNode(to.lines[j]!, baselineFor(j, metrics), metrics, linePalette, numFill, params.lineNumbers));
          }
          children.push({ kind: 'group', id: span.id, children: groupChildren });
          i = span.end + 1;
        } else {
          const nodes = lineNode(to.lines[i]!, baselineFor(i, metrics), metrics, palette, lineNumFill, params.lineNumbers);
          if (ctxOpacity < 0.999) {
            children.push({ kind: 'group', opacity: ctxOpacity, ...(ctxDim > 0.01 ? { dimmed: true as const } : {}), children: nodes });
          } else {
            children.push(...nodes);
          }
          i++;
        }
      }
      return { kind: 'group', children };
    }

    // Active version transition: 3-phase choreography so removals read clearly before lines slide.
    //   0.00..0.14: removed lines hold at full opacity with a warning tint
    //   0.14..0.42: removed lines ease out (1 -> 0)
    //   0.28..0.78: unchanged lines slide smoothly from old y to new y
    //   0.58..0.88: added lines ease in (0 -> 1) with an arrival tint fading to 0 by 1.00
    const diff = diffLines(from.lines, to.lines);
    const removeOpacity = progress <= 0.14 ? 1 : progress >= 0.42 ? 0 : 1 - ease(clamp01((progress - 0.14) / 0.28));
    const removeTintOpacity = progress <= 0.14 ? 1 : progress >= 0.42 ? 0 : 1 - clamp01((progress - 0.14) / 0.28);
    const slide = ease(clamp01((progress - 0.28) / 0.50));
    const addOpacity = progress <= 0.58 ? 0 : progress >= 0.88 ? 1 : ease(clamp01((progress - 0.58) / 0.30));
    const addTintOpacity = progress <= 0.58 ? 0 : Math.sin(Math.PI * clamp01((progress - 0.58) / 0.42));
    const removeTintBg = mixColour(panelGround, kit.look.warning, 0.18);

    const movedNodes: DisplayNode[] = [];
    for (const entry of diff) {
      if (entry.kind === 'remove') {
        if (removeOpacity <= 0.01) continue;
        const top = metrics.codeTop + entry.fromIndex * metrics.lineHeight;
        const base = baselineFor(entry.fromIndex, metrics);
        movedNodes.push({
          kind: 'group',
          role: 'code-line-removed',
          opacity: removeOpacity * ctxOpacity,
          ...(ctxDim > 0.01 ? { dimmed: true as const } : {}),
          children: [
            {
              kind: 'rect',
              x: metrics.x + 5 * metrics.up,
              y: top,
              width: metrics.width - 10 * metrics.up,
              height: metrics.lineHeight,
              fill: removeTintBg,
              opacity: removeTintOpacity,
              plain: true,
            },
            ...lineNode(entry.from, base, metrics, palette, lineNumFill, params.lineNumbers),
          ],
        });
      } else if (entry.kind === 'add') {
        if (addOpacity <= 0.01) continue;
        const top = metrics.codeTop + entry.toIndex * metrics.lineHeight;
        const base = baselineFor(entry.toIndex, metrics);
        movedNodes.push({
          kind: 'group',
          role: 'code-line-added',
          opacity: addOpacity * ctxOpacity,
          ...(ctxDim > 0.01 ? { dimmed: true as const } : {}),
          children: [
            ...(addTintOpacity > 0.01
              ? [
                  {
                    kind: 'rect' as const,
                    x: metrics.x + 5 * metrics.up,
                    y: top,
                    width: metrics.width - 10 * metrics.up,
                    height: metrics.lineHeight,
                    fill: addTintBg,
                    opacity: addTintOpacity,
                    plain: true as const,
                  },
                ]
              : []),
            ...lineNode(entry.to, base, metrics, palette, lineNumFill, params.lineNumbers),
          ],
        });
      } else {
        const yFrom = baselineFor(entry.fromIndex, metrics);
        const yTo = baselineFor(entry.toIndex, metrics);
        const base = yFrom + (yTo - yFrom) * slide;
        movedNodes.push({
          kind: 'group',
          role: 'code-line-stay',
          opacity: ctxOpacity,
          ...(ctxDim > 0.01 ? { dimmed: true as const } : {}),
          children: lineNode(entry.to, base, metrics, palette, lineNumFill, params.lineNumbers),
        });
      }
    }

    children.push(...movedNodes);
    return { kind: 'group', children };
  },
});
