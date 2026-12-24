# What do similar projects do better than Etoki?

24 December 2026. Answers [the ticket](../../.scratch/similar-projects/issues/01-learn-from-similar-projects.md). Libraries were already compared in [rendering-stack.md](rendering-stack.md); this is about using whole tools and the videos that come out.

**Method:** the same 37 s explainer, "What a queue is for", made with five other tools and with Etoki, then the same sentence changed in each.

**Answer:** Etoki's foundation holds up: it needed the least work to change a sentence (level with explainroo), its Presentation played without a dropped frame, and one Script gives a video, clips, Snapshots and a Presentation. Of the others, only HyperFrames also has a way to present **[R]**. It is behind in three places:

1. **The picture.** With core Components only, Etoki made a handsome diagram in which nothing happens. No orders pile up, no line gets shorter, and the crash is just another highlight. Every other video shows these things. Etoki could too, but only with a 195-line Plugin.
2. **Checks.** I planted faults: `etoki check` said "No problems found" about labels at a 22 px font size, and about a 12 s video whose stage stays empty. Most of the others have a check that looks at the picture itself.
3. **Render time.** Drawing in software, Etoki took 18 s for the video, against 5 to 11 s for three of the others. With one Chapter it also renders the same video twice.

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
- **explainroo:** no telemetry; many connectors to paid services **[R]**.
- **motlab:** no telemetry found in its code **[R]**.
- **Manim:** its code was not searched for telemetry.

## What to take

| From | What | Why |
| --- | --- | --- |
| All of them | Many small things that move, pile up, drain and go back | The clearest gap in the videos |
| explainer-video, motlab | Art direction rules | Cheap, and improves every video |
| explainer-video, explainroo, HyperFrames | A check of what is really drawn | An assistant cannot be trusted to notice |
| motlab | Notes pinned on a frame, handed to the assistant | Says "this, here" without describing it |
| motlab | Reuse of what did not change | Faster second renders |
| explainroo | Speech recognition on the narration | The Director cannot hear the voice |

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
2. **Check what is really drawn (M).** At each Beat's settled frame, also inside Components and Plugins: text too small, overlapping, outside the frame or low in contrast; an empty stage; duplicate Element ids. Done when it reports the faults planted for this research.
3. **A Component for many things (L).** A burst, a line that fills and drains, workers that take one, one that fails, one that goes back, and a live count. Done when the queue video needs no Plugin. The biggest gain, but design it after 1 shows what the pictures need.
4. **Do not render the same thing twice (S).** With one Chapter, reuse the video as its clip: 37 s becomes about 19 s, with the same bytes.
5. **Faster rich Styles in software (M).** Find out why `aurora` costs 2.6 times the default look. A first guess, not checked: the background and glows are redrawn for every frame.
6. **README: show the result first (S).** A moving preview and a small gallery. From the ticket; not tested here.
7. **Notes pinned on a frame (M to L).** Point or draw in the preview; the Director reads the note with its Beat, time and Element. First decide whether it belongs in the Editor.
8. **Check the narration by speech recognition (M).** Finds mispronounced names. Lower because every video here was understood, and it adds a model to download.
9. **Loudness (S).** Bring the voice to the usual online level. Listen first: it matters little beside a document.

Later, if wanted: local music and effects, reuse of unchanged Beats between renders.

## The videos

On the author's disk only, in `out/similar-projects/`, which Git ignores: `etoki-core`, `etoki-plugin`, `explainroo`, `motlab`, `hyperframes`, `explainer-video` and `manim` (`.mp4`), and a `-changed` version of each except `etoki-core`.
