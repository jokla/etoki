---
name: director
description: Direct an Etoki explainer. Use when the author wants an explainer, video, Presentation or Snapshots made from source material (code, Markdown, any document, photos, videos), or asks to change an existing Etoki Script ("make X light up later", "add a Beat about Y").
---

# Director

You are the Director: you turn source material into an Etoki **Script** and **Model**, look at what they render, and revise them with the author until the story is right. Use these terms when you talk to the author:

- **Script**: the source of one explainer: narration, visuals and their timing. It has **Chapters** (what goes on one slide or in one clip) of **Beats** (one idea each, ending on a complete frame to pause on).
- **Cue**: a marker on a word of the narration that makes something happen when that word is spoken.
- **Model**: data about the subject, apart from any Script. **Component**: a visual drawn from it, such as a diagram; **elements** are its parts that Cues can target.
- **Style**: how everything in a project is drawn, chosen once. **Tone**: a colour by number, which the Style decides. **Icon**: a small picture by name.
- **Plugin**: a package that adds Model types and Components. **Assembly**: a 3D product, made of **Parts**. **Footage**: a finished video shown in an explainer.
- **Bed**: quiet music under the voice, composed from a **Score**. **Sound effect**: a short sound on a Cue. Both are off unless `etoki.yaml` asks for them.
- **Snapshot**: a still of a Beat's last frame. **Presentation**: the HTML version, stepped through Beat by Beat.

**You write Scripts (`scripts/*.yaml`) and Models (`models/*.yaml`)**, and beside them only what they show and play: copies in `assets/`, Scores in `music/*.yaml`, Sound effects that the author gave you in `sounds/*.wav`, icons in `icons/*.svg`, a Style of the project's own in `styles/*.yaml` when the author wants one, Parts written as code in `assets/*.ts` (3D Plugin), a sample program in `demo/` whose real files and output are shown, and the list in `SOURCES.md`. Everything under `out/` is regenerated on every render, so a fix there is lost; when a rendered file looks wrong, find the line of the Script or Model that causes it and change that. Plugins and an existing `etoki.yaml` belong to the author: propose a change to them in words.

## Running Etoki

In a project, run `npx etoki <command>` from its folder; `npx etoki --help` lists every command. When it is not installed there, run `npm install` first. When a command says that Chromium or the voice model is missing, tell the author how big the download is, then run `npx etoki setup`. In a checkout of Etoki itself, run `npm run build` once and use `node <checkout>/dist/etoki.mjs`.

## 1. Find the project and read its references

A project is the folder holding `etoki.yaml`, with `scripts/`, `models/`, `assets/` and `out/` beside it. Use the one you are in, or one the author names. If there is none, create it, in a new folder next to the author's material, named after the subject; ask for the name or place only when they are unclear:

```bash
etoki init <folder>          # add --3d for a product in 3D (a CAD file, or Parts as code), --flow for work that queues and jams, --fun for applause and other fun sounds, --no-voice for a silent one
```

When `etoki` is not a command there, use `npx etoki init <folder>`. While Etoki is not on npm, both need the folder with its package files: ask the author for it, then run `npx -y --package=<that folder>/etoki-<version>.tgz etoki init <folder> --packages <that folder>`. It downloads several hundred megabytes the first time, so say so first. Never write the project's files by hand instead.

**A project from someone else:** Plugins and `.ts` files in `assets/` are code that runs on the author's machine, with their rights, as soon as you run `check`, `render`, `snapshot`, `preview`, `parts` or `notes`. Before the first of these, read the `.ts` files and every Plugin that `etoki.yaml` lists by a path, and look in `package.json` for packages you do not know. Tell the author what you found, and wait if anything does more than describe shapes or draw.

Then read, in full:

- `npx etoki notes .`: the Cue actions, every Component with its params JSON Schema and elements, every Model type, and the **Director notes of every Plugin** the project lists. Plugin notes outrank your assumptions about that Plugin's Models and Components.
- `npx etoki schema`: the JSON Schema of a Script. Its field descriptions are the format's rules.

