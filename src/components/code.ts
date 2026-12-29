/**
 * Core `code` Component: reads real source files (loaded into `Scene.sources`), renders them in
 * embedded JetBrains Mono with Style-derived WCAG AA syntax colouring, exposes named line
 * selectors as ordinary Cue-addressable Elements, and transitions smoothly between named
 * `versions` via `{code show <version> <duration>}`.
 */
import { z } from 'zod';
import { MONO_ADVANCE, mixColour, monoTextWidth, type DisplayNode, type TextSpan } from '../display/list.ts';
import { closest } from '../project/closest.ts';
import { Id } from '../script/schema.ts';
import { ACTION_PRESETS, DIMMED, ease, transitionLength, type CoreAction, type ResolvedCue } from '../stage/state.ts';
import { readable } from '../styles/colour.ts';
import { toneOf } from '../styles/look.ts';
import { kitOf } from '../styles/style.ts';
import { diffLines } from './code-diff.ts';
import { inferLanguage, multiLineBridges, syntaxPalette, tokenizeFile, type CodeLanguage, type Token, type TokenKind } from './code-syntax.ts';
import { defineComponent, type CheckFinding, type DrawContext, type ElementDecl, type NeededSourceLines, type Sources } from './component.ts';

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

interface LineSpan {
  /** Inclusive 0-based indices into `cleaned` lines or `excerpt`. */
  start: number;
  end: number;
}

interface SourceLine {
  /** Original 1-based line number in the file. */
  lineNumber: number;
  /** Cleaned, tab-expanded, XML-safe line text with any `etoki:` anchor comments removed. */
  text: string;
  tokens: Token[];
}

interface ResolvedSpan extends LineSpan {
  id: string;
}

