# 13: Live 3D in the Presentation

**What to build:** The Presentation draws the Assembly live. Dragging turns it, the wheel or a pinch zooms, and the next step glides back to the Script's camera. Each Beat carries a still for devices without WebGL.

**Blocked by:** 03, 10

**Status:** ready-for-human

- [x] Seam B: dragging changes the view, and stepping brings back exactly the Script's
- [x] Seam B: with WebGL disabled, each Beat shows its still and stepping works
- [x] A swipe that starts on the product turns it; elsewhere it steps
- [ ] By hand: Chrome, Firefox and a phone (recorded in Comments)

## Comments

- **Core stays free of 3D.** A painter may offer `byHand` (`holds`, `turn`, `zoom`, `back(share)`, in `src/picture/painter.ts`); the Presentation takes hold of whatever offers it, and lets go on every step, including Back, Home, a click in the outline and autoplay moving to another Beat. The page owns the clock of the way back (0.8 s); the painter only gets the share. A Component asks for stills with `still: true`.
- **The 3D Plugin's hand** (`plugins/3d/src/hand.ts`) is plain maths: an offset (yaw, pitch, target, zoom) on top of the Script's camera, so turning while a Beat plays keeps the Script's motion. Turned far, the camera backs out of the Parts; zoom stops at the surface. Letting go plans the way back with `plan()` from wherever it was. Hit testing uses the Parts' boxes, a little larger, so thin Parts are easy to catch.
- **Drawing** happens only when a picture's data, box, opacity or still changes, or the hand moves it: a settled Beat, or a playing Beat that does not change the Assembly, draws nothing. Shaders are compiled when the Assembly opens.
- **Stills** are WebP (quality 0.8) of the picture alone at each Beat's settled frame, at its stage size, each different image once. The demo below (1280×720, six Beats) carries 4 images, 33 KB in base64, in a 1.8 MB file; 320×180 test stills are about 2-8 KB each. On a Beat's first frame the previous Beat's still is shown. The size warning (25 MB, largest items) already existed from issue 03; it now lists "the stills" too. The preview does not render stills.
- **WebGL lost** (device sleep, too many contexts): the painter throws in `ready`, the still stands in, and when the browser gives WebGL back the Assembly is built again and drawn live. Each Assembly instance has its own WebGL context; browsers allow about 16.
- Seam B: `test/assembly-presentation.test.ts` (drag, wheel, pinch, swipes on and off the product, keys during a drag, turning while playing, no drawing at rest, context lost and restored, no WebGL at all, two Assemblies in small areas with `focus`).

### For the author: try by hand

Open `speaker.html` (the demo, made from generated boxes) in each of these, and step through with → or taps.

1. **Chrome, desktop:** drag the speaker; it turns and stays turned. Scroll the wheel on it (zooms) and beside it (nothing). Press → : it glides back. Drag, and press → while still holding the mouse. On the exploded Beats, turn it all the way round: the camera should never pass through a Part. Is turning smooth?
2. **Firefox, desktop:** the same; and a trackpad pinch on the speaker zooms it, not the page.
3. **A phone (Android Chrome and iPhone Safari):** swipe on the speaker to turn it, up and down too; the page must not scroll or reload. Swipe beside it: it steps. Pinch on it: zooms, the page does not. Tap: next step. Hold the phone sideways and try again. Leave it locked for a minute and come back: it shows the still, then the live 3D.
4. Anywhere: with WebGL turned off (Firefox `about:config`, `webgl.disabled` true), each Beat shows its still and stepping works.

Record here what you saw in each browser, and tick the criterion.

### 4K follow-up (the author: "looks like low resolution… the cube looks quite cheap")

