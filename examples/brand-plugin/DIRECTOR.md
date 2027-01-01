# Acme's sound

The Sound effects and the music of a made-up company, so that all its explainers sound alike.

| Name | For |
| --- | --- |
| `{sound acme/signature}` | the logo, once in an explainer, at its start: it is made for the Component `acme/logo` |
| `{sound acme/chime}` | something succeeds; takes the place of `success` |
| `{sound acme/low-chime}` | something fails; takes the place of `error` |

`acme/logo` is the logo: three parcels that stack up, and the name, each on a note of the signature. Begin an explainer with it, in a Beat of its own without music. The Bed then begins with its first bar after that Beat:

```yaml
- id: signature
  say: "{logo appear 0s} {sound acme/signature}"
  duration: 3.2s
  music: { density: silent }
```

Show the logo again at the end, without the signature: the last notes of the Score `acme/morning` are its notes. Both are in D major. Projects of the company have this in `etoki.yaml`:

```yaml
plugins:
  - etoki-plugin-acme
sound:
  bed: { score: acme/morning }
  effects:
    replace: { success: acme/chime, error: acme/low-chime }
```

Write `{sound success}` and `{sound error}` in Scripts as usual: they are heard as Acme's. Etoki never changes the pitch of these three. With another Score, set `bed.key` to D major, or to B minor for one in minor.
