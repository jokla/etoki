# 10: A camera without perspective

**What to build:** `perspective: false` in a `3d/assembly` Model: Parts at different depths come out at the same size.

**Blocked by:** none

**Status:** ready-for-agent

- [ ] Seam A: two equal Parts at different depths have the same size in the picture; `project` puts labels where they are drawn
- [ ] Seam B: the same, drawn, in the original look and in a Style
- [ ] Views, `orbit`, a Part in view and turning by hand work with it, and nothing flickers or is cut off
- [ ] Without the setting every picture is the same bytes as before
- [ ] Director notes say when to use it

Simplest first: the same camera, very far away with a very narrow angle, so that `views`, `labels` and `hand` stay as they are. Take a real orthographic camera only if depth gets too coarse (shadows, lines, the order of see-through Parts).

## Comments
