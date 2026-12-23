// Runs in the page: how much of E, T and O the K covers at each moment, in % of what could be seen of each without the K.
export const cover = async (step) => {
  const THREE = movement.THREE, W = 660, H = 300, codes = { E: 0xff0000, T: 0x00ff00, O: 0x0000ff, K: 0xffff00, i: 0xff00ff, ball: 0x00ffff }, keys = Object.keys(codes);
  const buf = new Uint8Array(W * H * 4);
  return movement.views.map(({ m, stage }) => {
    stage.size(W, H, 1);
    const target = new THREE.WebGLRenderTarget(W, H), plain = keys.map((k) => new THREE.MeshBasicMaterial({ color: codes[k], side: THREE.DoubleSide })), meshes = keys.map((k) => stage.made[k].children[0]), own = meshes.map((x) => x.material);
    target.texture.colorSpace = THREE.NoColorSpace; THREE.ColorManagement.enabled = false;
    plain.forEach((x, i) => x.color.set(codes[keys[i]]));
    const count = (on) => {
      const lines = stage.items.filter((x) => x.lm).map((x) => x.children.at(-1)); const were = lines.map((l) => l.visible); lines.forEach((l) => { l.visible = false; });
      meshes.forEach((x, i) => { x.material = plain[i]; x.visible = on.includes(keys[i]); });
      stage.gl.setRenderTarget(target); stage.gl.setClearColor(0, 1); stage.gl.clear(); stage.gl.render(stage.scene, stage.cam); stage.gl.readRenderTargetPixels(target, 0, 0, W, H, buf); stage.gl.setRenderTarget(null);
      meshes.forEach((x, i) => { x.material = own[i]; x.visible = true; }); lines.forEach((l, i) => { l.visible = were[i]; });
      const n = Object.fromEntries(keys.map((k) => [k, 0])), of = Object.fromEntries(keys.map((k) => [codes[k], k]));
      for (let i = 0; i < buf.length; i += 4) { const k = of[(buf[i] << 16) | (buf[i + 1] << 8) | buf[i + 2]]; if (k) n[k]++; }
      return n;
    };
    const at = [];
    for (let i = 0; i * step <= m.T + 1e-9; i++) {
      const t = i * step; stage.draw(t);
      const all = count(keys), without = count(keys.filter((k) => k !== 'K')), alone = Object.fromEntries(keys.map((k) => [k, count([k])[k]]));
      const part = (a, b) => (b ? 100 * (1 - a / b) : 0);
      at.push({ t, by: Object.fromEntries(['E', 'T', 'O'].map((k) => [k, part(all[k], without[k])])), hidden: Object.fromEntries(keys.map((k) => [k, part(all[k], alone[k])])) });
    }
    stage.gl.setClearColor(0xffffff, 1);
    return { id: m.id, name: m.name, called: m.called, at };
  });
};
