<h1>
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="logo/word-dark.svg">
    <img src="logo/word.svg" alt="Etoki" height="88">
  </picture>
</h1>

Explainer videos as code, directed with AI.

Etoki turns something worth explaining (a pipeline, a workflow, a config, a piece of code) into a short explainer from one YAML **Script**. One Script renders into:

| Output | Use |
| --- | --- |
| Video (MP4) | Next to a doc page, for viewing on demand |
| One clip per Chapter, with a poster image | Dropped into PowerPoint slides to talk over |
| HTML Presentation | Presenting live, stepping Beat by Beat with the arrow keys |
| Snapshots (SVG, PNG, `.excalidraw`) | Stills for Markdown, PDFs and slides |
| Subtitles (`.vtt`) and `timeline.json` | Captions outside the video, and exact timings |

Narration can be spoken by a local voice (Kokoro), never a cloud service. Every Beat ends on a settled frame, so the video has natural pause points.

Terms such as Script, Beat, Cue and Model are defined in [GLOSSARY.md](GLOSSARY.md).

## Start

You need Node 22 or later. Etoki is tested on Linux only so far; macOS and Windows may work.

A Presentation is made for current Chrome, Edge and Firefox, and for Safari from iOS 18 on.

**Etoki is not on npm yet.** Get its package files, `etoki-<version>.tgz` and, for the official Plugins, `etoki-plugin-3d-<version>.tgz`, `etoki-plugin-flow-<version>.tgz` and `etoki-plugin-fun-<version>.tgz`, from someone who has them, or make them in a checkout with `npm install && npm run pack` (they land in `out/packages/`). With them in a folder `packages`:

```bash
npx -y --package=./packages/etoki-0.0.0.tgz etoki init my-video --packages ./packages
```

This creates the folder `my-video` with a small sample, and downloads what Etoki needs: npm packages (90 MB on disk), Chromium (130 MB, once) and the voice (330 MB, once). Then:

```bash
cd my-video
```

```bash
npx etoki render scripts/hello.yaml
```

The video, the Presentation and the rest are in `out/hello/`.

### Your own explainer

Open the folder in an AI assistant and ask for it:

> Make an explainer from ~/work/design.md, for people who are new to the team.

The **Director**, a skill that `init` puts in the project, does the rest: it proposes Chapters and Beats, writes the Script, looks at every Beat itself and changes what you ask for. It cannot hear the voice, so listen to the video before you share it. It is made and tried with Claude Code. GitHub Copilot, Codex, Cursor, Gemini CLI and others read the same kind of skill and should work.

To have it in every folder, not only in projects made with `init`, run this once in a project; the Director then creates projects itself:

```bash
npx etoki skill --user
```

### `init` options

