# 06: Labels come back on a turned product

**What to build:** Labels fade out when the product is turned or zoomed by hand and, once it has rested for 0.3 s, fade in at places that fit the new view. On the way back they fade out, and return once the camera is back.

**Blocked by:** none. It works at the end of a Beat without a Pause, and in a Pause once 05 is done.

**Status:** ready-for-agent

- [ ] Seam A: labels for a turned camera point at their Parts, and one whose Part cannot be seen is left out
- [ ] Seam B: at rest after a drag, the labels show at other places than the Script's; while turning, and on the way back, they do not
- [ ] Seam B: back at the Script's camera, the stage is exactly what it was before
- [ ] Over a stand-in still in the middle of a Beat, labels stay hidden, also in a Pause
- [ ] Core knows nothing of cameras or labels; what it offers Plugins is documented where `ByHand` is
- [ ] Nothing is laid out or drawn while nothing changes
- [ ] Videos and Snapshots are the same bytes

## Comments
