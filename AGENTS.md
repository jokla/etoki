Read PLAN.md, GLOSSARY.md and docs/adr before any work. Use the glossary's terms.
Voice is generated locally (Kokoro), never by a cloud service.
Keep employer-internal names, docs and Models out of this repo; examples use generic names.

## Agent skills

### Issue tracker

GitHub Issues: specs and issues live in this repo's GitHub Issues, through the `gh` CLI. See `docs/agents/issue-tracker.md`.

### Triage labels

The five default roles, written as a `Status:` line in each issue. See `docs/agents/triage-labels.md`.

### Domain docs

Single context: `GLOSSARY.md` and `docs/adr/` at the repo root. See `docs/agents/domain.md`.