- `--3d`: add the [3D Plugin](#the-3d-plugin), for products from CAD files or written as code (250 MB of packages instead of 90).
- `--flow`: add the [flow Plugin](#the-flow-plugin), for work that queues, jams and drains.
- `--fun`: add the [fun Plugin](#the-fun-plugin), for applause, a sad horn and the like.
- `--no-voice`: a silent project, without the voice's download.
- `--no-setup`: download neither Chromium nor the voice; `npx etoki setup` does it later.

## A project

A project is one folder:

```
etoki.yaml        # Plugins, theme, output size, voice, sound
scripts/*.yaml    # one explainer each
models/*.yaml     # data about the subject, reused by many Scripts
styles/*.yaml     # a Style of your own, if you make one
icons/*.svg       # icons of your own
sounds/*.wav      # Sound effects of your own
music/*.yaml      # Scores of your own
assets/           # videos, CAD files and fonts that Scripts show
SOURCES.md        # what the explainers were made from
package.json      # Etoki at a fixed version, and Plugins
vendor/           # Etoki's package files, while it is not on npm
out/              # everything rendered, one folder per Script
```

It can be moved, zipped or committed, and still works: whoever gets it runs `npm install` and `npx etoki setup`. Git ignores `node_modules/`, `out/` and `.etoki/`, a cache. `etoki check` says when something is named that lies outside the folder. Before you share a project, look through `SOURCES.md` and `assets/`: what an explainer shows was copied there.

**Read a project from someone else before you run it.** Plugins, and Parts written as code in `assets/*.ts`, are programs that run on your machine with your rights.

The smallest `etoki.yaml` is:

```yaml
etoki: 1
```

[What is Etoki?](examples/what-is-etoki) is an explainer of Etoki itself, and shows most of what it can do.
This repo has bigger [examples](examples); [CONTRIBUTING.md](CONTRIBUTING.md) says how to run them.

## Writing a Script

A Script is Chapters of Beats. Each Beat has narration (`say`), and Cues inside the narration change what is on screen as the words are said.

```yaml
etoki: 1
title: How a request is served
stage:
  - id: flow
    component: graph
    params:
      nodes:
        - { id: client, label: Client }
        - { id: api, label: API }
        - { id: db, label: Database }
      connections:
        - { from: client, to: api }
        - { from: api, to: db }

chapters:
  - id: request
    title: The request
    beats:
      - id: arrive
        say: >
          A {client appear} client sends a request {client-api appear} {client-api flow} to the {api appear} API.
      - id: lookup
        say: >
          The API {api-db appear} asks the {db appear} database {db highlight +0.3s} for the data.
        hold: 2s
        snapshot: database-lookup
```

- **Stage:** the Components shown, each with an `id`. Give each one a `model`, `params` or both, and an optional `area` of the frame.
- **Cue:** `{target action}`, written just before the word it fires on. The target is a Stage id or `id.element`, such as a node or connection. Add an offset at the end, such as `+0.3s`, to fire later. A Cue that takes no time (`{device view side 0s}`) on the Script's first word sets what the video opens with.
- **Actions:** elements start hidden, so make one `appear` before you `flow`, `highlight` or `pulse` it. The actions are `appear`, `hide`, `highlight`, `dim`, `pulse`, `flow`, `focus`, `move`, `reveal`, `play`, `show` and `grey`. Which elements support which action depends on the Component. `etoki check` tells you when a Cue uses one that isn't supported.
- **Moving:** name `places` on the instance (`places: { corner: { x: 0.8, y: 0, width: 0.2, height: 0.2 } }`) and send it there with `{logo move corner 1s}`, back with `{logo move home 1s}`. It goes as a whole, as large as fits. Moved into a corner, it stays in view while something else is explained.
- **Timing:** a Beat lasts its narration plus its `hold` (default `1s`). A Beat with no narration needs a fixed `duration`, such as `duration: 2s`.
- **Snapshots:** `snapshot: <name>` exports the Beat's settled frame as a Snapshot.

### From one picture to the next

`{all hide}` clears the stage: everything goes, except what appears on the same word. So one picture takes the place of another, between two Chapters or within one:

```yaml
say: "{all hide} {after appear} Now the other side of it."
```

The old picture goes first, in 0.25 s or as long as you say (`{all hide 0.5s}`), then the new one builds itself up. `{all hide 0s}` is a cut. To keep an instance, such as a logo, let it `appear` on that word too.

A diagram that changes does not have to be replaced: give the `graph` Versions, and `show` moves it from one to another.

```yaml
stage:
  - id: path
    component: graph
    params:
      versions: [before, after]        # the first one is shown at the start
      nodes:
        - { id: app, label: App }
        - { id: retry, label: Retry, in: before }
        - { id: limiter, label: Limiter, in: after }
        - { id: orders, label: Orders, note: { before: overloaded, after: steady }, tone: { before: 4, after: 2 } }
      connections:
        - { from: app, to: retry, in: before }
        - { from: retry, to: orders, in: before }
        - { from: app, to: limiter, in: after }
        - { from: limiter, to: orders, in: after }
```

`{path show after}` takes away what is only in `before`, then lets what stays glide to its new place, then brings in what is new. The steps overlap a little and take 1.8 s together, or the duration you give. `in` names one Version or a list, and what has none is always there. A label, note, icon, tone or lane can have one value for each Version. [examples/retry-storm](examples/retry-storm) uses both.

### Footage

`footage` shows a video, such as a screen recording, and plays it along with the narration:

```yaml
stage:
  - id: teardown
    component: footage
    visible: true
    params:
      file: ../assets/teardown.mp4   # MP4 with H.264 video, relative to the Script
      marks: { lid-off: 4.2s }       # moments a Cue can play up to
      fit: cover                     # fill the area; the default, contain, shows the whole video
```

`{teardown play lid-off}` plays from where the video stands up to that Mark, then freezes while the narration carries on. `{teardown play}` plays to the end. Components listed after the video in `stage` can lie over it. Add `sound: true` to hear the video's own sound while it plays. It is silent by default and once the video freezes. In a voiced project it plays quietly under the narration.

For a video in which somebody speaks or music plays, write `sound: alone`. The [Bed](#music-and-sound-effects) fades out before it, the video plays at its full level, and the Bed comes back after it. Put its play Cue after the last word of a Beat, with a `hold` as long as it plays; `etoki check` says so where the narration would speak over it.

The Presentation keeps the sound of all such videos in memory while it is open, about 23 MB per minute of video, whatever the size of the file. A few minutes in all are fine; ten or more may be too much for a phone.

Snapshots hold the video's frame as an image: in the SVG and, under the editable shapes, in the `.excalidraw` file.

The Presentation plays Footage as you step, with the video embedded in the HTML. Above 25 MB `render` warns and lists the largest items. For big videos, add this to `etoki.yaml`:

```yaml
presentation:
  footage: files   # default: embedded
```

The videos are then written to `<script>-footage/` next to the HTML. Share the two together. Opened from a web address, the page loads a video with `sound: true` a second time for its sound. On an iPad or iPhone, and in Safari, it stays silent until all of it is there.

Footage can also be drawn on an element of another instance that offers a surface, such as a Part of a 3D Assembly, instead of in an area. Give it `on: <instance>.<element>` and no `area`; `turn: 90` (or 180, 270) turns it clockwise on the surface. Its Cues stay the same:

```yaml
  - id: demo
    component: footage
    on: device.monitor
    visible: true
    params: { file: ../assets/demo.mp4 }
```

Such a video stays embedded in the Presentation even with `footage: files`, and `render` says so: browsers do not let a page opened from disk draw a video from a file next to it on a 3D surface.

Run `etoki schema` for the full JSON Schema of a Script. Run `etoki notes <project>` for every Component, its params and elements, the Model types, and each Plugin's notes.

## Commands

| Command | What it does |
| --- | --- |
| `etoki init <folder>` | Creates a project, installs it and does `setup`. See [Start](#start). |
| `etoki setup` | Downloads what is missing: Chromium and, with a voice, the voice model; with a Bed, the recorded instruments it plays. |
| `etoki skill` | Writes the Director into the project, or with `--user` for all of yours. Run it again after updating Etoki. |
| `etoki check <script.yaml>` | Lists every problem (Script, Models, Cues, layout, and settled-frame readability) with how to fix it, plus non-blocking suggestions (such as low contrast, overlapping labels, or portability hints). Exits non-zero if there are any problems. `--sound` also makes the [Bed and Sound effects](#music-and-sound-effects) and measures them. |
| `etoki render <script.yaml>` | Checks, then writes every output into `<project>/out/<script>/`. |
| `etoki preview <script.yaml>` | Serves the Presentation at `http://127.0.0.1:<port>/` and reloads it when the Script, a Model, a Plugin or a video is saved. |
| `etoki snapshot <script.yaml> [name...]` | Exports only the Snapshots. `--every-beat` adds every Beat's settled frame. |
| `etoki schema` | Prints the JSON Schema of a Script, or with `score` that of a Score. |
| `etoki notes <project>` | Prints what the project offers a Script author. |
| `etoki styles [script.yaml]` | Lists the Styles. With a Script, draws one of its Beats in each, all on one picture, into `out/styles/<script>/` (`--beat <id>` chooses the Beat). |
| `etoki icons [words]` | Finds icons by name or by what they are for. |
| `etoki parts <model.yaml>` | Writes a sheet of a Model, made by its Plugin (for a 3D Assembly, a Part sheet: a numbered picture of its Parts and a list with names, sizes, triangles, unclaimed shapes and the Movements in the file), into `out/parts/<model>/`. |

`render` options:
- `--out <folder>`: write somewhere else.
- `--only video,clips,presentation,snapshots,vtt,timeline`: write only some outputs.
- `--no-captions`: no captions burnt into the video.
- `--gpu`: draw on the graphics card (see [Software or graphics card](#software-or-graphics-card)).
- `--no-voice`: no narration, same timing. Footage with `sound: true` is still heard.

## Voice

Add a `voice` section to `etoki.yaml` and every Beat is spoken by Kokoro, on your machine:

```yaml
voice:
  name: af_heart      # optional, this is the default
  speed: 1            # 0.5 to 2
  moods: true         # optional: the voice follows the moods of the music
  pronounce:
    GPU: gee pee you
    kubectl: /kjˈub kəntɹˈOl/
```

- **Timing follows the voice.** Each Cue fires on its spoken word, and the karaoke captions highlight words as they are said. A Beat lasts its speech plus its hold. Run `etoki check` after editing narration: it lists each Beat's length and catches a Cue that the speech has pushed out of its Beat.
- **Voices:** `af_heart`, `af_alloy`, `af_aoede`, `af_bella`, `af_jessica`, `af_kore`, `af_nicole`, `af_nova`, `af_river`, `af_sarah`, `af_sky` (female), and `am_adam`, `am_echo`, `am_eric`, `am_fenrir`, `am_liam`, `am_michael`, `am_onyx`, `am_puck`, `am_santa` (male). US English only.
- **Feeling:** with `moods: true` the voice follows the `music: { mood: … }` of the Script, also without `sound`: slower and lower when it is `calm`, quick and flat when `tense`, more lively when `bright` or `lively`. `voice: { mood: curious, speed: 1.1 }` on a Beat says it for that Beat alone. It stays the same voice, for Kokoro has no setting for emotions such as laughing or whispering. An exclamation or question mark does the rest.
- **Pronunciations:** map a word as written to what the voice should say. The value can be plain words, or Kokoro phonemes between slashes. Captions keep the written word, and matching ignores punctuation attached to the word.
- **Outputs:** the video and each Chapter clip get the voice track. In the Presentation the voice is on; press V to turn it off.
- **Cache:** speech is cached per Beat in `<project>/.etoki/voice/`, so only new or edited Beats are spoken again. Committing that folder is optional; it lets CI render without the model.
- **Model:** the Kokoro model is downloaded once into `~/.cache/etoki/voice/`. On an offline machine, copy the files into a folder and set `ETOKI_VOICE_MODEL=<folder>`.

Narration text never leaves your machine. The only download is the model itself.

## Music and Sound effects

Off by default. Add `sound` to `etoki.yaml` for a **Bed**, quiet music that makes room for the voice, and **Sound effects**, short sounds for the few events that matter:

```yaml
sound:
  bed:
    score: acoustic-jazz    # or another from the table below, or a file: music/launch.yaml
    key: G major            # optional: another key of the same mode
  effects:
    engine: sfz             # recorded (default); modal: calculated, no recordings; none
```

| Score | Sounds like | Download, once |
| --- | --- | --- |
| `acoustic-jazz` | bass, brushes, piano and vibraphone, F major; the one to start with | 175 MB |
| `sunny-trio` | a light bossa for piano, bass and brushes, G major | 175 MB |
| `warm-groove` | electric piano, bass, soft drums and guitar, relaxed, E♭ major | 40 MB |
| `tiny-planets` | playful wonder: marimba, plucked strings, soft synthesizers, C major | 142 MB |
| `cinematic-orchestral` | an orchestra with a little magic, G major | 231 MB |
| `minimal-piano` | a warm upright piano, D major; more like a soundtrack | 73 MB |
| `analog-synth-pulse` | 1980s synthesizers, A minor to C major; more like a soundtrack | none |

- **In the Script,** `music: { mood: curious }` on a Chapter says how it feels (`calm`, `curious`, `tense`, `bright`, `lively` or `resolve`), and the same on a Beat changes it there. `music: { reveal: big }` on a Beat that answers a question lets the Bed lead up to its first word (`small`, `medium` or `big`), and `density: sparse` lets part of the band rest from the Beat's first word on. `{sound success}` plays a Sound effect on a word, and nothing else does: `pop`, `switch`, `success`, `error`, `tick`, `transition`, `shutter`, `latch`, `servo`, `typing`, `delete` or `ring`, one of the [fun Plugin](#the-fun-plugin), or [one of your own](#your-own-sounds). It begins exactly with the Cue beside it. `{sound typing 2s}` plays only the first 2 s of a long one and lets it die away.
- **The mix:** the voice is at −16 LUFS; the Bed goes down under it and under every Sound effect, comes up in pauses, and winds down to a last chord just after the last word. The last Beat is held until that has died away, so the explainer gets a few seconds longer.
- **Your own music:** the Director can write a **Score** ([composing.md](.claude/skills/director/composing.md)), or name a finished WAV with `bed: { file: assets/music.wav }`.
- **In the Presentation** the Bed goes on for as long as you talk, and changes with the story as you step on. With Autoplay, and in the last Beat, it is the video's own, ending included. Press B to turn it and the Sound effects off. `etoki preview` keeps to the first way throughout, to stay quick.
- **Instruments** are downloaded once into `~/.cache/etoki/sound/`, each file checked; Scores share what they have in common. On an offline machine, copy that folder and set `ETOKI_SOUND_FILES=<folder>`. They are CC0 or MIT, so your videos need no credit.
- **The notes:** `out/<script>/sound/` has the Bed and the Sound effects as MIDI files, and the plan of what is heard when.

The same project always gives the same sound, to the byte. [examples/sound-tour](examples/sound-tour) lets you hear nearly all of this in one explainer.

### Your own sounds

**In a project,** put a WAV file into `sounds/`: `sounds/door-bell.wav` is `{sound door-bell}`. Names are lowercase letters, digits and dashes. For an MP3 or another format, `etoki check` prints the command that converts it.

**For all projects of a company,** put them into a [Plugin](#plugins), with nothing to list: `sounds/chime.wav` in the Plugin `acme` is `{sound acme/chime}`, `music/morning.yaml` is the Score `acme/morning`, and `music/theme.wav` is finished music. Keep the Plugin in a private git repository or npm registry, and it stays yours. [examples/brand-plugin](examples/brand-plugin) is one to copy, and [examples/acme-parcel](examples/acme-parcel) uses it: its logo plays first, and the music begins after it.

**In the place of Etoki's,** so that every `{sound success}` in every Script is your brand's:

```yaml
plugins:
  - etoki-plugin-acme
sound:
  bed: { score: acme/morning }    # or finished music: { file: acme/theme }
  effects:
    replace: { success: acme/chime }
```

Your sounds are played as loud as Etoki's, and silence at their start is left out, so that they are heard on their Cue. Nothing else about them is changed, their pitch included: with a Score in another key, set `bed.key` to one that fits them. One that would go on after the video ends dies away before that; with a length, as in `{sound rain 4s}`, the last picture stays until it has been heard.

**Use only sounds you may pass on.** They are inside every video and Presentation that you share.

## Presentation keys

| Key | Action |
| --- | --- |
| → / Page Down | Next step |
| Space | While a Beat plays, or Autoplay waits after one, pause it (picture, voice and Footage), or continue it from the same moment; else next step |
| ← / Page Up | Back to the end of the previous Beat; with Autoplay on, plays that Beat again |
| Home | Back to the start |
| A | Autoplay on or off |
| V | Voice on or off (on by default) |
| B | Bed and Sound effects on or off (on by default), in a project with `sound` |
| C | Captions on or off |
| N | Show or hide the notes |
| M | Show or hide the Beat outline |
| D | Show or hide the debug view |

An Assembly in 3D turns when you drag it with the mouse or swipe it with a finger, and grows or shrinks with the wheel or a pinch. Taking hold of it while a Beat plays, or while Autoplay waits, pauses, so it is only turned by hand while the Script stands still; a sign on the stage says "drag to turn", and in a Pause a drag or pinch starting anywhere on the stage turns or zooms it. The next step (a key, tap or button), or continuing a paused Beat, glides back to the Script's camera while the Beat goes on, and so does autoplay when it starts a Beat. Where a device cannot draw 3D, or loses it, the Presentation shows a still of each Beat's settled picture instead; they add a few kilobytes per Beat to the HTML.

A click on the stage pauses a playing Beat, and another continues it; before and after a Beat a click does nothing. With Autoplay on, its wait after a Beat is paused and continued in the same ways, and goes on with what was left of it. On a phone or tablet, a tap pauses and continues the same way, and before and after a Beat it steps on. The end of a drag, swipe or pinch does neither, and none of them changes the Beat: pick one in the Beat outline for that. Autoplay is on from the start on a touch screen, but waits for the first tap, so that the Presentation then plays through; to present one Beat at a time, turn it off in the Beat outline. On a small screen, ↺ (restart from the beginning), Play/Pause and ☰ (Beat outline) buttons sit next to the stage. Play/Pause does what Space does, is highlighted while the Script waits for it, and at the end becomes Play again. Held upright, the stage spans the full width with the notes and Beat outline below it. Held sideways, the stage fills the screen and ☰ opens the Beat outline over it, until you pick a Beat.

**On an iPad or iPhone,** open the HTML from a web address, in Safari or another browser. Tapping the file in Files, Mail or a chat app shows a preview that runs no scripts, so all it can show is a message saying so. To try it from your computer, serve its folder with `python3 -m http.server 8000` and open `http://<the computer's address>:8000/<name>.html` on the same network. That is enough for Footage embedded in the HTML, as it is by default. With `presentation: { footage: files }`, use a web server that can send a part of a file (range requests): Python's cannot, and in some browsers the videos then stand still.

**When it does not run smoothly,** press D, or add `#debug` to the address on a device without keys. The debug view shows the frames per second, how many came late and the slowest one, how often each picture is drawn and with how many pixels, and how many new pictures a second a playing video gives; below that, the same for each Beat played so far, and how often and for how long its video stopped, which the frames per second do not show. Footage of 30 frames a second is seen to jump in fast, wide movements, even where nothing is late: use 60 for those.

## Styles

A **Style** gives every explainer of a project the same look: diagrams, infographics, captions and 3D products. It is one line in `etoki.yaml`:

```yaml
theme:
  style: papercut
```

| Style | For |
| --- | --- |
| `plain` | Anything, when the content should speak alone. |
| `sketch` | Thinking aloud, teaching, first drafts: drawn by hand. |
| `diorama` | Systems and products: every part becomes a solid object. |
| `overprint` | Ideas and stories, with the warmth of a printed poster. |
| `aurora` | Software and launches, on a dark stage. |
| `papercut` | Warm introductions, nature, people, health. |
| `transit` | Flows with several ways through: follow one line. |
| `watercolour` | Teaching and early ideas, in a sketchbook. |
| `blueprint` | Engineering: how it is built, to the millisecond. |

To choose by looking at your own content, `etoki styles scripts/<name>.yaml` draws one of its Beats in all nine on one picture. Without a Style, Etoki draws plainly in the colours under [Theme and output size](#theme-and-output-size).

A Script says what things are, never how they look, so changing the Style changes nothing else:

```yaml
nodes:
  - { id: detector, label: Detector, icon: target, tone: 2 }
```

- **`icon`:** a name such as `camera` or `database`; `etoki icons <words>` finds one. All 5,000 outline icons of [Tabler](https://tabler.io/icons) are there as `tabler:<name>`. Your own go into `icons/<name>.svg` and come first: `<path>`s only, on a grid of 24 by 24, 2 wide, without colours.
- **`tone`:** a colour by number, 1 to 5. Give the same thing the same tone in all your videos. What has none gets one in turn.
- **`infographic`** is a Component for things that are not a diagram: `steps`, `cards`, a `list`, large `figures`, two sides to `compare`, or `switches` that are on or off. It lays itself out. `{<item> grey}` takes the colour out of an item that is past or off, and leaves it easy to read; `highlight`, `appear` or `show` brings the colour back.
- **`chart`** is a Component for amounts drawn to scale: `bars`, a `gauge` or `lines`, with named limits across them. Its values, and figures and switches, can change on a Cue: `value: { before: 28, after: 14 }` and `{load show after}`. A diagram changes [in the same way](#from-one-picture-to-the-next).

### Your own Style

Anything set in `theme` wins over the Style (`accent: "#0b5cad"`). For more, write a style file with only what differs, and name it with `style: styles/brand.yaml`:

```yaml
# styles/brand.yaml
extends: papercut
paper: "#fff7ec"
ink: "#2b2a33"
accent: "#0b5cad"
tones: ["#ef6a4c", "#2f9fc4", "#f7c948", "#5a9e6f", "#8d6bb5"]
fonts: { heading: brand-bold.woff2, body: plain }   # a file beside this one, or another Style's font
```

It may also have `surface`, `warning`, `caption`, `caps` (labels in capitals) and `fonts: { size, headingSize }`. Overprint takes three `inks` in place of `tones`, and mixes them. `etoki check` says when two tones look alike to a colour-blind viewer or text is hard to read, and proposes colours that work.

### 3D products

The Style also decides how a product is drawn. To keep the look of the CAD file instead, for all products or for one:

```yaml
# etoki.yaml
theme: { style: papercut, products: original }
```

```yaml
# models/device.yaml, whatever the project says
look: original      # or: styled
```

The Plugin's [Director notes](plugins/3d/DIRECTOR.md#styles) say how to give Parts tones and how to change the lines, light and shadows. A styled product takes nearly twice as long to draw in software as the original look. The Presentation draws on the viewer's graphics card; where that is too slow, a styled product is drawn rougher while it moves, and sharp again once it rests.

## Theme and output size

```yaml
theme:
  background: "#ffffff"
  ink: "#1f2a44"
  surface: "#eef2f8"
  accent: "#2457d6"
  warning: "#d1452c"
  caption: "#1f2a44"
  font: Inter            # or a font file such as fonts/brand.woff2
output:
  width: 1920
  height: 1080
  fps: 30
  renderer: software     # or gpu
```

Every field is optional, and the values above are the defaults. With a [Style](#styles), its colours and fonts take their place.

### Software or graphics card

By default Etoki draws in software, on the processor, and says so explicitly to the browser. The same project then gives the same video bytes on every machine, whatever graphics card and however many processor cores it has. The cores need Linux and its `taskset` command, which nearly every distribution has; where that is missing, `render` warns that the bytes of the videos can differ. A long 3D film can take many minutes this way.

For drafts, `output: renderer: gpu` in `etoki.yaml`, or `--gpu` on `etoki render` and `etoki snapshot`, draws on the graphics card instead: several times faster for 3D, but the files are not the same bytes on another machine, so `render` warns, and `timeline.json` records `"renderer": "gpu"`. Etoki asks the browser what it really drew with. If that is software (SwiftShader, llvmpipe and the like) or WebGL is missing, it stops with an error and writes nothing: it never falls back silently. The option does not change any system or driver setting.

## Plugins

Domain-specific Models and Components live in Plugins, outside the core. List them in `etoki.yaml` by local path, git URL or npm name:

```yaml
plugins:
  - ../pipeline-plugin
```

A Plugin is a folder with a `package.json` whose `etoki` field names its entry file and its Director notes. It can also bring [sounds and Scores](#your-own-sounds), as files in `sounds/` and `music/`. See [examples/pipeline-plugin](examples/pipeline-plugin) for one with a Model, four Components and a scheduler simulator, and [examples/what-is-etoki](examples/what-is-etoki) for one that draws scenes with its own icons. In a Style, a filled box is drawn the Style's way and loses its `stroke`: draw an outline that must stay as a second box with `fill: 'none'`.

A Component that draws with the core `graph`, as the pipeline Plugin's does, hands its own graph to `graph.elements` and `graph.draw`. For a graph with Versions, hand the hooks `checkCue`, `cueLength`, `brings` and `check` on in the same way; `show` then works and is checked as on the core diagram.

`etoki check` inspects every Beat's settled frame from the display list for small text, low contrast, overlapping labels or shapes, text leaving the Stage or camera view, empty Stages, and duplicate Element ids (see [ADR 0013](docs/adr/0013-settled-frame-readability-checks.md)). Small text, clipped text, empty Stages, and duplicate Element ids are problems (blocking renders); contrast and overlap estimates are printed as suggestions (`advice`) without blocking renders. A Component that breaks a readability rule on purpose may opt out with `unchecked: ['smallText' | 'contrast' | 'overlap' | 'outOfFrame']`, and miniature icon text or ornamental halos may carry `decorative: true` on `Text` or `Group`. Empty Stages and duplicate Element ids cannot be opted out.

Three more modules are optional, for a Plugin that shows something made from a file, such as a CAD model. [test/fixtures/plugins/stencil](test/fixtures/plugins/stencil) is a small one that uses the first two; [plugins/3d](plugins/3d) uses all three.

```json
"etoki": { "plugin": "plugin.ts", "notes": "DIRECTOR.md", "prepare": "prepare.ts", "painters": "painters.ts", "sheet": "sheet.ts" }
```

- **`prepare`** runs in Node before `check`, `render`, `snapshot` and `preview`, and never goes into the page. It default-exports `definePrepare(async ({ type, model, source, openPage }) => ({ data, files }))`. `source(path)` gives a file named in the Model, and `openPage()` a blank page in Etoki's browser. Components receive `data` as their Model. An error it throws is reported as a problem with the Model.
- **`painters`** runs only in the page. It default-exports `definePainters({ <component>: async (data, openFile) => painter })`, with a painter for each Component that has a `picture`. `openFile(name)` opens a prepared file.
- **`sheet`** runs only for `etoki parts <model.yaml>`, in the same way as `prepare`. It also default-exports `definePrepare(...)`; its `files` are the pictures of the sheet, and its `data` is `{ text }`, the list in Markdown.

What was prepared is kept in `.etoki/prepared/` until the Model, a file asked for with `source`, the Plugin's version or its prepare code changes. Import a large library with `import()` to make it optional: a missing one then fails only when it is used. Like all Plugin code, a prepare module runs with your own rights on your machine, so list only Plugins you trust.

### The 3D Plugin

[plugins/3d](plugins/3d) shows a physical product, an Assembly, in 3D. It is optional: a project that does not use it carries none of its code. `etoki init --3d` adds it. To add it to a project you have, copy its package file into `vendor/`, install it there, and list it in `etoki.yaml`:

```bash
npm install ./vendor/etoki-plugin-3d-0.0.0.tgz occt-wasm@5 replicad@1 replicad-opencascadejs@1
```

```yaml
plugins:
  - etoki-plugin-3d
```

A Model file names the product, a GLB or STEP file in any units (STEP, the exchange format of CAD tools, needs one more package: `npm install occt-wasm@5` where the Plugin is installed):

```yaml
# models/device.yaml
type: 3d/assembly
file: ../assets/device.glb
```

A product with no CAD file can be written as code: `file: ../assets/device.ts` is a TypeScript file that builds the Parts with replicad (`npm install replicad@1 replicad-opencascadejs@1 occt-wasm@5` where the Plugin is installed). **Such a file is code that runs on your machine whenever it is prepared, with your rights: read what you did not write before you prepare it.** `examples/camera-module` is a complete project. A mistake in the file names its file and line.

A Script shows it, with `device: ../models/device.yaml` under its `models`:

```yaml
stage:
  - { id: device, component: 3d/assembly, model: device, visible: true }
```

The outermost names in the file are the Assembly's Parts, unless the Model groups its shapes:

```yaml
parts:
  drive: { from: ["Motor", "Gear*"], label: Drive unit }   # names in the file; * matches any text
  packaging: { from: ["Crate*"], keep: none }              # left out of every output
  housing: { from: ["Housing*"], keep: shell }             # only what can be seen from outside it
```

`keep: shell` removes what cannot be seen from outside a Part while preparing, so the HTML is smaller and those insides are in no output. It is not a protection scheme: what can be seen, through an opening too, stays, and the author decides whether the result may be shared.

Cues then address a Part like any element: `{drive appear}`, `{drive highlight}`, `{drive dim}`, `{drive colour red}`, `{drive xray}`. `{drive view}` goes up to a Part and fades what is in front of it, `{device view front}` goes to a view that the Model names, and `{device orbit}` goes around. `{device explode}` takes the whole Assembly apart and `{device assemble}` puts it back together; Etoki works out where each Part goes, and `explode` in the Model corrects it. Where a GLB file carries named animations, such as a lid that opens or gears that turn, `{device play open}` plays one, in its own time or in the `2s` you say, and `{device play open back}` plays it backwards. They move whole Parts; bones, morph targets, loops and STEP files are not supported. `material: brushed-aluminium` in the Model says what a Part is made of, and `{device light dark}` changes the light. The Plugin's [Director notes](plugins/3d/DIRECTOR.md) explain them.

Etoki prepares the file once: it merges each Part's shapes by material and compresses them. Drawing is in software, so the same Script always gives the same video.

### The flow Plugin

[plugins/flow](plugins/flow) shows work moving through a system: items queue, are worked on, pile up in front of a slow station, stop when it is halted, fail and are tried again. A Model says how many come, how many workers there are and how long they take; a simulator works out the rest, without chance, and Cues move its clock. `etoki init --flow` adds the Plugin; in a project you have, `npm install ./vendor/etoki-plugin-flow-0.0.0.tgz` and list `etoki-plugin-flow` in `etoki.yaml`.

```yaml
type: flow/flow
clock: { unit: hour, length: 40, speed: 2 }
sources: [{ id: requests, every: 1.5 }]
stations: [{ id: review, workers: 1, takes: 1, room: 12 }]
ends: [{ id: merged }]
connections: [{ from: requests, to: review }, { from: review, to: merged }]
events: [{ at: 11, source: requests, burst: 20 }]
marks: { calm: 10, jam: 16 }
```

With `{ id: line, component: flow/line, model: line, visible: true }` on the stage, `{line play jam 6s}` runs to that Mark, `{review highlight}` points at a station, and `{item-9 focus}` follows one item with the camera. [examples/review-queue](examples/review-queue) tells a whole story with it, and the Plugin's [Director notes](plugins/flow/DIRECTOR.md) explain the rest.

### The fun Plugin

[plugins/fun](plugins/fun) has Sound effects for a light explainer: `{sound fun/applause}`, `fun/applause-long`, `fun/cheer`, `fun/boo`, `fun/wow`, `fun/oooh`, `fun/drum-roll`, `fun/joke-drum`, `fun/boing` and `fun/sad-horn`. `{sound fun/applause 3s}` plays a part of one. All are in the public domain, so your videos need no credit; [where they are from](plugins/fun/THIRD-PARTY-NOTICES.md) is listed. `etoki init --fun` adds the Plugin and turns Sound effects on; in a project you have, `npm install ./vendor/etoki-plugin-fun-0.0.0.tgz`, list `etoki-plugin-fun` in `etoki.yaml` and add `sound: { effects: {} }`.

## Further reading

- [docs/research/styles-and-icons.md](docs/research/styles-and-icons.md): where the Styles come from
- [CONTRIBUTING.md](CONTRIBUTING.md): working on Etoki itself, and its examples
- [The Director](.claude/skills/director/SKILL.md): what the AI skill does
- [PLAN.md](PLAN.md): goals and milestones
- [docs/adr](docs/adr): decisions and their reasons
- [docs/research](docs/research): spikes and library research

## Licence

[Apache-2.0](LICENSE). The package carries others' code and recordings; their licences, and those of the instruments it downloads, are in its `dist/THIRD-PARTY-NOTICES.md`.
