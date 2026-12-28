# What do similar projects do better than Etoki?

24 December 2026. Answers [the ticket](https://github.com/jokla/etoki/blob/f6edbd6/.scratch/similar-projects/issues/01-learn-from-similar-projects.md). Libraries were already compared in [rendering-stack.md](rendering-stack.md); this is about using whole tools and the videos that come out.

**Method:** first, the same 37 s explainer, "What a queue is for", made with five other tools and with Etoki, then the same sentence changed in each. Second, a closer look at their other features, a test of recording a real app, and a search for tools that only do that.

**Answer:** Etoki's foundation holds up: it needed the least work to change a sentence (level with explainroo), its Presentation played without a dropped frame, and one Script gives a video, clips, Snapshots and a Presentation. Of the others, only HyperFrames also has a way to present **[R]**. It is behind in four places:

1. **The picture.** With core Components only, Etoki made a handsome diagram in which nothing happens. No orders pile up, no line gets shorter, and the crash is just another highlight. Every other video shows these things. Etoki could too, but only with a 195-line Plugin.
2. **Checks.** I planted faults: `etoki check` said "No problems found" about labels at a 22 px font size, and about a 12 s video whose stage stays empty. Most of the others have a check that looks at the picture itself.
3. **Render time.** Drawing in software, Etoki took 18 s for the video, against 5 to 11 s for three of the others. With one Chapter it also renders the same video twice.
4. **What it can show.** Etoki has no Component for code, a terminal, a chart, an app's screens or even a picture. It says it explains "a piece of code", and cannot show one.

**What could set it apart** is not one more kind of animation; HyperFrames has over 200 blocks. It is *explainers that stay true*: made from the real app, code and data, and failing a check when those change. See [below](#what-would-set-etoki-apart).

Marks: **[T]** tested here, **[R]** read in the code or docs, **[C]** only claimed by the project.

![The same moment in each video: a worker has crashed](images/similar-projects-crash.jpg)

*The same moment, 27.3 s, in each video.*

## Which projects

| Tested | What it is | Stars, licence | Why |
| --- | --- | --- | --- |
| [explainroo](https://github.com/vincentsch/explainroo) | Script and drawing code to video, local Kokoro voice | 1.7k, MIT | Closest to Etoki in idea |
| [motlab](https://github.com/staryone/motlab) | Canvas pages to video, with a viewer for notes | 824, MIT/Apache | Same encoder library (Mediabunny); fast |
| [HyperFrames](https://github.com/heygen-com/hyperframes) | HTML and GSAP to video | 113k, Apache-2.0 | The best known for AI assistants |
| [explainer-video](https://github.com/doorlessai/explainer-video) | A skill with a renderer, 3D scenes and sound | 6k, MIT | The ticket's starting point |
| [Manim CE](https://github.com/ManimCommunity/manim) | Python animations | 45k, MIT | The classic |

| Left out | Why |
| --- | --- |
| Remotion | Licence is not open source; already judged in ADR 0002 |
| Motion Canvas | No stable release since December 2024 |
| Revideo | Now serves a commercial product; a telemetry package runs an install script |
| petergyang/video-explainer | Runs on HyperFrames, so it would test the same engine |
| manimate | Manim plus Kokoro; Manim itself was tested |
| Frametell | macOS app that needs a paid model key |
| super-video-agent, video-talkcraft | Restrictive licences |
| show-my-code | Only tours of a codebase |

## How it was tested

- Five Beats: a burst of 1,000 orders, a queue, three workers, a crash, a close. 1920×1080, 30 fps.
- **One voice for all:** Etoki's Kokoro narration and its word times were given to every tool, except explainroo, which used its own Kokoro. No cloud voice was run.
- One Sonnet agent per tool, the same brief, at most three rounds of fixes. The agent for Etoki chose to write a Plugin, so I made a second version with core Components only.
- Other people's code ran in a sandbox without network, home folder or keys. Etoki ran outside it.
- Machine: Ryzen 9 9950X3D (32 threads), RTX 5080. Renders were timed one at a time.

**Limits**

- One video per tool, by one agent. The pictures show what an agent reached in a few minutes, not the best each tool can do. My judgements of quality are one viewer's.
- I looked at frames and measured motion. Nobody has listened to the sound.
- The word times made changing a sentence easier for motlab, HyperFrames, explainer-video and Manim. On their own path they would need a voice and its timings first.
- No phone, no macOS or Windows, no HyperFrames Studio, and none of the paid services.

## Performance [T]

| | Render, software (2 runs) | Install | MP4 | Live playback, full CPU / slowed 4× |
| --- | --- | --- | --- | --- |
| motlab | **4.9, 5.0 s** | 223 MB with its Node | 59.5 MB | 60 / 60 fps |
| HyperFrames | 7.5, 7.7 s | 207 MB, plus Chrome | 5.9 MB | 60 / 52 fps |
| explainroo | 10.7, 11.1 s | 1,115 MB with voice | 5.2 MB | 60 / 58 fps in its preview |
| Manim | 16.8, 17.3 s | 1,185 MB | 5.6 MB | No live player |
| **Etoki**, video only | 18.4, 18.6 s | about 680 MB with voice | 5.6 MB | 60 / 60 fps |
| **Etoki**, all outputs | 37.3, 37.4 s | | | |
| explainer-video | 189 s (1 run) | 413 MB | 18.7 MB | Not tested |

- Voices were already cached for these renders.
- Etoki's install is 282 MB of Chromium and 312 MB of voice, measured, plus 90 MB of npm packages from the README. The README says 130 MB for Chromium, perhaps its download size.
- **The Style costs Etoki most of its time.** The core-only video took 18.4 s in `aurora` and 7.0 s in the default look.
- **`--gpu` takes both Etoki videos to about 7 s**, but the bytes then differ between machines ([ADR 0006](../adr/0006-picture-layer-for-pixels.md)).
- **Half of "all outputs" is waste here.** With one Chapter, the Chapter clip is byte for byte the same as the video, yet it is rendered again.
- explainer-video draws real 3D, so its time is not comparable. Giving its sandbox the graphics card changed little (158 and 184 s); I did not check whether it used it.
- motlab's file is large because of its high default bitrate (12.8 Mbit/s), not because it holds more.
- motlab keeps finished scenes and renders only the changed ones **[R]**. It claims to be 2.2 to 2.9 times faster than HyperFrames **[C]**; here it was 1.5 times.
- Playback was measured in Chrome with the graphics card, for 7 to 13 s. Software-only playback was not measured.
- explainroo's exported web player did not start: `sfx "whoosh" does not exist`. Its preview played but smeared, over a black background. I did not look for the cause, which may be my sandbox.

Motion in the MP4s:

| | Frames that stand still | Longest standstill |
| --- | --- | --- |
| explainer-video | 0% | 0 s |
| motlab | 3% | 0.4 s |
| explainroo | 22% | 1.3 s |
| Manim | 29% | 1.5 s |
| HyperFrames | 36% | 1.7 s |
| Etoki with a Plugin | 55% | 1.8 s |
| Etoki, core only | 64% | 1.8 s |

Standing still is not bad in itself: Etoki settles at the end of each Beat on purpose, so that people can pause. But 64% also reflects how little there was to show.

## Functionality

| | Etoki | explainroo | motlab | HyperFrames | explainer-video | Manim |
| --- | --- | --- | --- | --- | --- | --- |
| Beyond the MP4 | Presentation, clips, Snapshots, VTT | Web player, subtitles, cover, chapters | Viewer | Studio, player, slideshow **[R]** | | Images, GIF **[C]** |
| Local voice | Kokoro **[T]** | Kokoro **[T]** | Bring your own | Kokoro as an option **[R]** | No: `edge-tts` (Microsoft), basic offline fallback **[R]** | Bring your own |
| Captions | Yes, word by word **[T]** | Subtitle files **[T]**; in the picture on tall videos **[R]** | By hand | By hand or template **[R]** | Yes **[T]** | By hand |
| Music, effects | No | Yes, local **[T]** | Finds, checks and mixes them **[R]** | Yes **[R]** | Yes, generated locally **[T]** | No |
| 3D | Real CAD, by Plugin | No | By hand | By hand **[R]** | By hand, three.js **[T]** | Yes **[C]** |
| Code | **No** | Yes, with animated changes **[R]** | By hand | Yes, several blocks **[R]** | By hand | Yes **[C]** |
| Terminal | **No** | Yes, typed by hand **[R]** | By hand | One block **[R]** | By hand | By hand |
| Charts | Figures only | Bars, lines, pie **[R]** | By hand | Yes **[R]** | By hand | Yes **[C]** |
| Records a real app | No; plays a finished video | **Yes [T]** | No **[R]** | Captures stills of a website; no recording of steps found **[R]** | No **[R]** | No |
| Other languages | English only | 8 with a local voice **[R]** | Bring your own | Not checked | Not checked | Bring your own |
| Vertical video | Size can be set; not tried | Yes **[R]** | Not checked | Yes **[R]** | Yes **[C]** | Not checked |
| Visual feedback | Editor | Preview | **Notes pinned on frames [R]** | Studio **[R]** | | |
| Check of the picture | Areas and caption band only **[T]** | Text, contrast; any MP4 **[T]** | Motion, text size **[T]** | Text, contrast, overlap **[T]** | Text, blank, frozen **[T]** | None **[T]** |

### What the checks missed [T]

| Check | Caught | Missed, seen by eye |
| --- | --- | --- |
| Etoki | Nothing in the finished videos | Planted: small text, a stage that stays empty. Found while making the video: labels overlapping inside a Plugin, the same Element id used twice |
| explainroo | Overlapping text, low contrast | Everything drawn by hand on the canvas |
| motlab | Long holds, text shown too briefly, abrupt stops | Overlaps |
| HyperFrames | Hidden text, overlap, short closing hold | Canvas content; a wrong tally |
| explainer-video | Nothing in the final version | Text past the edge between its 8 samples; plates covering a counter |

So no check replaces looking. Etoki could do better than most: its Components are SVG, so text and positions are known exactly and need not be guessed from pixels.

explainroo's `verify` works on any MP4, so I ran it on all seven. Its speech recognition understood 100% of the narration in each. Etoki's sound measured −22.4 LUFS; the tools with their own sound mix reached about −14, the usual level online.

## Quality of the result [T, one viewer's judgement]

| | Good | Weak |
| --- | --- | --- |
| **motlab** (best) | 1,000 real dots, a live count, one order followed by number, the camera moves in on the crash | Untidy closing shape |
| **explainer-video** | A shop, a conveyor and smoking robots: understood without sound | Rough shapes, empty floor, loud capitals |
| **HyperFrames** | A tally of waiting, in work, done and lost makes "nothing is lost" visible | Plain; cards cross the workers |
| **Manim** | Clear and exact; numbered orders | Plain; text close to the edge; one order hidden for 1.4 s |
| **Etoki with a Plugin** | Best-looking surface; captions; a "done" pile | Small labels; one square stands for ten orders |
| **explainroo** | Clear; orders really move | Plain; about 60 squares for 1,000 orders |
| **Etoki, core only** | Polished, tidy diagram | Opens on an empty stage; nothing moves but thin flows; the crash is not shown |

The better videos share five habits, none of which depends on the engine: show the real quantity, count it live, follow one item by number, open on the striking picture, and move closer for the key moment.

## Ease of use [T]

| | Written for the first video | To change one sentence |
| --- | --- | --- |
| **Etoki, core only** | **35 lines of Script** | Not repeated |
| Etoki with a Plugin | 199 lines of Plugin, 25 of Script | **1 file, 1 line, no numbers** |
| explainroo | 207 lines of code, 16 of script | **1 file, 1 line, no numbers** |
| explainer-video | 474 lines | 1 file, 5 line edits |
| motlab | 281 lines | 2 files, 9 lines, no timings |
| HyperFrames | 292 lines | 2 files, 9 lines, 2 durations |
| Manim | 284 lines | 1 file, 15 lines, 3 numbers |

The larger counts include drawing something new for the added words ("halfway", "a short pause"). Etoki and explainroo changed the words only, so this partly compares how far each agent went.

The ticket assumed that hand-written drawing code means redoing the timings after a change. **That was wrong here:** when the code reads the word times, the timing follows by itself.

With no cached voice, Etoki spoke and rendered the changed video in 35 s.

## Cost and needs

All five are free and open source, and made their video offline once installed **[T]**.

- **HyperFrames:** telemetry is on by default outside the EU, UK and Switzerland; it updates itself; it sells a cloud service **[R]**. Its template loads GSAP from the internet **[T]**.
- **explainer-video:** sends narration to Microsoft by default; its skill asks the assistant to add a promotional link **[R]**.
- **explainroo:** no telemetry; many connectors to paid services **[R]**. Puts "explainroo.com" in the corner of a video unless told not to **[T]**.
- **motlab:** no telemetry found in its code **[R]**.
- **Manim:** its code was not searched for telemetry.

## Recording a real app

The author wants this one. explainroo has it, so I ran it on the small invoice app that comes with its tests **[T]**.

**How it works.** A JSON file lists the steps: click "New invoice", type in "Amount", zoom to the form. `explainroo record` carries them out in a real browser and saves a video, plus a log of where and when each step happened. The pointer, click rings and zooms are drawn later, on the words of the narration. So changing a sentence needs no new recording.

| What I tried | Result |
| --- | --- |
| 11 steps, unchanged app | Recorded in 21.6 s, rendered with its voice in 13 s; the pointer and zooms were right in the frames I looked at |
| "New invoice" button moved 120 px, heading reworded | Every step found again, the button at its new place |
| "Save invoice" renamed to "Create invoice" | Stopped, named step 8, and listed close words on the page, "Create invoice" among them |
| Picture | 982×540 at 25 fps, enlarged to fill the frame: slightly soft, pale greys lost |

I had to replace the encoder it downloads with the system's ffmpeg, so its own picture may differ a little.

**Others do this too**, all read, not run **[R]**: [argo](https://github.com/shreyaskarnik/argo) (274 stars, also with Kokoro), [playwright-recast](https://github.com/ThePatriczek/playwright-recast) (72), [clipwise](https://github.com/kwakseongjae/clipwise) (7), [screenci](https://github.com/screenci/screenci) (4; its rendering is a paid service), and [shot-scraper](https://github.com/simonw/shot-scraper) (2.6k), which records video from a YAML storyboard. Recording alone will therefore not set Etoki apart.

### A better way for Etoki: stills, not video

Etoki could take one sharp still after each step and draw the pointer, clicks and zooms itself. I tried the taking of stills, with a 20-line script on the same app **[T]**:

- Four stills at 1964×1080 in 0.8 s, not counting the browser's start. The recording's 11 steps took 21.6 s in all, because video runs in real time.
- **Two runs gave the same bytes**, which a video recorded in real time cannot promise.

![The same form as recorded video and as a still](images/similar-projects-recording.jpg)

*The same form, enlarged equally. The still is sharper and keeps the grey page behind the form.*

What follows from that, as design ideas:

- Buttons and fields become Elements, so `{app click save}` or `{app focus form}` are ordinary Cues, checked like any other.
- The pointer and highlights follow the Style. Stills work in the Presentation, in Snapshots and beside a diagram.
- `etoki check` can say which button is gone.

| Limit | Answer |
| --- | --- |
| Movement inside the app, such as a map or a video | Record a video and play it as Footage, which exists |
| Clocks, random and live data | Fix the time, use test data; otherwise the bytes change |
| Logins and private data | The author signs in; fields to hide are blurred before the still is taken |
| Phone and desktop apps | Out of scope; Footage |

**One decision to make first.** Preparing a Plugin's Model happens in a page that can load nothing from outside **[R]**, and it is cached by files, which a running app is not. I would add a separate command that visits the app and saves the stills and Element positions in `assets/`. Rendering then stays offline and repeatable. This probably deserves an ADR.

## What would set Etoki apart

Each idea below builds on something Etoki already has and the others lack or do by hand.

### 1. Explainers that stay true

Documentation goes out of date without anyone noticing, and a video does so worst of all. Etoki could notice:

- **Sources.** `SOURCES.md` already lists what an explainer was made from. If each Beat also named its source and Etoki kept a fingerprint of it, `etoki check` could say: "`router.yaml` changed; Beats 3 and 4 explain it."
- **Apps.** Take the stills again in CI and fail when a step no longer works.
- **Then only the affected Beats** need the Director's attention.

[stalemaid](https://github.com/Attestrum/stalemaid) does this for Mermaid diagrams, screenci for app recordings **[R]**. I found nobody who does it for a whole narrated explainer; that is from a few searches, not proof.

### 2. Pictures made from real data

The others draw a system from an assistant's description. Etoki's Models can come from the thing itself: a Compose file, a trace, a schema. The numbers and arrows are then right by construction, and a new version of the file gives a new video. The frame-scheduling example already works this way.

### 3. Show what changed

Give two versions of a Model, and Etoki moves from the one to the other: this service is new, that connection is gone. It suits pull requests, releases and migrations. HyperFrames offers pull request videos, but its assistant writes the drawing each time **[R]**.

### 4. A Presentation to explore

Etoki already has live 3D and pausing in one offline file. It could add clicking a part to open its detail, and side paths that return to the main line. HyperFrames has such side paths in its slideshows **[R]**, so this keeps up rather than leads.

## Plugins worth making

| Plugin | Shows | Why | Size |
| --- | --- | --- | --- |
| **App screens** | A real web app, as above | The author's wish; tutorials and release notes | M for stills, L with video |
| **Code** | Lines lit up on words, one version turning into the next, read from the real file | Biggest gap; belongs in the core, as PLAN.md says | M |
| **Terminal** | A command and its real output, run once and saved, then drawn as text | Most developer tools live there. [VHS](https://github.com/charmbracelet/vhs) (21.7k stars) shows the demand, but makes only recordings | M |
| **Flow simulator** | Queues, workers, retries, failures, rate limits | Fills the gap this comparison found, with true numbers | L |
| **Traces** | One real request through the services, from OpenTelemetry | I found viewers, but nothing that makes an explainer | M |
| **Infrastructure** | Compose, Kubernetes, Terraform or CI files as a diagram | Data that exists already; easy to compare versions | M each |
| **Schema and API** | Tables and relations; a request and its answer, from SQL or OpenAPI | Common subject for documentation | M |
| **States** | What state a ticket, order or connection is in, and what moves it | PLAN.md wants a ticket workflow | S to M |
| **Charts** | Lines and bars that grow on words | The others have it; belongs in the core | M |

**Order:** App screens and Code first, then the Flow simulator, then Traces or Infrastructure, whichever the next real explainer needs. A picture Component is a small part of App screens and useful alone.

**Not worth making:** talking heads, social media cards, maps, stock footage, and more transitions. HyperFrames has them, and they do not explain systems.

## What to take

| From | What | Why |
| --- | --- | --- |
| All of them | Many small things that move, pile up, drain and go back | The clearest gap in the videos |
| explainer-video, motlab | Art direction rules | Cheap, and improves every video |
| explainer-video, explainroo, HyperFrames | A check of what is really drawn | An assistant cannot be trusted to notice |
| explainroo | Recording a real app; errors that suggest the right button | See above |
| explainroo | A list of what can be clicked on a page, with names that find only that | The Director must not guess |
| explainroo, HyperFrames | Code whose parts slide to their new place | Shows a change better than two pictures |
| explainroo | Marks drawn on a thing: underline, circle, cross, bracket | Small; a natural way to point |
| explainroo | One Script in several languages, with Cues that survive translation | Its voice covers 8 languages; Etoki's was only tested in English |
| explainroo | Speech recognition on the narration | The Director cannot hear the voice |
| motlab | Notes pinned on a frame, handed to the assistant | Says "this, here" without describing it |
| motlab | Reuse of what did not change | Faster second renders |
| motlab | A history to compare and restore | Later; Git covers most of it |

## What not to take

- **Drawing code for each video as the normal way.** 200 to 470 lines each time, and mistakes no check sees. Plugins remain the exception.
- **A cloud voice**, paid connectors, telemetry, or advertising in a skill.
- **Styles named after YouTube channels.**
- **Constant movement.** The settled frame at the end of a Beat is what makes Presentations and Snapshots work.
- **HTML and GSAP, Python or canvas as the engine.** None showed an advantage that Etoki's SVG prevents.
- **Vertical video**, until someone wants Shorts.

## Proposed next tickets, in order

Not created yet. Sizes are rough: S, M, L.

1. **Art direction for the Director (S).** Add the five habits above to the skill, plus "never open on an empty stage". Try them by redoing one showcase Beat. First because it is cheap and helps every video.
2. **App screens, stills first (M).** One web app, clicks and typing, pointer and zoom on Cues. Done when a renamed button is reported by name, and two runs give the same bytes. Settle the decision above first. Video recording follows as its own ticket.
3. **Code Component (M).** Lines from a real file, lit up on words; one version turning into the next.
4. **Check what is really drawn (M).** At each Beat's settled frame, also inside Components and Plugins: text too small, overlapping, outside the frame or low in contrast; an empty stage; duplicate Element ids. Done when it reports the faults planted for this research.
5. **Many things that move, with the Flow simulator (L).** A burst, a line that fills and drains, workers that take one, one that fails, one that goes back, and a live count. Done when the queue video needs no drawing code of its own.
6. **Explainers that stay true (M).** Beats name their sources; `etoki check` says which Beats to look at again. The strongest thing to be known for. It comes after 2 and 3 because they supply the sources worth watching; put it earlier if that is what Etoki should stand for.
7. **Do not render the same thing twice (S).** With one Chapter, reuse the video as its clip: 37 s becomes about 19 s, with the same bytes. Fits in anywhere.
8. **README: show the result first (S).** A moving preview and a small gallery. Best once 2 or 3 can be shown.
9. **Terminal, then Traces or Infrastructure (M each).**
10. **Show what changed between two Models (M to L).** Easier once 9 gives Models from real files.
11. **Faster rich Styles in software (M).** Find out why `aurora` costs 2.6 times the default look. A first guess, not checked: the background and glows are redrawn for every frame.
12. **Notes pinned on a frame (M to L).** Point or draw in the preview; the Director reads the note with its Beat, time and Element. First decide whether it belongs in the Editor.

Later, if wanted: charts, a check of the narration by speech recognition, other languages, side paths in the Presentation, loudness at the usual online level, local music and effects, reuse of unchanged Beats between renders.

## The videos

On the author's disk only, in `out/similar-projects/`, which Git ignores: `etoki-core`, `etoki-plugin`, `explainroo`, `motlab`, `hyperframes`, `explainer-video` and `manim` (`.mp4`), and a `-changed` version of each except `etoki-core`. `explainroo-recording.mp4` is the recorded app.
