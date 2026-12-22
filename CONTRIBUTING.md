# Working on Etoki

Read [PLAN.md](PLAN.md), [GLOSSARY.md](GLOSSARY.md) and the [decisions](docs/adr) first, and use the glossary's terms.

```bash
npm install
```

```bash
npm run build
```

```bash
node dist/etoki.mjs setup
```

This also installs what the Plugins in `plugins/` need: each is its own package, listed as an npm workspace. Run `npm install` at the root, not in a Plugin's folder. `setup` downloads Chromium, for the tests too; the voice model comes with the first voiced example.

Run the CLI with `node dist/etoki.mjs <command>`, or with `npm run etoki -- <command>`, which builds first.

## Examples

```bash
npm run etoki -- render examples/frame-scheduling/scripts/frame-scheduling.yaml
```

The outputs land in `examples/frame-scheduling/out/frame-scheduling/`. The examples name their Plugins by a path into this repo, so `check` suggests installing them by name; here that is as it should be.

## Tests

| Command | What it does |
| --- | --- |
| `npm test` | Everything but the install |
| `npm run typecheck` | Types |
| `npm run test:install` | Packs Etoki, creates a project outside the repo, moves it, installs it again and renders. With `-- voice` or `-- 3d` it does so with the voice, or with the 3D Plugin |

## Packages

`npm run pack` writes the two packages into `out/packages/`. `dist/` holds all that Etoki ships; the build copies the voice engine ([ADR 0008](docs/adr/0008-voice-engine-shipped-in-the-package.md)) and the Director into it, and writes the licences of others' code, stopping when one is missing. How to publish is in [docs/publishing.md](docs/publishing.md).
