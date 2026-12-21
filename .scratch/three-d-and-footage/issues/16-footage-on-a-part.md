# 16: Footage on a Part

**What to build:** `on: device.monitor` plays a Footage instance on the Part's largest flat face, with `turn` to rotate it. Its Cues do not change.

**Blocked by:** 02, 08

**Status:** resolved

- [x] Seam B: with a clip that shows its frame number, the Part shows the expected frame, upright and not mirrored
- [x] The picture stays on the Part while it moves and the camera orbits
- [x] A Part without a flat face, or an unknown one, is an error
- [x] It works in the Presentation and in Snapshots

## Comments

**21 December 2026.** Built.

- **Core:** a stage instance may have `on: <instance>.<element>` (no `area` then) and `turn: 0|90|180|270` (clockwise). The host's Component says which elements offer a surface with `Component.surface({ element, params, model })` (undefined = yes, else the reason). The frame gives the picture no layer of its own: the host's `PictureLayer.surfaces` lists `{ element, instance, component, data, turn, opacity }` while the Footage is seen, and `DrawContext.surfaces` names the host's elements that carry one. `Pictures.ready` gets each surface ready with its own painter and hands the host's painter `SurfacePicture`s (`ready(data, running, surfaces)`), whose `draw(ctx, box)` already turns and fades it. So the Presentation's `<video>`, the renderer's decoder, the sound and the stills work as for Footage in an area.
- **3D:** preparing gives each Part a `face` (`plugins/3d/src/prepare/faces.ts`): coplanar triangles (to 1e-3 in normal, 1e-4 Assembly units in place) count as one face, even when apart; the largest wins, ties go to the one facing out of the Assembly's middle, then to the order of the planes, so the file's order does not matter. Less than a sixteenth of the Part's surface is no face (a ball). The face is a rectangle, upright (top up; on a face lying flat, to the back). `AssemblyState.screens` carries the faces in use; `src/draw/screens.ts` puts a mesh 1e-3 in front of the face, with a 1024-pixel canvas as emissive map, as a piece of the Part, so it moves, fades, hides and xrays with it and is rebuilt with the scene when WebGL comes back. It glows (unaffected by the light, not tone mapped) and throws no shadow; around a picture that does not fill the face it is black.
- **`presentation.footage: files`:** a video drawn on a Part stays embedded, and `render` warns that it does (WebGL refuses a video from a file next to a page opened from disk).
- **Tests:** `test/footage-on-part.test.ts` (A: layers, faces, check errors, sound), `test/footage-on-part-render.test.ts` (B: frame number upright and not mirrored, `turn: 90`, two Assemblies, while exploding and orbiting, faded, xrayed, hidden), `test/footage-on-part-presentation.test.ts` (B: embedded, WebGL lost and restored, `files`, sound). New fixture `test/fixtures/footage/assets/frame-numbers-top.mp4`: bits in its top half only, so upside down shows.
- Not done: a way to choose another face than the largest. The workaround is a Part of its own for the screen.
