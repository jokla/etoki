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
