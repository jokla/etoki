# What is Etoki?

The showcase of Etoki, about itself, in a minute and three quarters: drawn scenes, a camera taken apart in 3D, videos on its sensor and its monitor, and the same three things in five Styles. The logo is a small submarine that opens into the name; the name waits in a corner and closes again at the end.

```bash
npm run etoki -- render examples/what-is-etoki/scripts/what-is-etoki.yaml
```

The outputs land in `out/what-is-etoki/`. `01-opening.mp4` is the opening alone, which a project without the 3D Plugin can show as Footage. Render with `--no-captions` for that, or its captions are in the picture.

- **Another Style:** change the one line `style:` in [etoki.yaml](etoki.yaml), for example to `papercut`.
- **The logo** is made in [`logo/`](../../logo) and copied here. After a change there, copy `sensui.glb` again. It is Etoki's own: Etoki puts it into no one else's explainers.
- **The drawn icons** are a Plugin of this project, [`infographic-plugin/`](infographic-plugin), in the tones of its Style.
- **The videos of the five Styles** are made by [`footage/make.mjs`](footage/make.mjs) from three small Scripts beside it. Run it again when a Style changes.
- **What it was made from** is in [SOURCES.md](SOURCES.md).
