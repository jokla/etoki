Status: ready-for-agent

# Spec: the showcase, "What is Etoki?"

Written on 23 December 2026 from the author's storyline of that day. It goes on where [the logo's spec](../logo/spec.md) stopped: the opening is done and stays as it is, wording included.

## Problem

`examples/what-is-etoki` has only its opening. The author's first video about Etoki, in a project of their own (`~/my-video`, `scripts/what-is-etoki.yaml`), tells what Etoki is, but shows neither 3D, nor Styles, nor the logo.

## Solution

One explainer of two minutes: the opening, the Beats of the author's first video with their drawn icons, and two new Chapters, on 3D and on Styles. The logo opens, waits in a corner, and comes back at the end to close.

## The story

Times are measured with the local voice (`af_heart`), Cues not counted. The narration is a draft for the author to change, except the opening. "Original" is the author's first Script.

| Beat | Narration | On screen | Starts |
| --- | --- | --- | --- |
| **Opening** | | | |
| `closed` | Some ideas are hard to describe. | The logo, closed. Unchanged | 0 s |
| `opens` | Open them up, piece by piece, with Etoki. | It opens into the word. Unchanged | 4 s |
| **What it is** | | | |
| `anything` | A workflow; a process. A piece of code, a machine, or just an idea: it can be anything. | The word moves to the top right corner. Five drawn icons appear, each on its word, and all of them move | 9 s |
| `script-file` | Etoki turns any of them into a short video, from one text file called a Script. | Original Beat 2: topics, Script, video | 17 s |
| **How it is made** | | | |
| `director` | You don't start from a blank page. Give your AI assistant any context you have: files, photos, videos. With the Director, a skill that comes with Etoki, it proposes the story, writes the Script, and changes what you ask. | Original Beat 3, with files, photos and videos going in where the document was | 23 s |
| **3D** | | | |
| `product` | Etoki does 3D, too, from real CAD models. Take a camera apart, piece by piece: the housing, the lenses, the circuit board, and the image sensor. | The camera of `how-a-camera-sees` opens slowly, with labels that follow as the view goes round | 39 s |
| `live` | In the HTML version it is drawn live: stop anywhere, turn it with your mouse, and explore it yourself. | The open camera turns; as when it is turned by hand, its labels are away until it rests | 51 s |
| **Styles** | | | |
| `styles` | 2D or 3D, one line sets the Style of everything. Choose one of nine, or make your own. | A product, a pipeline and cards in one picture: each Style sweeps across it, then all nine pass by at once in slanted strips | 60 s |
| **Why use it** | | | |
| `edit` | When the subject changes, edit the text and render again. No video editor, no new recording. | Original Beat 4 | 71 s |
| `without-ai` | Once the Script is written, you don't need the AI assistant any more. Render it yourself, as often as you like, and get the same video every time. | The assistant writes the Script and is crossed out; the Script becomes the video | 79 s |
| `local-first` | The voice and the rendering run on your own computer. | Original Beat 5 | 90 s |
| `own-project` | Create your own project, and customize it with new Plugins. | A project folder, and four pieces of a puzzle that go into it | 95 s |
| **When to use it** | | | |
| `outputs-fan` | Use Etoki when one explanation has to work in many places: a video for your docs, clips for your slides, a presentation to give live, and stills for a README. This video is one Script too. | Original Beat 6 | 100 s |
| **The end** | | | |
| `closes` | Got an idea? Dive in. | The word comes back from its corner to the centre and closes, quickly, into the submarine | 115 s |

## Decisions

- **The corner is the top right.** The original's scenes leave it free; the top left has icons in two of them.
- **It is the word that waits there, open.** The submarine is seen only at the start and at the end, so that the end answers the start.
- **The 3D is `how-a-camera-sees`,** the best we have: a product that opens. It keeps its own colours (`look: original`). Tried on 23 December: they look right on the white background, while the logo's Style paints the camera violet and orange.
- **The drawn icons are the author's,** from the Plugin in `~/my-video/infographic-plugin`. It is copied into the example, not into Etoki. The icons take the project's tones.
- **The Styles are Footage,** rendered from `examples/smart-camera`, because a project has one Style. That example has all three things to show.
- **Nothing here goes into other people's videos**, as the logo's spec says.

## What Etoki lacks

1. **Moving an instance.** An `area` cannot change, and `focus` moves the camera over the whole stage. A new Cue is needed ([02](issues/02-move-an-instance.md)). It is of use to anyone who keeps something in view while explaining something else.
2. **Outlines in a Plugin's own drawing.** In the logo's Style, white shapes with an outline lose the outline: the Script, the video and the document almost vanish. To be fixed in the icons, or in Etoki if other Plugins would meet it too ([03](issues/03-drawn-icons.md)).
3. **Photos and videos as context.** The Director's skill speaks of code, Markdown and documents; a video is only something to show. The narration promises more, so the skill has to say how it is done ([04](issues/04-director-photos-videos.md)). If that does not work well, the narration changes, not the truth.

## Testing

- `move`: where an instance is at any time, forwards and back, without a browser; in pinned Chromium, that the video is the same bytes twice and that a Presentation steps, pauses and goes back.
- Every Beat's settled frame is looked at, with the logo in its corner and nothing under it.
- **The Presentation plays smoothly in a visible Firefox at 4K, with the sound on.** Silent runs missed a fault in the opening before.
- The full test suite.

## Out of scope

- A Component that shows lines of text or code.
- Drawn icons as a part of Etoki.
- Changing the logo or its opening.
- Publishing on npm ([14](../logo/issues/14-register-on-npm.md) stays open).

## Tickets

| | Ticket | Blocked by |
| --- | --- | --- |
| 02 | [Move an instance](issues/02-move-an-instance.md) | 01 |
| 03 | [The drawn icons in the logo's colours](issues/03-drawn-icons.md) | 01 |
| 04 | [The Director takes photos and videos](issues/04-director-photos-videos.md) | 01 |
| 05 | [The 3D Chapter](issues/05-3d-chapter.md) | 01 |
| 06 | [The Styles Chapter](issues/06-styles-chapter.md) | 01 |
| 07 | [The whole showcase](issues/07-whole-showcase.md) | 02, 03, 04, 05, 06 |
| 08 | [The author watches it](issues/08-author-watches-it.md) | 07 |

01 is [the author's yes to this spec](issues/01-author-agrees.md).
