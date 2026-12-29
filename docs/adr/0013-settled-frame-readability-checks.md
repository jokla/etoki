# Settled-frame readability checks run on the display list

Every Beat ends on a settled frame where a viewer can pause. Small text, low contrast, colliding labels, text clipped by the Stage or camera, blank frames and repeated Element ids were only caught by looking at Snapshots. `etoki check` (and every `render`, `snapshot` and `preview`) now inspects each Beat's settled frame directly from the dressed display list in Node, without launching a browser.

## Decisions

Thresholds scale with `frameScale = min(output.width, output.height) / 1080`:

- **Minimum text size:** `24 × frameScale` px. For an instance shrunk by `move`, the check uses its home font size so shrunk moved instances pass while genuinely tiny text is still caught.
- **Contrast:** at least `3.0:1` WCAG contrast against the painted backing behind the text, folding group opacity on both backing and text; `rim`-med text is checked against `kit.look.paper`. Checks are skipped for dimmed Elements and text over an uncovered picture, filled path/line, or unknown CSS colour.
- **Overlap:** text-vs-text and text-vs-shape collisions over `4 × frameScale` px in both axes, using ink-tight vertical bounds and real font letter widths (Style fonts, Inter, or the theme font file). Enclosing containers and same-Element shapes drawn *behind* text are allowed; shapes painted *over* text and opaque occluders are accounted for. Pairs already reported by `areaProblems` are skipped to avoid duplicate noise.
- **Out of frame:** text extending more than `2 × frameScale` px past the Stage (skipping bottom hits already reported by `bandProblems`), or cut off by the focused camera view.
- **Empty Stage:** any Beat whose settled frame has zero visible drawings intersecting the camera view and no visible picture layer.
- **Duplicate Element ids:** duplicate declared `ElementDecl` ids and duplicate drawn declared `node.id` values.

Exact checks (small text, out of frame / camera clipping, empty Stage, duplicate Element ids) are hard errors (`ProjectError`) that stop `check`, `render`, `snapshot`, and `preview`. Heuristic checks (low contrast, overlap) are suggestions (`advice`), printed by `etoki check` without blocking renders, so a false positive in a third-party Plugin never prevents taking a Snapshot to inspect it. A Component may opt out of individual readability checks with `unchecked?: readonly ReadabilityCheck[]` (`'smallText' | 'contrast' | 'overlap' | 'outOfFrame'`), and a Component may mark miniature icon labels or Style halos `decorative: true` on `Text` or `Group`, or intentionally dimmed unnamed context groups `dimmed: true` on `Group` (skipping contrast advice only). Empty Stages and duplicate Element ids cannot be opted out.

## Considered Options

- **Browser DOM inspection (`getBBox`):** exact pixel bounds, but slow and requires Chromium during `etoki check` and unit tests.
- **All checks as hard errors (`ProjectError`):** blocks unreadable videos, but heuristic false positives on contrast or overlap from a third-party Plugin would stop `render` and `snapshot`.
- **All checks as suggestions (`advice`):** never blocks, but lets obviously broken frames (tiny text, clipped text, blank Stages, duplicate ids) ship silently.
- **Per-Script opt-out in YAML:** would let authors silence a third-party Plugin without editing it, left open for a follow-up if needed.

## Consequences

Core Components (`graph`, `illustrated-graph`, `timeline`, `latency-bar`, `callout`) compensate for Style font scaling (`size`, `headingSize`) and scale up on larger frames (such as 4K) so every example passes across every shipped Style.

Unstyled text measurements read real Inter glyph advances (or the project's `theme.font` file) instead of the flat `0.55 em` estimate.
