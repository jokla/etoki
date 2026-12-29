Read PLAN.md, GLOSSARY.md and docs/adr before any work. Use the glossary's terms.
Voice is generated locally (Kokoro), never by a cloud service.
Keep employer-internal names, docs and Models out of this repo; examples use generic names.
Every change reaches `master` through a pull request: branch first, never commit to or merge into `master` locally. The author approves the squash merge.

## Agent skills

Where a workflow skill (`/implement`, `/implement-spec`) asks for `code-review`, use `mattpocock-skills:code-review`, not Claude Code's built-in one: it also checks the work against the issue's spec.

### Issue tracker

GitHub Issues: specs and issues live in this repo's GitHub Issues, through the `gh` CLI. See `docs/agents/issue-tracker.md`.

### Triage labels

The five default roles, applied as GitHub labels. See `docs/agents/triage-labels.md`.

### Domain docs

Single context: `GLOSSARY.md` and `docs/adr/` at the repo root. See `docs/agents/domain.md`.
