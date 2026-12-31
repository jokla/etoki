# Acme's sound

The Sound effects and the music of a made-up company, so that all its explainers sound alike.

| Name | For |
| --- | --- |
| `{sound acme/signature}` | the logo, once in an explainer, at its start or its end |
| `{sound acme/chime}` | something succeeds; takes the place of `success` |
| `{sound acme/low-chime}` | something fails; takes the place of `error` |

The Score `acme/morning` has the notes of the signature in its melody, and the same key, D major. Projects of the company have this in `etoki.yaml`:

```yaml
plugins:
  - etoki-plugin-acme
sound:
  bed: { score: acme/morning }
  effects:
    replace: { success: acme/chime, error: acme/low-chime }
```

Write `{sound success}` and `{sound error}` in Scripts as usual: they are heard as Acme's. Etoki never changes the pitch of these three. With another Score, set `bed.key` to D major, or to B minor for one in minor.
