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

`examples/smart-camera` shows a diagram, infographics and a 3D product in one Style. It needs the packages for Parts as code, which `npm install` at the root brings.

`examples/quieter-alerts` is one short Chapter of values that change on Cues: switches, a curve and figures, with made-up numbers.

`examples/retry-storm` is short and shows how pictures change: one that takes the place of another between two Chapters, and a diagram that goes from one Version to another.

`examples/sound-tour` lets you hear the music and the Sound effects: moods, all seven Scores, the fun Plugin and sounds of your own. It begins with `logo/intro`, the logo with its jingle and a title, which every explainer about Etoki itself can begin with. `examples/acme-parcel` is a short explainer with the logo, the sounds and the music of `examples/brand-plugin`.

`examples/what-is-etoki` is the showcase of Etoki itself, so far only its opening: the logo, which plays a Movement from its GLB.

## Adding a Style

A Style has two parts ([ADR 0009](docs/adr/0009-styles-applied-by-the-engine.md)): its look (name, colours, fonts) in `src/styles/looks.ts`, and its material, one file in `src/styles/materials/` with a function for each thing that is drawn. How it draws an Assembly is a line of numbers in `plugins/3d/src/drawing.ts`. The tests in `test/styles.test.ts` and `test/infographic.test.ts` then run for it by themselves: that it repeats exactly, stays above the captions, and has tones that can be told apart. Look at it too: `etoki styles examples/smart-camera/scripts/smart-camera.yaml`.

## Tests

| Command | What it does |
| --- | --- |
| `npm run verify` | The canonical local verification gate: runs `typecheck`, `npm test`, and `npm run test:browsers`. Takes about 4–5 minutes |
| `npm test` | Everything but the browsers and the install. With `ETOKI_TESTS=quick` before it, without the slow files that `test/slow.ts` names; with `ETOKI_TESTS=slow`, only those |
| `npm run test:browsers` | The Presentation in other browsers and on touch viewports: that it looks in Firefox and in WebKit (which Safari is built on) as it does in Chromium, moves evenly in Firefox, and passes phone/tablet Chromium and iPad WebKit touch playback, audio-clock, visual-SSIM, and planted-fault checks. Takes about 2 minutes |
| `npm run test:devices` | One Presentation on a phone or tablet: a tap starts it, the voice carries it through two Beats, it looks as in Chromium, and two planted faults are noticed. Without a device it tries itself in Chromium with touch |
| `npm run typecheck` | Types |
| `npm run test:install` | Packs Etoki, creates a project outside the repo, moves it, installs it again and renders. With `-- voice`, `-- 3d`, `-- flow` or `-- fun` it does so with the voice, or with that Plugin |

`npm test` takes about 2 minutes on 32 cores and uses half of them, as each worker starts browsers of its own. The tests with the real voice need the voice model: without it they are skipped, with a hint, but fail where `CI` is set. The examples in `examples/` are loaded by a test, new ones by themselves.

`npm run test:browsers` needs the voice model and, once, the browsers: `npx playwright install chromium firefox webkit`. On Linux, WebKit may also need `npx playwright install-deps webkit`, which asks for an administrator's password. Beats that look different are put into `out/browsers/`, next to what Chromium shows.

### On devices

`ETOKI_DEVICE` names the browser: `android` (an emulator, or a phone on the cable), `ios` and `safari` (both need a Mac), `firefox` or `chromium`. The scripts in `scripts/devices/` find or start the device first. `npm run test:devices` once without a device writes the Presentation that they open:

```bash
ETOKI_DEVICE_PAGE=out/devices/presentation.html bash scripts/devices/android.sh
```

What the device showed lands in `out/devices/<device>/`, beside the same frames from Chromium. This says nothing about smoothness: a simulator draws with the computer's processor.

### On GitHub

Every pull request runs `.github/workflows/ci.yml`: types, the quick tests and the browser tests, beside each other, in well under 10 minutes. A merge needs it to pass.

`.github/workflows/full.yml` runs the rest: the slow tests, nearly all of them renders of 3D, and one Presentation on a simulated iPhone, iPad and Android phone and in Safari on a Mac (`devices.yml`). It runs every night if `master` has changed, and opens an issue when it fails. **Give a pull request the label `full tests` to run it there too**, for a change to 3D, to how a Presentation plays, or to the voice. It only reports; look at it before you merge.

A new test file that takes more than about 30 seconds on GitHub belongs in `test/slow.ts`, unless nothing quicker covers the same. Both workflows are skipped in a private copy of the repo, where their minutes would cost money.

## Packages

`npm run pack` writes the three packages into `out/packages/`. `dist/` holds all that Etoki ships; the build copies the voice engine ([ADR 0008](docs/adr/0008-voice-engine-shipped-in-the-package.md)) and the Director into it, and writes the licences of others' code, stopping when one is missing. How to publish is in [docs/publishing.md](docs/publishing.md).
