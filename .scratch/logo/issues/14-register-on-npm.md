# 14: Register the name on npm

**What to build:** The names `etoki` and `etoki-plugin-3d` on npm, as the author's. Not a release: a small placeholder each, as [PLAN.md](../../../PLAN.md) foresaw, with a README that says what Etoki is and that it is not out yet.

**Blocked by:** 13

**Status:** ready-for-human

- [ ] Both names are looked up again right before
- [x] An agent prepares both placeholders: `package.json` and README only, version 0.0.1, no command and no code of Etoki, and `npm pack --dry-run` lists nothing else. The repo's own `package.json` files stay `"private": true`
- [ ] The author reads what will be public, logs in to npm and runs `npm publish` for each, with two-factor sign-in on the account
- [ ] `docs/publishing.md` says that the names are taken, that the first real version must be above 0.0.1, and drops what no longer holds

Publishing is public and can hardly be undone, so the author does it and no agent does. npm may give a name away that only keeps others out, so a first real version should follow in good time; `docs/publishing.md` has the steps, and what to settle before.

## Comments

**23 December 2026:** both names were still free. The placeholders are in `out/npm-names/` (not in git), a `package.json` and a README each; `npm pack --dry-run` lists nothing else. Now the author publishes them.

**Later that day, the author:** not ready to publish yet, and not with their own email address, which npm shows with every package. The ticket stays open. Before publishing: an npm account with another address, and both names looked up again.
