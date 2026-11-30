# 15: Director skill

**What to build:** A Claude Code skill in the repo. Given source material (code, Markdown, any document), the Director proposes Chapters and Beats for the author to steer, writes the Model and Script, loops on `etoki check` until it passes, renders PNG Snapshots of each Beat and inspects them itself, then reviews with the author and applies plain-language change requests. It loads every project Plugin's Director notes and only ever edits Scripts and Models, never rendered files.

**Blocked by:** 03, 06, 08

**Status:** resolved

- [x] The skill's instructions cover the full loop above and point to the JSON Schema and Plugin Director notes
- [x] Tried by hand on at least one small source document, producing a project that passes `etoki check` and renders Snapshots; the transcript summary is recorded in the ticket's comments
- [x] A plain-language change request results in an edit to the Script, not to outputs

## Comments

**Implementation (ticket-15).** The skill is `.claude/skills/director/SKILL.md` (model-invoked, so "make an explainer from X" reaches it). Two CLI commands serve it: `etoki notes <project | script>` prints the Cue actions, every Component with its params JSON Schema (plus the graph's elements and their actions), every Model type's schema and each Plugin's Director notes verbatim; `etoki schema` prints the Script JSON Schema. `etoki snapshot --every-beat` adds the settled frame of every unmarked Beat (named after the Beat), so the Director inspects each Beat without marking every Beat as a Snapshot in the Script.

**Trial run, following only the skill.** Source: a five-line Markdown note about a link shortener (browser, web server, cache, database). Outline: Chapter `request` (Beats `ask`, `cache-hit`), Chapter `miss` (Beats `database`, `store`, `redirect`). Wrote `models/shortener.yaml` (plain graph data) and `scripts/shortener.yaml` (one `graph` instance drawing the Model). `etoki check` passed first time; `etoki snapshot --every-beat` wrote 5 PNGs.

- Inspecting the PNGs showed no connections at all: `flow` on a hidden connection does not show it. Fixed the Script with an `appear` before each `flow`; the skill now says only `appear` shows an element, connections included.
- The `redirect` Beat's PNG did not show the redirect (the check "the idea is visible on its own" failed). Handled as a plain-language change request, "show the redirect going back to the browser": added a `redirect` connection to the Model and `{redirect appear} {redirect flow}` to the Beat's narration. Check passed and the PNG showed the arrow back. Only the Script and Model changed; `out/` was regenerated.
- Tried `{browser-server focus}` to centre the off-centre first Beat: it zoomed in and cropped the web server. Reverted; the skill now says the off-centre early layout is expected and `focus` is a close-up that crops neighbours.
- Found, not fixed (graph, ticket 05): a connection's `label` is accepted but never drawn.

- 2026-11-30: Built and merged on month-one-captioned-explainer (all acceptance criteria met; tests pass).
