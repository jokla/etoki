# 04: Pictures in Snapshots and preview

**What to build:** SVG and PNG Snapshots embed the picture as an image under the SVG shapes. `.excalidraw` holds it as an image element with its file data. `etoki preview` shows pictures and reloads when a used file changes.

**Blocked by:** 01

**Status:** resolved

- [x] Seam B: the SVG Snapshot is self-contained and matches the PNG
- [x] The `.excalidraw` file opens with the image in place and the shapes over it editable
- [x] Preview reloads when the Footage file changes

## Comments

- The picture in an SVG Snapshot is a PNG of exactly the pixels the frame has there, so camera, fading and cropping match the PNG Snapshot (tested to within 3 of 255 per channel).
- The `.excalidraw` image is the whole picture at full strength in stage coordinates, without the camera, as the shapes are. The file's structure is tested; it has not been opened in Excalidraw itself.
- Preview watches every file the stage shows, also outside the project, and MP4 and MOV files inside it, so a project whose video was missing recovers when it arrives.
