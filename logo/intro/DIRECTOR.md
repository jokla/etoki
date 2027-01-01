# How an explainer about Etoki begins

The logo opens into the name, and a title says what the explainer is about. Use it in explainers about Etoki itself, and only there. It needs the 3D Plugin, for the logo is an Assembly:

```yaml
# etoki.yaml
plugins:
  - ../../plugins/3d
  - ../../logo/intro
sound:
  effects: {}
```

```yaml
# the Script: these two in the stage, and the Beat first
models: { sensui: ../../../logo/sensui.yaml }
stage:
  - { id: logo, component: 3d/assembly, model: sensui, visible: true, area: { x: 0.14, y: 0.03, width: 0.72, height: 0.5 } }
  - { id: title, component: intro/title, area: { x: 0, y: 0.56, width: 1, height: 0.38 }, params: { title: Music and Sound effects, line: "What they do, and how to make your own" } }
chapters:
  - id: opening
    beats:
      - id: jingle
        say: "{logo view front 0s} {logo focus 0s} {sound intro/jingle} {logo play open +0.5s} {all focus 0.7s +0.4s} {logo view open 1s +0.8s} {logo view word 1.1s +2.1s} {title appear +3.86s}"
        duration: 6.4s
        music: { density: silent }
```

- Keep the offsets: the jingle is made for the movement. The ball leaves, goes through the porthole and lands on the i on a note each, and the title comes with the last one.
- **`title`**: what the explainer is about, in two to five words. **`line`**: what it goes through, in one short line; leave it out when the title says it all.
- The Bed begins after this Beat. The jingle is in F major, like the Score `acoustic-jazz`.
- Open the next Beat with `{all hide}`.
- The logo has its own colours with `logo/style.yaml`, which is the plain Style besides.