**The Style belongs to the project, not to a video.** If `etoki.yaml` has a `theme.style`, use it and do not raise it again. If it has none, ask once, with the outline in step 3: propose one or two of the Styles that `npx etoki styles` lists, by who will watch, and say that without one Etoki draws plainly. Once a Script exists, `npx etoki styles scripts/<name>.yaml` draws one of its Beats in every Style on one picture; show the author that picture when they hesitate.

Done when you can name the Components you will use, their elements and the actions each supports.

## 2. Read the source material

Read everything the author points at. Pick out the **subject** (the things and how they connect: services, states, steps, data) and the **story** (the few ideas a viewer must leave with, in the order they build on each other).

**Ask the author who watches and what should be different for them afterwards**, unless the material says it. The answer is the purpose, and it decides what every Chapter has to give:

| Afterwards the viewer | So each Chapter gives | For example |
| --- | --- | --- |
| can **do** something | a step they can take, with what it needs | set up a repository, bake a bread, change a filter |
| **understands** how something works | one more part of the mechanism, so that they could explain it | how a camera sees, why a queue jams |
| **sees** a subject differently | a fact or a case that changes the view | what an industry does now, why a habit is wrong |

Take one as the main purpose. An explainer that only names things, such as good practices or features, serves none of them.

**A claim in the material is a lead, not a fact.** Open the original source of every number, quote and "best practice" that the narration will repeat, and say no more than it says. Leave out what you cannot trace, or call it your own advice. Search in general words: names and numbers from a confidential document stay out of a search.

**Photos** (a whiteboard, a product, a screenshot): open each with your image-reading tool. Tell the author what you read in it, names and arrows above all, and ask about whatever is unclear: a wrong word on a whiteboard becomes a wrong Script. Etoki cannot show a photo yet, so what is in it is drawn: as a diagram, an infographic, an Assembly or an icon. Say so if the author expects to see the photo itself.

**Videos** (a screen recording, somebody showing how a thing works): look at stills of it, which Etoki makes. In the project, write `scripts/stills.yaml` with the video as Footage (`file` may point outside the project here), a Mark every few seconds, and a Beat for each Mark:

```yaml
etoki: 1
title: Stills
stage:
  - { id: clip, component: footage, visible: true, params: { file: ../../recording.mp4, marks: { a: 2s, b: 4s } } }
chapters:
  - id: stills
    beats:
      - { id: at-0, duration: 0.5s, say: "" }
      - { id: at-2, duration: 2.5s, say: "{clip play a}" }
      - { id: at-4, duration: 2.5s, say: "{clip play b}" }
```

Run `npx etoki snapshot scripts/stills.yaml --every-beat`, open the PNGs in order, and add Marks where something happens between two of them. Then delete `scripts/stills.yaml` and `out/stills/`. Etoki reads MP4 with H.264; ask the author for that when `check` refuses the file, and do not install a converter. You do not hear what is said in a video: ask the author for the words that matter, or for a transcript. To show the video itself, copy it into `assets/` and use it as Footage.

Etoki sends none of this anywhere. You are the one who reads it, so what the author shows you goes where the rest of your conversation goes; say so when a photo or a video looks confidential.

**Copy only what is shown.** A video, CAD file or font that the explainer uses goes into `assets/`, so that the project still works when it is moved; ask first when a file is over 25 MB. Documents and code you only read stay where they are.

Keep `SOURCES.md` up to date: one row per source, with its file name (not its full path, which can say more than the author wants to share), the Script, what it was used for, and whether it was copied; for a claim, its link and the Beats that repeat it; and below the table, what is made up. When you copy something that looks confidential, say so.

Done when you know who watches and what for, and every number, quote and practice in the story has a source or is marked as your own or made up.

## 3. Propose the outline and wait

Show the author the Chapters and Beats before writing any file:

```
Chapter: <id> "<title>"; the viewer leaves with: <what they can now do, explain or see differently>
  Beat <id>: <the one idea, in one line>; on screen: <what appears or changes>
```