- **Cause of the blur:** every picture canvas had the frame's own pixels (1280×720 in the demo) and the browser stretched it. Measured on a 3840×2160 screen: full screen at devicePixelRatio 1 showed it at 3524×1982 device pixels, at 1.5 at 3366×1893, at 2 at 3208×1805; in a window (2400×1500 at 1, 1600×1000 at 1.5, 1200×750 at 2) at 2084×1172, 1926×1083, 1768×995. All were drawn from 1280×720, up to 2.75× stretched.
- **Now** (`src/presentation/pictures.ts`): a canvas has as many pixels as the screen shows it with (the frame's shape fitted into the canvas element, times `devicePixelRatio`, at most 8192 a side), checked on every animation frame, so resizing and moving the window to another screen draw it again. Painters still draw in frame pixels: the canvas gets a scale transform, so the 3D painter (which already drew the pixels it covers), Footage and stills need no change. The SVG stage was already vector and sharp. The canvases above are now exactly those device sizes.
- **Speed:** on this machine's GPU (RTX 5080, headless Chromium) turning by hand on every frame keeps 60 frames a second at every size above, at full resolution. In software (SwiftShader, as a stand-in for a weak GPU) full 4K turned at 4.6-5 frames a second. So a moving picture (turned by hand, or playing) whose frames come slower than 40 a second is drawn with fewer pixels, never fewer than the frame has, and drawn sharp again 0.15 s after it stops (`data-etoki-ready` is `moving` meanwhile). The cost shows two frames after the drawing (the browser draws behind), so the share is adjusted from the next three frames. In software at 4K the old box demo turned at 6-9 frames a second (down to 1280×720 pixels; it was about 10 at 1280×720 before), the new 34k-triangle demo at about 3, where triangles cost more than pixels; both sharp at rest. On a GPU nothing is lowered.
- **Stills** (no WebGL) stay at the stage size (1280×720 WebP): on 4K they are stretched and soft, with some WebP smearing on fine detail such as the grille's holes (`after-4k-still-crop.png`). Good enough as a stand-in.
- **Videos are the same bytes:** the export path is untouched; a Seam B test checks a 3D video's SHA-256 against the one rendered before this change.
- **The look:** antialiasing (MSAA) works at every size; edges are clean at 4K and at 964×542; at 1× in a small window the grille's holes are still 3-4 pixels and do not break up. The Plugin itself was not the cause, so it is unchanged: normals on curved CAD are smooth (cone, magnet, dome), the environment light is there in the Presentation, the Presentation's picture is pixel for pixel the Snapshot's at the same size (same colour space and tone mapping as the video), and the 2048 shadow map gives soft, unpixelated floor shadows at 4K. The cheap look was the demo: seven plain boxes with no materials, drawn blurred.
- **New demo** (`reference/live-3d-4k/`, the same Script): a speaker as Parts written as code (replicad): a white-plastic cabinet with 6 mm rounded edges, a steel grille with hexagonal perforations (22k triangles), a black baffle behind it, a black woofer with a rolled surround and dust cap, a brushed-aluminium dome tweeter, a steel magnet pot, a black back panel with a bass port, a circuit board, rubber feet and a glowing light on top. 34k triangles; preparing takes about 22 s the first time.

For the author: open `speaker.html` from `live-3d-4k` on the 4K monitor, full screen and in a window, and move the window between screens of different scaling; it should be sharp at rest, and while turning (on a weak machine, slightly soft while it moves, sharp once it stops). `before-4k-crop.png` / `after-4k-crop.png` are the same corner at 3840×2160 before and after.

### On the author's phone (Android Chrome, 22 December 2026)

- **It stopped for good in Beat 2 of the showcase**, at 28%. Found again in headless Chromium with a phone's settings: `layOut` failed when the only labelled Part was hidden at that moment, and one failing frame ended the page's frame loop. The video missed that moment because it only looks at whole frames.
- **Fixed:** the label failure itself, and the page now goes on after a frame that fails. A voice that stands still without ending no longer holds the Beat for more than 3 seconds. Tests in `test/voice-presentation.test.ts` and `test/assembly-labels.test.ts`.
- To be tried again on the real phone by the author.

### The author's phone (22 December 2026)

- The first try on a phone (Chrome) got stuck; the cause was a frame that failed when no label was left to lay out, and one failing frame ended the player. Fixed; the author confirmed that it plays.
- Then the work for each frame during camera moves was cut from 8 to 1 ms (desktop figure). The author: "it feels smooth on my phone".
- Still by hand: Chrome and Firefox on the 4K desktop, and turning the product by finger on the phone.

### The way back from the hand (22 December 2026)

The author turned and zoomed far away in the first Beat, played it, and saw the camera snap at the end. Autoplay did not let go when it started a ready Beat, only at the next one, and every way back took 0.8 s. Now any Beat that starts lets go at once, and the way back takes 0.8 to 2.2 s by how far it is, at an even pace (`test/assembly-hand.test.ts`, `test/assembly-presentation.test.ts`).
