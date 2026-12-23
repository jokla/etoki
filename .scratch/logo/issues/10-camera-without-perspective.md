# 10: A camera without perspective

**What to build:** `perspective: false` in a `3d/assembly` Model: Parts at different depths come out at the same size.

**Blocked by:** none

**Status:** resolved

- [x] Seam A: two equal Parts at different depths have the same size in the picture; `project` puts labels where they are drawn
- [x] Seam B: the same, drawn, in the original look and in a Style
- [x] Views, `orbit`, a Part in view and turning by hand work with it, and nothing flickers or is cut off
- [x] Without the setting every picture is the same bytes as before
- [x] Director notes say when to use it

Simplest first: the same camera, very far away with a very narrow angle, so that `views`, `labels` and `hand` stay as they are. Take a real orthographic camera only if depth gets too coarse (shadows, lines, the order of see-through Parts).

## Answer

`perspective: false` in the Model. The camera stays a perspective one, 1000 units away with a narrow angle (`cameraOf` in `plugins/3d/src/camera.ts`); poses, views, labels and the hand keep working in the distance of the usual lens. `depthsOf` gives the renderers close near and far planes and, for the Styles' depth, the usual distance.

Differences from the ticket, and from the camera with perspective:
- Not exactly the same size: Parts 1 unit apart in depth differ by a thousandth (about a pixel at 1080p).
- A view is framed by what is seen from in front, and the camera does not stand back from the product when it turns far or when turned by hand.
- Nothing dissolves for being near, so in a close-up a Part in front fades only if it hides the viewed one.
- Seen level, the floor and its shadow are edge-on and do not show.

Limits:
- A Part more than 100 units from what the camera looks at is not drawn.
- Turning by hand is tested as plain maths only, not tried in a browser Presentation.

## Comments
