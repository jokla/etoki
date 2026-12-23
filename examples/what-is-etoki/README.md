# What is Etoki?

The showcase of Etoki, about itself. **So far it is only the opening**, 9 seconds: the logo is a small submarine, and opens into the name. The rest will follow in Chapters of their own.

```bash
npm run etoki -- render examples/what-is-etoki/scripts/what-is-etoki.yaml
```

The outputs land in `out/what-is-etoki/`. `01-opening.mp4` is the opening alone, which a project without the 3D Plugin can show as Footage. Render with `--no-captions` for that, or its captions are in the picture.

- **Another Style:** change the one line `style:` in [etoki.yaml](etoki.yaml), for example to `papercut`.
- **The logo** is made in [`logo/`](../../logo) and copied here. After a change there, copy `sensui.glb` again. It is Etoki's own: Etoki puts it into no one else's explainers.
- **What it was made from** is in [SOURCES.md](SOURCES.md).