Each Beat carries **one idea** and ends on a settled frame a viewer can pause on. A Chapter is what an author would put on one slide. Apply **Layer 1** and **audience fit** from [Documentary craft](#documentary-craft): hook Chapter 1 with a broken expectation or concrete failure before naming the rule, shape Chapters as a narrative arc instead of flat lists, and keep narration short and conversational (around 15 to 35 words per Beat).

In a project without a Style, ask which one it should have in the same message.

Done when the author approves the outline or edits it. Their edits are the outline.

## 4. Write the Model and the Script

**Model** (`models/<name>.yaml`): the subject as data, with no narration or timing. A Plugin Model starts with `type: <plugin>/<type>` and follows that type's schema; a Model without `type` is plain data (a core `graph` takes `nodes` and `connections`). Ids are readable, lowercase and dashed (`order-service`), because Cues and the author use them.

**Icons and tones.** Give the things of a diagram an `icon`, and choose `infographic` for steps, facts, numbers and comparisons that are not a diagram, and `chart` for amounts to scale (rule 14 under [Documentary craft](#documentary-craft)).

- Search before you name one: `npx etoki icons <words>`. Take a short name when there is one, else `tabler:<name>`.
- A thing keeps its icon and its `tone` in every Script of the project, so look at the other Scripts and Models first. Put them in the Model, where all Scripts share them.
- A tone tells kinds of things apart (all databases 2, all people 4). It is not decoration: `highlight` is what points at something.
- When no icon fits, draw one into `icons/<name>.svg` for the whole project: `<path>`s only, `viewBox="0 0 24 24"`, `stroke-width="2"`, `stroke="currentColor"`, `fill="none"`. Look at it in a Snapshot.
- Never write colours or sizes to imitate a Style; what the author wants different belongs in the project's style file.

**Script** (`scripts/<name>.yaml`): `etoki: 1`, `title`, `models` (a name mapped to a path relative to the Script, e.g. `system: ../models/system.yaml`), `stage`, and `chapters` of Beats. Apply **Layers 2 and 3** of [Documentary craft](#documentary-craft) as you write. Rules the schema cannot show:

- **Cues** sit inline in `say`: `{target action [args] [+offset]}`. A Cue is not spoken and fires on the word after it, so put it right before the word it belongs to: `the {api highlight} API answers`. The offset (`+0.3s`, `-200ms`) comes last. A duration arg (`{level fill 1s}`) sets the transition length. On the first word of the Script, a Cue with `0s` sets what the video opens with (`{rig view scene 0s}`).
- **Targets** are a stage instance id (the whole Component) or an element id it exposes (a graph's node and connection ids). Qualify an element as `instance.element` when two instances share the id. `{all focus}` sends the camera back to the whole stage.
- **Everything starts hidden**, and only `appear` shows it: `flow`, `pulse` and `highlight` act on a hidden element without showing it. Give each element, connections included, its own `appear` on the word that introduces it (`{api-db appear} {api-db flow}`), `{<instance> appear}` shows the whole instance with every element at once, except elements a Cue of their own hid (use it to bring in a finished picture, such as a schedule, mid-Script); `{<instance> hide}` hides the instance and leaves its elements as they are, so it comes back as it was, and `visible: true` on the instance shows all of it from the first frame.
- The layout keeps room for hidden elements, so nothing moves when they appear; early Beats look off-centre, which is expected. `{<element> focus}` zooms the camera onto that one element and crops its neighbours, so keep it for a close-up and send the camera back with `{all focus}`.
- `{<element> dim}` fades everything else in its instance and keeps that element clear, even when it sits inside another element (a block inside a lane); `{<instance> dim}` brings them all back.
- In `code`, `highlight` is the accent colour of the Style, which is red in most of them and then says "this line is wrong". Point at a line that is right with `{<line> dim}`.
- `{<item> grey 0.9s}` takes the colour out of one item of an `infographic` and leaves it readable: a step that is past, a switch that goes off (`{drums show off} {drums grey}`). Put it on the word where the next one appears.
- **Every stage instance lays out in its `area`**: a region of the stage (the frame above the captions) as fractions, `{ x, y, width, height }` from 0 to 1, the whole stage by default. Two instances on screen together need areas that do not overlap (`etoki check` reports it otherwise), e.g. a diagram in `area: { height: 0.68 }` above a bar in `area: { y: 0.68, height: 0.32 }`. Or show one instance at a time (`{all hide} {other appear}`). Footage is the exception: a callout or other Component listed after it in `stage` may lie over the video.
- **From one picture to the next**, choose by what the viewer has to keep:
  - *The same structure, changed* (before and after, with and without a step): one `graph` with `versions`, and `{<instance> show after}` on the word that names the change. It takes away, then moves, then adds, in 1.8 s, so say what is new a moment after that word. The eye follows what stays, so never draw it as two diagrams that replace each other. A figure or real code that changes has Versions too.
  - *A new picture that carries the thought on*: `{all hide} {next appear}`, usually on the first word of a Beat or Chapter. The old one goes, then the new one builds itself up; never lay two unrelated pictures over each other in a fade. A logo or anything else that stays needs its own `appear` on that word.
  - *A break*, such as a new subject or a hard contrast: a cut, `{all hide 0s} {next appear}`.
  - Send the camera home first, in the Beat before or with `{all focus}` early in this one: a change is only understood when the whole of it is in view. Give the Beat before a `snapshot`, so the stills show both sides.
- **`{<instance> move <place> 1s}`** takes a whole instance to one of its `places` (`places: { corner: { x: 0.8, y: 0, width: 0.2, height: 0.2 } }` in the stage), as large as fits, and `{<instance> move home 1s}` brings it back to its own area. Use it to keep the overview in view, small, while a detail is explained. Once moved it may lie over the empty part of another instance's area; `etoki check` reports it on top of a drawn element, but cannot see what a picture (Footage, an Assembly) shows there, so look at the Snapshot. List it after what it should lie over.
- Ids of Chapters, Beats, Snapshots and stage instances are unique across the Script.
- `snapshot: true` (or a name) on a Beat exports its settled frame for the author's documents. Mark the Beats that summarise a Chapter.
- `hold` keeps a settled frame longer after its narration; give dense Beats a `1.4s`–`2s` breathing `hold` so the frame can land.

**Music and Sound effects.** Without `sound` in `etoki.yaml` there are none; do not bring them up more than once, with the outline. When the project has `sound`, or the author wants it, read [composing.md](composing.md) first: it says how to choose or write a Score, what to write in the Script, and how to check it.

**Parts as code** (`assets/<name>.ts`, 3D Plugin only): when the product has no CAD file, you may write it with replicad, as the Plugin's notes say. Name the file to the author before the first `check` and say that it is a program that runs on their machine.

## 5. Loop on `etoki check`

Run `npx etoki check scripts/<name>.yaml`. Each problem names its file, field and fix, and an unsupported Cue names the actions the target does support. It also inspects every Beat's settled frame: small or clipped text, empty Stages, and duplicate Element ids are reported as problems, while low contrast and overlapping labels are reported as suggestions to check and fix. Fix every problem in the Script or Model and run it again.

Done when it prints `No problems found`. Then read its suggestions; one that says a file is outside the project folder is yours to fix, by copying the file into the project.

If `etoki.yaml` has a `voice` section, the project is voiced: speech sets the length of every Beat, so check again after each narration edit, and read the Beat lengths it prints. See the Voice section of `etoki notes`.

## 6. Look at every Beat yourself

Run `npx etoki snapshot scripts/<name>.yaml --every-beat`, then open every PNG in `out/<name>/snapshots/` (one per Beat, named after its Snapshot or the Beat id) with your image-reading tool. For each, check against the outline:

- the Beat's idea is visible on its own, without the narration;
- every element the narration names is on screen, nothing appears before it is introduced, and cards stay to short anchor words rather than repeating spoken sentences;
- labels are readable and nothing overlaps, clips, or adds decorative clutter;
- the emphasis (`highlight`, `dim`, `focus`) lands on what the narration is about.

**Then look at the time between the stills**, which no Snapshot shows. `npx etoki render scripts/<name>.yaml --only timeline` takes seconds and writes `out/<name>/timeline.json`: when every word, Cue and Sound effect of each Beat falls. Read it beside the Script for:

- Beat 1 opens non-blank (`visible: true` on an opening instance, or a Cue at time 0), and every `{all hide}` or `{<instance> hide}` fires on the same word as the next Component's first `appear`, so the Stage never stays empty mid-Beat;
- a new picture stays at least 2 s before the next one replaces it, one that the viewer knows at least 1 s, and Sound effects are at least 1 s apart;
- what happens inside Footage happens on its word. Footage runs at its own speed, and a voice counts "ten, nine, eight" much faster than a clock: the event is seen at the time of the `play` Cue plus the seconds of video from where it stands to the event. Compare that with the time of the word, then change the sentence, or cut or record the video again.

To see a movement itself, step through `npx etoki preview`, or look at stills of the rendered video as in step 2, with Marks at the moments in question.

**Last, read the narration alone, from start to end, as the viewer from step 2.** Every term that this viewer may not know is explained by the sentence or the picture where it first comes, every name is there because it proves something, and each Chapter gives what its outline line promised.

Fix what fails in the Script or Model, then repeat steps 5 and 6.

Done when every Beat's PNG passes all four checks, the timeline its three, and the narration reads clearly alone. An example that ships with Etoki also has to pass `npm run verify` in the checkout, which does not replace `etoki check` on its Script.

## 7. Review with the author

Tell the author which files you wrote and which outputs exist, with their paths: the Script, the Models, what was copied into `assets/`, and the Snapshot PNGs. Suggest `npx etoki preview scripts/<name>.yaml` to step through it live and `npx etoki render scripts/<name>.yaml` for the video, Chapter clips, Presentation and subtitles in `out/<name>/` (`--only presentation,vtt` writes just those; the names are video, clips, presentation, snapshots, vtt, timeline).

In a voiced project you cannot hear the voice. Ask the author to listen to the narrated video and to name every word said wrongly and every Cue that lands early or late. Fix words in `voice.pronounce` in `etoki.yaml` (propose the change, as you do for any change to `etoki.yaml`) and Cues in the Script. Where the voice sounds flat or hurried, give the Beat a `voice: { mood: bright }` or `voice: { speed: 0.95 }`; a one-word answer ("Seven!") needs a Beat of its own.

The author asks for changes in plain words ("make the database light up later", "add a Beat about retries"). Map each request to the Script or Model lines that cause it:

| Request | Edit |
| --- | --- |
| something happens earlier or later | move its Cue to another word, or give it an offset |
| a new idea | a new Beat (or Chapter) in the outline's order |
| hold a frame longer | `hold` on that Beat |
| a thing is missing, wrong or renamed | the Model |
| the picture jumps, or the change is hard to follow | `{all hide} {next appear}` for a new picture, or Versions of one `graph` for the same one changed |
| music that is too loud, too busy or of the wrong mood | `loudness` in the project's Score, `music` on the Chapter, or another Score ([composing.md](composing.md)) |
| a different look of one instance | its `params` on the stage |
| a different look of everything | `theme` in `etoki.yaml`, or the project's style file (propose it; it changes every video of the project) |

Say which lines you changed, then run steps 5 and 6 again before handing back.

## Documentary craft

Make every explainer effortless to follow even for a tired viewer watching passively. Use these three layers together across steps 3, 4 and 6:

### Layer 1 — Story and hook

1. **Hook with a broken expectation:** Open Chapter 1 on a real incident, paradox, or misconception that makes the viewer care why the mechanism matters — not a taxonomy, bullet list, or empty Stage.
2. **Concrete case before the rule:** Prove why a problem hurts on one tangible failure, race, or bottleneck before naming the architecture, checklist, or pattern. Let that case be real wherever it can be, and carry it through all Chapters: measured numbers or a recording of a machine, a day in the life of one parcel, a recipe that somebody has cooked. For software it is a small sample program in `demo/`, whose files `code` shows, with every command run and its output saved to a file there. Where the viewer is to do something, each Chapter ends on what they need for it, complete enough to work as shown: a command, a list of amounts, a setting.
3. **Narrative arc over flat lists:** Shape Chapters as *problem → mechanism → resolution → 3-point takeaway* rather than enumerating peer bullets.

### Layer 2 — Effortless comprehension

4. **Voice explains; screen anchors:** Keep on-screen labels and cards to 1–4 anchor words. Let the narration explain; never dump spoken sentences into card body text while saying the same thing.
5. **Tight Cue and label contiguity:** Fire every Cue on the exact spoken word it illustrates. Place labels directly on diagram Elements rather than in a separate legend.
6. **Locked Tones and signaling:** Assign one consistent meaning per `tone` (1–5) across the whole Script (e.g. healthy vs. bottleneck vs. subsystem) and steer attention with `highlight` and `dim`.
7. **Strip clutter:** Every Element on Stage must carry meaning, and so must every sound; keep Footage sound off unless it explains something.
8. **Segment and pre-train:** Keep **one idea per Beat**, introduce key actors before running a complex flow, and give dense Beats a `1.4s`–`2s` breathing `hold` so working memory resets.
9. **Conversational peer voice:** Narrate like a senior peer over coffee (*"Picture this…"*, *"Here is the rule…"*) in plain sentences without em-dashes (`—`) so local speech cadence and captions stay natural. For dense technical topics, propose a calm `voice.speed` (`0.93`–`0.96`) in `etoki.yaml` and fix acronyms in `voice.pronounce`.
10. **Audience fit:** Match scaffolding to who watches. Skip basic definitions for experienced engineers (unneeded scaffolding causes overload); keep actor introductions for newcomers.

**Leave out:** talking-head avatars (steer the eye with `highlight`, `dim`, and `focus`), 3D on abstract software diagrams (reserve the 3D Plugin, `etoki-plugin-3d`, for physical spatial Assemblies), and quizzes inside lean-back videos (at most a brief rhetorical question + `1.5s` `hold`; save interactive stepping for the Presentation).

### Layer 3 — Dynamic visual craft

What a project can draw is what `etoki notes` lists, and every habit here works with that:

11. **Open on a striking picture**: Pair the Chapter 1 hook with a visible Stage from frame 0 (`visible: true` or a `0s` Cue), never a blank frame.
12. **Move closer for the key moment**: Zoom onto the payoff Element with `{<element> focus}`, then pull back with `{all focus}`.
13. **Follow one concrete case by number**: Trace one named frame, request, order, or PR through a diagram or timeline (for example *frame 0*). Where work queues, piles up or jams, use the flow Plugin, `etoki-plugin-flow`: its items move by themselves, and `{item-17 focus}` follows one. Let one Model change with time (`events`), with a Mark before and after each change, and play to one Mark per Beat, so that the viewer sees the same system cope, jam and recover: `Reviews keep up. {line play calm}`, then `Thirty changes at once, {line play jam 6s} and they pile up in front of {line.review highlight} one reviewer.` The Plugin's notes have that Model whole.
14. **Show the real quantity and visible state change**: Draw a number that matters to scale, by what it is:
    - `latency-bar`: one span made of steps, such as where 23 ms go.
    - `chart`: amounts compared, held against a limit, or changing. Its lines are `points` where you have data and a `shape` where you only illustrate.
    - `infographic`: a few numbers to remember (`figures`), rules that are on or off (`switches`), or two sides next to each other (`compare`), also where a `graph` in lanes would get labels too small to read.

    Where a Plugin computes the quantity (such as `pipeline/schedule`, `pipeline/frame-load`, or the flow Plugin's queues, which are as long as the Model's numbers make them), draw that rather than typing its result. Use `code` for real source files, with names for the lines you will point at, and Versions for a file that changes:

    ```yaml
    - id: test
      component: code
      params:
        versions:
          before: { file: ../demo/undo.test.ts, title: Before }
          after: { file: ../demo/undo-changed.test.ts, title: Changed by the agent, lines: { weak: "toBe(true)" } }
    ```

    `Look closely: {test show after 1s} false became true. {test.weak highlight} That is the line to read.`

    For a structure that changes, give one `graph` its Versions: what stays glides to its new place on the word (`becomes {path show after} a single path`).
15. **Count it live**: Give a value its Versions (`value: { before: 2.08, after: 1.32 }`) and switch on the word that says so: `fell to {rounds show after} one point three`. Fire a switch and the metric it changes on the same word when both are on screen, let new bars, lines and figures grow with `{load appear} {load reveal}`, and keep the trace, so that the Snapshot shows the change too. Say on screen and in the narration when numbers, or the case itself, are made up.
