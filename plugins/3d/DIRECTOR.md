# 3D

Shows a physical product, an **Assembly**, in 3D.

- **Model `3d/assembly`:** `file` is a GLB file, relative to the Model file. Its outermost nodes are the **Parts**. The file's units do not matter, but Y must be up, as glTF says.
- **Component `3d/assembly`:** shows the whole Assembly from the front, slightly above, as large as its area allows. It needs a `model` and takes no `params`.
- The instance takes `appear`, `hide`, `dim` (`{device dim}` fades it, `{device appear}` brings it back) and `focus`.
- The picture fills its area with the theme's background colour, so it hides what lies under it. List anything drawn over it after it in `stage`.
- The Model is prepared once, which takes a moment, and again when the file changes.
