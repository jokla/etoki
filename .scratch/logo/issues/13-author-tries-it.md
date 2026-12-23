# 13: The author tries it

**What to build:** Nothing. The author watches the opening and says what feels wrong.

**Blocked by:** 06, 12

**Status:** ready-for-human

- [ ] Video and Presentation on a computer and a phone, also backwards and turned by hand
- [ ] Which Style should the showcase have?
- [ ] README on GitHub, light and dark; the tab icon among others
- [ ] The author says how the showcase goes on, for a spec of its own

## Comments

**23 December 2026:** the author likes the opening of the showcase and keeps its wording. In 4K the Presentation lagged towards the end of the opening. While a picture moved, its size went down after late frames and up again after quick ones, and every change of size made frames late itself. Now it only goes down while it moves, in at most three steps (`src/presentation/pictures.ts`). Still to hear from the author: the same in their own browser, and on a phone.

**Later that day:** now fine in the author's Chrome, but not in their Firefox, which takes 30 to 70 ms to bring a 4K picture from the graphics card onto another canvas. While a picture moves, the Presentation therefore shows the 3D Plugin's own canvas (`Painter.drawOwn`), and copies it once it rests. In a visible Firefox on the author's 4K-sized window, late frames in the three seconds after the first went from 8 of 171 to 0 of 180, at full instead of half size.

**After that:** in the author's Firefox it still stuck for a moment in the same place. From 0.5 to 0.9 s of the opening the camera comes nearer, and the 3D Plugin's canvas grew with every frame; each new size takes new memory on the graphics card. Counting the page's frames had not shown it: a picture was ready up to 58 ms after its frame began, not 18. The canvas now has the size of the whole frame, and CSS shows the picture's part of it. In that half second 6 and 7 pictures took more than 30 ms before, and 1, 0 and 0 now.
