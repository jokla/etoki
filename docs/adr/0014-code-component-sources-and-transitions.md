# Real source files, monospace bypass, and `show` for the `code` Component

Etoki's `code` Component explains real source files on disk while keeping `Component.draw` pure, deterministic, and offline in both Node and standalone HTML Presentations. Four decisions shape how it plugs into the engine:

- **Source text is loaded into `Scene.sources` at project-load time.** Components declare referenced text files via `textFiles(params)`; `loadProject` resolves them relative to the Script, normalizes line endings, embeds their text in `Scene.sources`, and tracks their paths in `project.sources` so `etoki preview` reloads on edit and portability checks warn about files outside the project folder. `draw()` never reads the filesystem. Once checks pass, lines outside every displayed `range` are blanked, so a Presentation never carries private code; anchor markers bordering an excerpt stay, and removed comment or string delimiters are bridged, so the picture is the same as from the full file.
- **`show` joins `CORE_ACTIONS` for named version transitions.** When a `code` instance declares ordered `versions`, `{code show fixed 0.8s}` transitions from the current version to the named one via an LCS line diff (sliding unchanged lines, fading removed lines out, fading added lines in, and settling cleanly to only the active version). `show` is distinct from `play` (continuous clock or video playback) and `reveal` (one-way growth).
- **Code text bypasses Style casing and tilt; cards keep the Style.** Display-list `Text` nodes gain `mono?: true` and `spans?: readonly TextSpan[]`, and `Rect` gains `plain?: true`. `dress()` skips `caps: true`, `askew`, and body/heading font-size scaling for `mono` text, and leaves `plain` rects untouched. Code always uses embedded JetBrains Mono (`EtokiMono`, 400 and 700, injected only when `Scene.sources` is non-empty), while the outer code card uses the Style's `slab`. Syntax colours derive from `look.ink` and `look.tones[0..4]`, each clamped via `readable(colour, surface, 4.5)` so every token passes readability checks on both light and dark Styles.
- **Lines are addressed by text match first, with line numbers and optional stripped anchors.** Scripts address named lines as ordinary Elements (`params.lines`) via exact substring match (surviving line shifts without editing the source), explicit 1-based line numbers or ranges, or optional in-file `etoki:<id>` / `etoki:start <id>`..`etoki:end <id>` comments stripped from the rendered code. `etoki check` fails when a file, anchor, line number, or match is missing, ambiguous, or overlapping.

## Considered Options

- **Reading files directly inside `draw()`:** breaks browser-side Presentation and render-page execution, which have no filesystem access.
- **Reading git refs (`HEAD~1`) instead of files on disk:** breaks self-contained project portability when a project folder is moved or shared without `.git`.
- **Reusing `reveal` or `play` instead of adding `show`:** reads awkwardly when switching back or replacing code and blurs their semantics.
- **Bundling Shiki/Prism TextMate grammars:** adds heavy bundle weight and requires mapping external themes onto all nine Styles instead of deriving contrast-clamped colours directly from `Look`.
- **Line numbers only or comment anchors only:** line numbers silently drift after edits; comment anchors force editing every file being explained.

## Consequences

Every `code` excerpt stays true to the real file it names and fails `etoki check` when the file or a referenced line changes incompatibly. Projects without `code` (or any `sources`) receive byte-identical SVG, fonts, and `@font-face` rules.
