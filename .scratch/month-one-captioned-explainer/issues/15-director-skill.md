# 15: Director skill

**What to build:** A Claude Code skill in the repo. Given source material (code, Markdown, any document), the Director proposes Chapters and Beats for the author to steer, writes the Model and Script, loops on `etoki check` until it passes, renders PNG Snapshots of each Beat and inspects them itself, then reviews with the author and applies plain-language change requests. It loads every project Plugin's Director notes and only ever edits Scripts and Models, never rendered files.

**Blocked by:** 03, 06, 08

**Status:** ready-for-agent

- [ ] The skill's instructions cover the full loop above and point to the JSON Schema and Plugin Director notes
- [ ] Tried by hand on at least one small source document, producing a project that passes `etoki check` and renders Snapshots; the transcript summary is recorded in the ticket's comments
- [ ] A plain-language change request results in an edit to the Script, not to outputs