interface ParsedSource {
  language: CodeLanguage;
  /** Raw lines (without trailing sentinel newline), sanitized and tab-expanded. */
  rawLines: string[];
  lines: SourceLine[];
  anchors: Map<string, LineSpan>;
  /** Original 0-based raw line indices that define each named anchor (for source pruning). */
  anchorRawLines: Map<string, number[]>;
  problems: string[];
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
const TAB_WIDTH = 4;
const DURATION_RE = /^\d+(\.\d+)?(ms|s)$/;
const LINE_RANGE_RE = /^(\d+)\.\.(\d+)$/;

// Comment anchor patterns (standalone line markers and inline trailing markers).
const STANDALONE_START_RE = /^\s*(?:\/\/|#|--|\/\*)\s*etoki:start\s+([a-z][a-z0-9-]*)\s*(?:\*\/)?\s*$/;
const STANDALONE_END_RE = /^\s*(?:\/\/|#|--|\/\*)\s*etoki:end\s+([a-z][a-z0-9-]*)\s*(?:\*\/)?\s*$/;
const INLINE_ANCHOR_RE = /\s*(?:\/\/|#|--)\s*etoki:([a-z][a-z0-9-]*)\s*$|\s*\/\*\s*etoki:([a-z][a-z0-9-]*)\s*\*\/\s*$/;

function showLength(args: readonly string[]): number {
  const arg = args.find((a) => DURATION_RE.test(a));
  return arg !== undefined ? transitionLength(args) : DEFAULT_SHOW_TRANSITION;
}

function clamp01(value: number): number {
  return Math.min(1, Math.max(0, value));
}

function stripControlChars(text: string): string {
  return text.replace(/[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]/g, '');
}

/** Expand tabs to fixed tab stops so Chromium renders the same indentation as editors. */
function expandTabs(text: string, tabWidth = TAB_WIDTH): string {
  if (!text.includes('\t')) return text;
  let out = '';
  let col = 0;
  for (const ch of text) {
    if (ch === '\t') {
      const spaces = tabWidth - (col % tabWidth);
      out += ' '.repeat(spaces);
      col += spaces;
    } else {
      out += ch;
      col += 1;
    }
  }
  return out;
}

function normalizeText(text: string): string {
  return expandTabs(stripControlChars(text));
}

function fileBaseName(filePath: string): string {
  const slash = Math.max(filePath.lastIndexOf('/'), filePath.lastIndexOf('\\'));
  return slash >= 0 ? filePath.slice(slash + 1) : filePath;
}

function versionSpecs(params: CodeParams): VersionSpec[] {
  if (params.versions !== undefined) {
    return Object.entries(params.versions).map(([id, v]) => ({
      id,
      file: v.file,
      title: v.title ?? params.title ?? fileBaseName(v.file),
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

function parseSource(rawText: string, filePath: string, languageOverride?: string): ParsedSource {
  const problems: string[] = [];
  const rawLines = rawText.replace(/\r\n/g, '\n').split('\n');
  // Drop a single trailing empty line produced by a final newline in the file.
  if (rawLines.length > 0 && rawLines.at(-1) === '') rawLines.pop();
  const normalizedRaw = rawLines.map(normalizeText);

  const cleaned: { lineNumber: number; text: string }[] = [];
  const anchors = new Map<string, LineSpan>();
  const anchorRawLines = new Map<string, number[]>();
  const openAnchors = new Map<string, { startIdx: number; startRaw: number }>();

  const claimAnchor = (id: string, span: LineSpan, rawIdxs: number[], lineNumber: number) => {
    if (anchors.has(id)) {
      problems.push(`"${filePath}": line ${lineNumber}: duplicate anchor "${id}" (each etoki anchor in a file must be unique)`);
      return;
    }
    anchors.set(id, span);
    anchorRawLines.set(id, rawIdxs);
  };

  normalizedRaw.forEach((raw, idx) => {
    const lineNumber = idx + 1;
    const startMatch = STANDALONE_START_RE.exec(raw);
    if (startMatch !== null) {
      const id = startMatch[1]!;
      if (openAnchors.has(id) || anchors.has(id)) {
        problems.push(`"${filePath}": line ${lineNumber}: duplicate anchor "${id}" (each etoki anchor in a file must be unique)`);
      } else {
        openAnchors.set(id, { startIdx: cleaned.length, startRaw: idx });
      }
      return;
    }
    const endMatch = STANDALONE_END_RE.exec(raw);
    if (endMatch !== null) {
      const id = endMatch[1]!;
      const opened = openAnchors.get(id);
      if (opened === undefined) {
        problems.push(`"${filePath}": line ${lineNumber}: "etoki:end ${id}" has no matching "etoki:start ${id}"`);
      } else {
        openAnchors.delete(id);
        if (cleaned.length > opened.startIdx) {
          claimAnchor(id, { start: opened.startIdx, end: cleaned.length - 1 }, [opened.startRaw, idx], lineNumber);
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
      claimAnchor(id, { start: cleaned.length, end: cleaned.length }, [idx], lineNumber);
    }
    cleaned.push({ lineNumber, text });
  });

  for (const id of openAnchors.keys()) {
    problems.push(`"${filePath}": anchor "etoki:start ${id}" is never closed with "etoki:end ${id}"`);
  }

  const language = inferLanguage(filePath, languageOverride);
  const tokenized = tokenizeFile(
    cleaned.map((l) => l.text),
    language,
  );
  const lines: SourceLine[] = cleaned.map((l, i) => ({
    lineNumber: l.lineNumber,
    text: l.text,
    tokens: tokenized[i]!,
  }));
  return { language, rawLines: normalizedRaw, lines, anchors, anchorRawLines, problems };
}

interface SelectorContext {
  lines: readonly SourceLine[];
  anchors: ReadonlyMap<string, LineSpan>;
  filePath: string;
  label: string;
  scope: 'file' | 'excerpt';
}

function resolveEndpoint(endpoint: string | number, ctx: SelectorContext): LineSpan | { error: string } {
  const { lines, anchors, filePath, label, scope } = ctx;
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
    return { start: found.start, end: found.end };
  }
  const needle = normalizeText(endpoint);
  const matches: number[] = [];
  for (let i = 0; i < lines.length; i++) {
    if (lines[i]!.text.includes(needle)) matches.push(i);
  }
  if (matches.length === 0) {
    const trimmed = lines.map((l) => l.text.trim()).filter((t) => t !== '');
    const near = closest(needle.trim(), trimmed);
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

function resolveSelector(selector: LineSelector, ctx: SelectorContext): LineSpan | { error: string } {
  if (typeof selector === 'string') {
    const rangeMatch = LINE_RANGE_RE.exec(selector.trim());
    if (rangeMatch !== null) {
      const a = Number(rangeMatch[1]);
      const b = Number(rangeMatch[2]);
      if (a > b) return { error: `${ctx.label} in "${ctx.filePath}": range "${selector}" ends before it starts` };
      const start = resolveEndpoint(a, ctx);
      if ('error' in start) return start;
      const end = resolveEndpoint(b, ctx);
      if ('error' in end) return end;
      return { start: start.start, end: end.end };
    }
    return resolveEndpoint(selector, ctx);
  }
  if (typeof selector === 'number') {
    return resolveEndpoint(selector, ctx);
  }
  const from = resolveEndpoint(selector.from, ctx);
  if ('error' in from) return from;
  const to = resolveEndpoint(selector.to, ctx);
  if ('error' in to) return to;
  if (from.start > to.end) {
    return { error: `${ctx.label} in "${ctx.filePath}": selector ends before it starts` };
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
    const sliced = resolveSelector(spec.range, {
      lines: parsed.lines,
      anchors: parsed.anchors,
      filePath: spec.file,
      label: 'range',
      scope: 'file',
    });
    if ('error' in sliced) {
      problems.push(sliced.error);
      return { spec, lines: [], spans: [], spanById: new Map(), problems };
    }
    offset = sliced.start;
    excerpt = parsed.lines.slice(sliced.start, sliced.end + 1);
  }

  // Re-map anchors into excerpt coordinates, dropping anchors outside the slice.
  const excerptAnchors = new Map<string, LineSpan>();
  for (const [id, span] of parsed.anchors) {
    if (span.start >= offset && span.end < offset + excerpt.length) {
      excerptAnchors.set(id, { start: span.start - offset, end: span.end - offset });
    }
  }

  const spans: ResolvedSpan[] = [];
  const spanById = new Map<string, ResolvedSpan>();
  for (const [id, selector] of Object.entries(spec.lines)) {
    const res = resolveSelector(selector, {
      lines: excerpt,
      anchors: excerptAnchors,
      filePath: spec.file,
      label: `line "${id}"`,
      scope: spec.range !== undefined ? 'excerpt' : 'file',
    });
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

function resolveAllVersions(params: CodeParams, sources: Sources): { versions: ResolvedVersion[]; elementIds: string[] } {
  const versions = versionSpecs(params).map((spec) => resolveVersion(spec, sources));
  const elementIds = [...new Set(versions.flatMap((v) => v.spans.map((s) => s.id)))];
  return { versions, elementIds };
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

/**
 * Compute unnamed context dimming (0..1) in sync with engine `undim`/`restore` cues,
 * preserving script `order` ties and smoothly releasing dimming if a `show` transition
 * moves to a version that no longer contains the spotlighted line Element.
 */
function contextDimAt(
  versions: readonly ResolvedVersion[],
  showCues: readonly ResolvedCue[],
  elementIds: readonly string[],
  cuesOf: (id: string) => readonly ResolvedCue[],
  time: number,
): number {
  type DimEvent = { time: number; order: number; to: number; length: number; kind: 'undim' | 'restore' | 'show'; elId?: string; target?: ResolvedVersion };
  const events: DimEvent[] = [];
  for (const id of elementIds) {
    for (const cue of cuesOf(id)) {
      if (cue.time > time) continue;
      if (cue.action === 'undim') events.push({ time: cue.time, order: cue.order, to: 1, length: transitionLength(cue.args), kind: 'undim', elId: id });
      else if (cue.action === 'restore') events.push({ time: cue.time, order: cue.order, to: 0, length: transitionLength(cue.args), kind: 'restore' });
    }
  }
  for (const cue of showCues) {
    if (cue.time > time) continue;
    const target = versions.find((v) => v.spec.id === cue.args[0]);
    if (target !== undefined) {
      events.push({ time: cue.time, order: cue.order, to: 0, length: showLength(cue.args), kind: 'show', target });
    }
  }
  events.sort((a, b) => a.time - b.time || a.order - b.order);

  let value = 0;
  let spotlighted = new Set<string>();
  const transitions: { time: number; to: number; length: number }[] = [];
  for (const ev of events) {
    if (ev.kind === 'undim') {
      spotlighted.add(ev.elId!);
      transitions.push({ time: ev.time, to: 1, length: ev.length });
    } else if (ev.kind === 'restore') {
      const prev = transitions.at(-1);
      spotlighted.clear();
      if (prev === undefined || prev.time !== ev.time || prev.to !== 0) {
        transitions.push({ time: ev.time, to: 0, length: ev.length });
      }
    } else if (ev.kind === 'show') {
      if (spotlighted.size === 0) continue;
      const surviving = [...spotlighted].filter((id) => ev.target!.spanById.has(id));
      if (surviving.length > 0) {
        spotlighted = new Set(surviving);
        continue;
      }
      spotlighted.clear();
      transitions.push({ time: ev.time, to: 0, length: ev.length });
    }
  }
  for (let i = 0; i < transitions.length; i++) {
    const tr = transitions[i]!;
    const next = transitions[i + 1];
    const until = next !== undefined && next.time <= time ? next.time : time;
    const p = tr.length <= 0 ? 1 : clamp01((until - tr.time) / tr.length);
    value = value + (tr.to - value) * ease(p);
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
  headerFont: number;
  gutterWidth: number;
  barWidth: number;
  barGap: number;
  codeFont: number;
  lineHeight: number;
  codeX: number;
  codeTop: number;
  maxChars: number;
  maxLines: number;
  widestTitle: string;
  scale: number;
}

function computeMetrics(params: CodeParams, versions: readonly ResolvedVersion[], area: { x: number; y: number; width: number; height: number }): CardMetrics {
  const scale = Math.max(1, Math.min(area.width / 1920, area.height / 918));
  const outerMargin = 20 * scale;
  const pad = 28 * scale;
  const cardWidth = Math.max(100, area.width - 2 * outerMargin);
  const showHeader = versions.some((v) => v.spec.title !== '');
  const titles = versions.map((v) => v.spec.title);
  const widestTitle = titles.reduce((best, cur) => (monoTextWidth(cur, 1) > monoTextWidth(best, 1) ? cur : best), '');
  const maxTitleEm = monoTextWidth(widestTitle, 1);
  const headerRoom = Math.max(40, cardWidth - 2 * pad);
  const headerFont = showHeader ? Math.min(HEADER_FONT * scale, headerRoom / Math.max(maxTitleEm, 1e-6)) : 0;
  const headerHeight = showHeader ? Math.round((HEADER_FONT * 1.35 + 16) * scale) : 0;

  const maxLines = Math.max(1, ...versions.map((v) => v.lines.length));
  const maxChars = Math.max(1, ...versions.flatMap((v) => v.lines.map((l) => l.text.length)));
  const maxCodeEm = Math.max(1, ...versions.flatMap((v) => v.lines.map((l) => monoTextWidth(l.text, 1))));
  const maxLineNum = Math.max(1, ...versions.flatMap((v) => v.lines.map((l) => l.lineNumber)));
  const numDigits = String(maxLineNum).length;

  const availHeight = Math.max(80, area.height - 2 * outerMargin - headerHeight - 2 * pad);
  const barWidth = 5 * scale;
  const barGap = 12 * scale;
  const gutterCols = params.lineNumbers ? numDigits + 1.5 : 0;
  const innerWidth = Math.max(60, cardWidth - 2 * pad - barWidth - barGap);
  const fitByWidth = innerWidth / (maxCodeEm + gutterCols * MONO_ADVANCE);
  const fitByHeight = availHeight / (maxLines * LINE_HEIGHT_RATIO);
  const codeFont = Math.min(MAX_CODE_FONT * scale, fitByWidth, fitByHeight);
  const lineHeight = codeFont * LINE_HEIGHT_RATIO;
  const gutterWidth = params.lineNumbers ? gutterCols * codeFont * MONO_ADVANCE : 0;
  const contentHeight = maxLines * lineHeight;
  const cardHeight = Math.min(area.height - 2 * outerMargin, headerHeight + 2 * pad + contentHeight);
  const x = Math.round(area.x + (area.width - cardWidth) / 2);
  const y = Math.round(area.y + (area.height - cardHeight) / 2);
  const codeX = x + pad + barWidth + barGap + gutterWidth;
  const codeTop = y + headerHeight + (cardHeight - headerHeight - contentHeight) / 2;

  return { x, y, width: cardWidth, height: cardHeight, pad, headerHeight, headerFont, gutterWidth, barWidth, barGap, codeFont, lineHeight, codeX, codeTop, maxChars, maxLines, widestTitle, scale };
}

interface LineStyle {
  metrics: CardMetrics;
  palette: Record<TokenKind, string>;
  lineNumFill: string;
  showLineNumbers: boolean;
}

function spansOf(tokens: readonly Token[], palette: Record<TokenKind, string>): TextSpan[] {
  return tokens.map((t) => ({ text: t.text, fill: palette[t.kind] }));
}

function lineNode(line: SourceLine, yBaseline: number, style: LineStyle): DisplayNode[] {
  const { metrics, palette, lineNumFill, showLineNumbers } = style;
  const nodes: DisplayNode[] = [];
  if (showLineNumbers) {
    nodes.push({
      kind: 'text',
      x: metrics.codeX - metrics.codeFont * MONO_ADVANCE * 1.1,
      y: yBaseline,
      lines: [String(line.lineNumber)],
      fontSize: metrics.codeFont,
      align: 'end',
      fill: lineNumFill,
      mono: true,
    });
  }
  if (line.text.length > 0) {
    nodes.push({
      kind: 'text',
      x: metrics.codeX,
      y: yBaseline,
      lines: [line.text],
      fontSize: metrics.codeFont,
      fill: palette.plain,
      mono: true,
      spans: spansOf(line.tokens, palette),
    });
  }
  return nodes;
}

/** Wrap highlight/tint rects in their own group so Excalidraw never binds sibling text nodes inside them. */
function highlightRects(metrics: CardMetrics, top: number, height: number, bandBg: string, opacity: number, accentBar?: string): DisplayNode {
  const rects: DisplayNode[] = [
    {
      kind: 'rect',
      x: metrics.x + 5 * metrics.scale,
      y: top,
      width: metrics.width - 10 * metrics.scale,
      height,
      fill: bandBg,
      opacity,
      plain: true,
    },
  ];
  if (accentBar !== undefined) {
    rects.push({
      kind: 'rect',
      x: metrics.x + metrics.pad,
      y: top + 3 * metrics.scale,
      width: metrics.barWidth,
      height: Math.max(1, height - 6 * metrics.scale),
      radius: metrics.barWidth / 2,
      fill: accentBar,
      opacity,
      plain: true,
    });
  }
  return { kind: 'group', role: 'code-highlight', children: rects };
}

function headerText(metrics: CardMetrics, y: number, title: string, fill: string, opacity?: number): DisplayNode {
  return {
    kind: 'text',
    x: metrics.x + metrics.pad,
    y,
    lines: [title],
    fontSize: metrics.headerFont,
    fontWeight: 600,
    fill,
    mono: true,
    ...(opacity !== undefined ? { opacity } : {}),
  };
}

function baselineFor(index: number, metrics: CardMetrics): number {
  return metrics.codeTop + index * metrics.lineHeight + metrics.lineHeight * 0.5 + metrics.codeFont * 0.34;
}

/** Collect 0-based raw line indices needed for a single version slice, with the anchor markers it relies on. */
function addVersionNeededLines(
  spec: VersionSpec,
  rawText: string,
  out: Map<string, NeededSourceLines>,
): void {
  if (spec.range === undefined) {
    out.set(spec.file, 'all');
    return;
  }
  const prev = out.get(spec.file);
  if (prev === 'all') return;
  const parsed = parseSource(rawText, spec.file, spec.language);
  const sliced = resolveSelector(spec.range, {
    lines: parsed.lines,
    anchors: parsed.anchors,
    filePath: spec.file,
    label: 'range',
    scope: 'file',
  });
  if ('error' in sliced) {
    out.set(spec.file, 'all');
    return;
  }
  const keep = prev !== undefined ? new Set(prev.keep) : new Set<number>();
  const firstRaw = parsed.lines[sliced.start]!.lineNumber - 1;
  const lastRaw = parsed.lines[sliced.end]!.lineNumber - 1;
  for (let i = firstRaw; i <= lastRaw; i++) keep.add(i);
  // Markers bordering the slice may belong to an anchor inside it, and are never drawn: a blank in their place would be.
  const isMarker = (i: number) => STANDALONE_START_RE.test(parsed.rawLines[i] ?? '') || STANDALONE_END_RE.test(parsed.rawLines[i] ?? '');
  for (let i = firstRaw - 1; isMarker(i); i--) keep.add(i);
  for (let i = lastRaw + 1; isMarker(i); i++) keep.add(i);
  // Keep any standalone etoki:start / etoki:end markers referenced by an @anchor range.
  if (typeof spec.range === 'string' && spec.range.startsWith('@')) {
    for (const rawIdx of parsed.anchorRawLines.get(spec.range.slice(1)) ?? []) keep.add(rawIdx);
  } else if (typeof spec.range === 'object') {
    for (const ep of [spec.range.from, spec.range.to]) {
      if (typeof ep === 'string' && ep.startsWith('@')) {
        for (const rawIdx of parsed.anchorRawLines.get(ep.slice(1)) ?? []) keep.add(rawIdx);
      }
    }
  }
  const bridges = (kept: ReadonlySet<number>) => {
    const rawIndex = (i: number) => parsed.lines[i]!.lineNumber - 1;
    const texts = parsed.lines.map((l) => l.text);
    return new Map([...multiLineBridges(texts, parsed.language, (i) => kept.has(rawIndex(i)))].map(([i, text]) => [rawIndex(i), text]));
  };
  out.set(spec.file, { keep, bridges });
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
  neededLines({ params, sources }) {
    const needed = new Map<string, NeededSourceLines>();
    for (const spec of versionSpecs(params)) {
      const raw = sources[spec.file];
      if (raw !== undefined) addVersionNeededLines(spec, raw, needed);
    }
    return Object.fromEntries(needed);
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
    const { versions, elementIds } = resolveAllVersions(params, sources);
    for (const v of versions) {
      for (const p of v.problems) findings.push({ problem: p });
    }
    if (findings.length > 0) return findings;

    const showCues: { cue: ResolvedCue; beatId: string }[] = [];
    let prevShowEnd = -Infinity;
    let prevShowVersion = '';
    for (const beat of beats) {
      for (const cue of beat.cues) {
        if (cue.action !== 'show') continue;
        const len = showLength(cue.args);
        if (cue.time < prevShowEnd - 1e-6) {
          const left = `${Math.ceil((prevShowEnd - cue.time) * 100 - 1e-6) / 100}s`;
          findings.push({
            beat: beat.id,
            problem: `{show ${cue.args[0]}} starts before the previous {show ${prevShowVersion}} finishes (${left} left); wait for it to finish or shorten its duration`,
          });
        }
        prevShowEnd = cue.time + len;
        prevShowVersion = cue.args[0]!;
        showCues.push({ cue, beatId: beat.id });
        const over = cue.time + len - beat.settled;
        if (over > 1e-6) {
          const need = `${Math.ceil(over * 100 - 1e-6) / 100}s`;
          findings.push({ beat: beat.id, problem: `{show ${cue.args[0]}} is still transitioning when the Beat ends (${need} left); add that much to the Beat's "hold" or use a shorter duration` });
        }
      }
    }

    // Per-Cue active-version validation (covering highlight, pulse, dim, appear, hide, and focus).
    const allShows = showCues.map((s) => s.cue).sort((a, b) => a.time - b.time || a.order - b.order);
    const elementSet = new Set(elementIds);
    for (const beat of beats) {
      for (const cue of beat.targeted ?? []) {
        const dot = cue.key.indexOf('.');
        if (dot === -1) continue;
        const elId = cue.key.slice(dot + 1);
        if (!elementSet.has(elId)) continue;
        const { to: active } = versionStateAt(versions, allShows, cue.time);
        if (active.spanById.has(elId)) continue;
        const homeVersions = versions.filter((v) => v.spanById.has(elId)).map((v) => v.spec.id);
        findings.push({
          beat: beat.id,
          problem: `line "${elId}" is not in version "${active.spec.id}" (it exists in: ${homeVersions.join(', ')}); switch versions before targeting it or add "${elId}" to "${active.spec.id}"`,
        });
      }
    }

    // Check that no settled Beat leaves a new version dimmed because the spotlighted line came from an older version.
    const spotlightEvents: { time: number; order: number; action: 'undim' | 'restore'; elId?: string }[] = [];
    for (const beat of beats) {
      for (const cue of beat.targeted ?? []) {
        const dot = cue.key.indexOf('.');
        if (dot === -1) {
          if (cue.action === 'dim') spotlightEvents.push({ time: cue.time, order: cue.order, action: 'restore' });
        } else {
          const elId = cue.key.slice(dot + 1);
          if (elementSet.has(elId) && cue.action === 'dim') {
            spotlightEvents.push({ time: cue.time, order: cue.order, action: 'undim', elId });
          }
        }
      }
    }
    spotlightEvents.sort((a, b) => a.time - b.time || a.order - b.order);
    for (const beat of beats) {
      let spotlighted = new Set<string>();
      for (const ev of spotlightEvents) {
        if (ev.time > beat.settled) break;
        if (ev.action === 'restore') spotlighted.clear();
        else spotlighted.add(ev.elId!);
      }
      if (spotlighted.size === 0) continue;
      const { to: active } = versionStateAt(versions, allShows, beat.settled);
      const surviving = [...spotlighted].filter((id) => active.spanById.has(id));
      if (surviving.length === 0) {
        const names = [...spotlighted].join(', ');
        const instId = beat.targeted?.find((c) => c.key.includes('.'))?.key.split('.')[0] ?? 'code';
        findings.push({
          beat: beat.id,
          problem: `line ${names} is dimmed as the spotlight, leaving version "${active.spec.id}" dimmed after switching; restore with "{${instId} dim}" when switching versions`,
        });
      }
    }

    // Check readable code & header sizes on the Stage.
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
      if (metrics.headerHeight > 0 && metrics.headerFont < minFont - 0.05) {
        findings.push({
          problem: `title "${metrics.widestTitle}" needs ${metrics.headerFont.toFixed(1)} px text to fit the card header, below the ${Math.round(minFont)} px readable minimum for ${output.width}×${output.height}; pass a shorter "title" or give this instance a larger "area"`,
        });
      }
    }

    return findings;
  },
  draw(context: DrawContext<CodeParams>) {
    const { params, area, cues, state, time, sources = {} } = context;
    const kit = kitOf(context);
    const { versions, elementIds } = resolveAllVersions(params, sources);
    const metrics = computeMetrics(params, versions, area);
    const instCues = cues();
    const { from, to, progress, settled } = versionStateAt(versions, instCues, time);
    const showCues = instCues.filter((c) => c.action === 'show');

    const panelGround = kit.styled ? (kit.material.ground?.(kit.look, kit.look.surface, false) ?? kit.look.surface) : kit.look.surface;
    const dividerStroke = mixColour(kit.look.ink, panelGround, 0.78);
    const headerFill = readable(mixColour(kit.look.ink, panelGround, 0.2), panelGround, 4.5);
    const lineNumFill = readable(mixColour(kit.look.ink, panelGround, 0.42), panelGround, 4.5);
    const highlightBg = mixColour(panelGround, kit.look.accent, 0.16);
    const addTintBg = mixColour(panelGround, toneOf(kit.look, 2), 0.18);
    const removeTintBg = mixColour(panelGround, kit.look.warning, 0.18);
    const accentBar = readable(kit.look.accent, panelGround, 3.2);
    const palette = syntaxPalette(kit.look, panelGround);
    const hiPalette = syntaxPalette(kit.look, highlightBg);
    const hiLineNumFill = readable(mixColour(kit.look.ink, highlightBg, 0.42), highlightBg, 4.5);

    const baseLineStyle: LineStyle = { metrics, palette, lineNumFill, showLineNumbers: params.lineNumbers };
    const hiLineStyle: LineStyle = { metrics, palette: hiPalette, lineNumFill: hiLineNumFill, showLineNumbers: params.lineNumbers };

    // Wrap the card rect in its own group so Excalidraw never binds sibling header/code text nodes to it.
    const children: DisplayNode[] = [
      {
        kind: 'group',
        role: 'code-card',
        children: [
          {
            kind: 'rect',
            x: metrics.x,
            y: metrics.y,
            width: metrics.width,
            height: metrics.height,
            radius: 18 * metrics.scale,
            fill: kit.look.surface,
            stroke: mixColour(kit.look.ink, panelGround, 0.65),
            strokeWidth: 2 * metrics.scale,
          },
        ],
      },
    ];

    if (metrics.headerHeight > 0) {
      const headerY = metrics.y + metrics.headerHeight * 0.56;
      const showCrossfade = !settled && from.spec.title !== to.spec.title;
      const headerNodes: DisplayNode[] = showCrossfade
        ? [headerText(metrics, headerY, from.spec.title, headerFill, 1 - ease(progress)), headerText(metrics, headerY, to.spec.title, headerFill, ease(progress))]
        : [headerText(metrics, headerY, to.spec.title, headerFill)];
      children.push({ kind: 'group', role: 'code-header', children: headerNodes }, {
        kind: 'line',
        points: [
          [metrics.x, metrics.y + metrics.headerHeight],
          [metrics.x + metrics.width, metrics.y + metrics.headerHeight],
        ],
        stroke: dividerStroke,
        strokeWidth: 1.5 * metrics.scale,
      });
    }

    const ctxDim = contextDimAt(versions, showCues, elementIds, cues, time);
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
          if (lit > 0.01) groupChildren.push(highlightRects(metrics, bandTop, bandHeight, highlightBg, lit, accentBar));
          const style = lit > 0.4 ? hiLineStyle : baseLineStyle;
          for (let j = span.start; j <= span.end; j++) {
            groupChildren.push(...lineNode(to.lines[j]!, baselineFor(j, metrics), style));
          }
          children.push({ kind: 'group', id: span.id, children: groupChildren });
          i = span.end + 1;
        } else {
          const nodes = lineNode(to.lines[i]!, baselineFor(i, metrics), baseLineStyle);
          children.push(
            ctxOpacity < 0.999
              ? { kind: 'group', opacity: ctxOpacity, ...(ctxDim > 0.01 ? { dimmed: true as const } : {}), children: nodes }
              : { kind: 'group', role: 'code-line', children: nodes },
          );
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
    // Named line Elements keep their id, state, and highlight bands throughout the transition.
    const diff = diffLines(from.lines, to.lines);
    const removeOpacity = progress <= 0.14 ? 1 : progress >= 0.42 ? 0 : 1 - ease(clamp01((progress - 0.14) / 0.28));
    const removeTintOpacity = removeOpacity;
    const slide = ease(clamp01((progress - 0.28) / 0.50));
    const addOpacity = progress <= 0.58 ? 0 : progress >= 0.88 ? 1 : ease(clamp01((progress - 0.58) / 0.30));
    const addTintOpacity = progress <= 0.58 ? 0 : Math.sin(Math.PI * clamp01((progress - 0.58) / 0.42));

    const toSpanByLine = new Map<number, ResolvedSpan>();
    for (const span of to.spans) {
      for (let i = span.start; i <= span.end; i++) toSpanByLine.set(i, span);
    }
    const fromSpanByLine = new Map<number, ResolvedSpan>();
    for (const span of from.spans) {
      for (let i = span.start; i <= span.end; i++) fromSpanByLine.set(i, span);
    }

    const incomingBuckets = new Map<string, { lines: DisplayNode[]; minTop: number; maxBottom: number; lit: number; hasStay: boolean }>();
    const departingBuckets = new Map<string, { lines: DisplayNode[]; minTop: number; maxBottom: number; lit: number; hasStay: boolean }>();
    const pushBucket = (map: Map<string, { lines: DisplayNode[]; minTop: number; maxBottom: number; lit: number; hasStay: boolean }>, spanId: string, top: number, node: DisplayNode, isStay = false) => {
      const elState = state(spanId);
      const lit = Math.min(1, Math.max(elState.highlight, elState.pulse));
      let bucket = map.get(spanId);
      if (bucket === undefined) {
        bucket = { lines: [], minTop: top, maxBottom: top + metrics.lineHeight, lit, hasStay: isStay };
        map.set(spanId, bucket);
      } else {
        bucket.minTop = Math.min(bucket.minTop, top);
        bucket.maxBottom = Math.max(bucket.maxBottom, top + metrics.lineHeight);
        if (isStay) bucket.hasStay = true;
      }
      bucket.lines.push(node);
    };

    const freeNodes: DisplayNode[] = [];
    for (const entry of diff) {
      if (entry.kind === 'remove') {
        if (removeOpacity <= 0.01) continue;
        const top = metrics.codeTop + entry.fromIndex * metrics.lineHeight;
        const base = baselineFor(entry.fromIndex, metrics);
        const fromSpan = fromSpanByLine.get(entry.fromIndex);
        const lineNodes: DisplayNode[] = [
          highlightRects(metrics, top, metrics.lineHeight, removeTintBg, removeTintOpacity),
          ...lineNode(entry.from, base, baseLineStyle),
        ];
        if (fromSpan !== undefined && !to.spanById.has(fromSpan.id)) {
          pushBucket(departingBuckets, fromSpan.id, top, {
            kind: 'group',
            role: 'code-line-removed',
            opacity: removeOpacity,
            children: lineNodes,
          });
        } else {
          freeNodes.push({
            kind: 'group',
            role: 'code-line-removed',
            opacity: removeOpacity * ctxOpacity,
            ...(ctxDim > 0.01 ? { dimmed: true as const } : {}),
            children: lineNodes,
          });
        }
      } else if (entry.kind === 'add') {
        if (addOpacity <= 0.01) continue;
        const top = metrics.codeTop + entry.toIndex * metrics.lineHeight;
        const base = baselineFor(entry.toIndex, metrics);
        const toSpan = toSpanByLine.get(entry.toIndex);
        const style = toSpan !== undefined && Math.min(1, Math.max(state(toSpan.id).highlight, state(toSpan.id).pulse)) > 0.4 ? hiLineStyle : baseLineStyle;
        const lineNodes: DisplayNode[] = [
          ...(addTintOpacity > 0.01 ? [highlightRects(metrics, top, metrics.lineHeight, addTintBg, addTintOpacity)] : []),
          ...lineNode(entry.to, base, style),
        ];
        if (toSpan !== undefined) {
          pushBucket(incomingBuckets, toSpan.id, top, {
            kind: 'group',
            role: 'code-line-added',
            opacity: addOpacity,
            children: lineNodes,
          });
        } else {
          freeNodes.push({
            kind: 'group',
            role: 'code-line-added',
            opacity: addOpacity * ctxOpacity,
            ...(ctxDim > 0.01 ? { dimmed: true as const } : {}),
            children: lineNodes,
          });
        }
      } else {
        const yFrom = baselineFor(entry.fromIndex, metrics);
        const yTo = baselineFor(entry.toIndex, metrics);
        const base = yFrom + (yTo - yFrom) * slide;
        const topFrom = metrics.codeTop + entry.fromIndex * metrics.lineHeight;
        const topTo = metrics.codeTop + entry.toIndex * metrics.lineHeight;
        const top = topFrom + (topTo - topFrom) * slide;
        const toSpan = toSpanByLine.get(entry.toIndex);
        const style = toSpan !== undefined && Math.min(1, Math.max(state(toSpan.id).highlight, state(toSpan.id).pulse)) > 0.4 ? hiLineStyle : baseLineStyle;
        if (toSpan !== undefined) {
          pushBucket(incomingBuckets, toSpan.id, top, {
            kind: 'group',
            role: 'code-line-stay',
            children: lineNode(entry.to, base, style),
          }, true);
        } else {
          freeNodes.push({
            kind: 'group',
            role: 'code-line-stay',
            opacity: ctxOpacity,
            ...(ctxDim > 0.01 ? { dimmed: true as const } : {}),
            children: lineNode(entry.to, base, style),
          });
        }
      }
    }

    children.push(...freeNodes);
    for (const [spanId, bucket] of departingBuckets) {
      const groupChildren: DisplayNode[] = [];
      if (bucket.lit > 0.01) {
        groupChildren.push(highlightRects(metrics, bucket.minTop, bucket.maxBottom - bucket.minTop, highlightBg, bucket.lit * removeOpacity, accentBar));
      }
      groupChildren.push(...bucket.lines);
      children.push({ kind: 'group', id: spanId, children: groupChildren });
    }
    for (const [spanId, bucket] of incomingBuckets) {
      const groupChildren: DisplayNode[] = [];
      const bandOpacity = bucket.lit * (bucket.hasStay ? 1 : addOpacity);
      if (bandOpacity > 0.01) {
        groupChildren.push(highlightRects(metrics, bucket.minTop, bucket.maxBottom - bucket.minTop, highlightBg, bandOpacity, accentBar));
      }
      groupChildren.push(...bucket.lines);
      children.push({ kind: 'group', id: spanId, children: groupChildren });
    }
    return { kind: 'group', children };
  },
});
