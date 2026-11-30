/*
 * PROTOTYPE, throwaway. Not part of Etoki.
 *
 * Question: how should the Presentation show that a Beat's animation is running, that it has
 * finished and the presenter should press Next, and whether any animation is still coming?
 *
 * Four variants over the real Presentation, switchable with ?variant=A|B|C|D, the floating bar,
 * or the [ and ] keys (the arrow keys stay the Presentation's own). ?tight=1 tries a behaviour
 * change: a Beat settles as soon as its last animation ends, not when its narration would end.
 *
 * Injected into a rendered Presentation by build.mjs. It only reads the page (the scene JSON and
 * the data-etoki-* attributes on <body>) and, for the tight mode, sends the page a Next key.
 */
(() => {
  const scene = JSON.parse(document.getElementById('etoki-data').textContent).scene;
  const chapters = scene.timeline.chapters;
  const beats = chapters.flatMap((c) => c.beats);
  const DEFAULT_TRANSITION = 0.4;
  const durationOf = (cue) => {
    const arg = cue.args.find((a) => /^\d+(\.\d+)?(ms|s)$/.test(a));
    if (arg === undefined) return DEFAULT_TRANSITION;
    return arg.endsWith('ms') ? parseFloat(arg) / 1000 : parseFloat(arg);
  };
  // Per Beat: each Cue's animation window, in seconds from the Beat's start.
  const info = beats.map((b) => {
    const anims = b.cues.map((c) => ({ t0: c.time - b.start, t1: c.time - b.start + durationOf(c), label: `${c.target} ${c.action}` }));
    const animEnd = anims.reduce((m, a) => Math.max(m, a.t1), 0);
    return { beat: b, anims, animEnd, length: b.end - b.start };
  });

  const params = new URLSearchParams(location.search);
  const VARIANTS = [
    ['A', 'Beat strip'],
    ['B', 'Beat outline'],
    ['C', 'Stage signal'],
    ['D', 'Script line'],
  ];
  let variant = VARIANTS.some(([k]) => k === params.get('variant')) ? params.get('variant') : 'A';
  let tight = params.get('tight') !== '0';

  // ---- reading the player's state -------------------------------------------------------
  let lastBeat;
  let lastPhase;
  let playStart = 0;
  function state(now) {
    const id = document.body.dataset.etokiBeat;
    const phase = document.body.dataset.etokiPhase;
    const index = beats.findIndex((b) => b.id === id);
    if (id !== lastBeat || phase !== lastPhase) {
      if (phase === 'playing') playStart = now;
      lastBeat = id;
      lastPhase = phase;
    }
    const i = info[index];
    const elapsed = phase === 'ready' ? 0 : phase === 'settled' ? i.length : Math.min((now - playStart) / 1000, i.length);
    const fired = i.anims.filter((a) => a.t0 <= elapsed).length;
    const animating = i.anims.some((a) => a.t0 <= elapsed && elapsed < a.t1);
    const last = index === beats.length - 1;
    // ready: Next plays it. animating: wait. waiting: nothing more is coming but the Beat is still
    // running out its narration time. done: press Next.
    let mode;
    if (phase === 'ready') mode = 'ready';
    else if (phase === 'settled') mode = last ? 'end' : 'done';
    else if (elapsed < i.animEnd) mode = 'animating';
    else mode = 'waiting';
    return { index, phase, elapsed, fired, animating, mode, info: i, chapterId: i.beat.chapterId };
  }

  // The tight mode: settle as soon as the last animation is over.
  function enforceTight(s) {
    if (!tight || s.phase !== 'playing') return;
    if (s.elapsed >= s.info.animEnd + 0.15) document.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true }));
  }

  const plural = (n, w) => `${n} ${w}${n === 1 ? '' : 's'}`;
  const remaining = (s) => s.info.anims.length - s.fired;
  const label = (s) => {
    switch (s.mode) {
      case 'ready': return s.info.anims.length === 0 ? 'Press → · no animation in this Beat' : `Press → to play · ${plural(s.info.anims.length, 'animation')}`;
      case 'animating': return remaining(s) > 0 ? `Animating · ${remaining(s)} more coming` : 'Animating · last one';
      case 'waiting': return 'No more animation · Beat still running';
      case 'done': return 'Done · press → for the next Beat';
      case 'end': return 'End of the Script';
    }
  };

  // ---- shared styles --------------------------------------------------------------------
  const css = document.createElement('style');
  css.textContent = `
  :root{--acc:#5b8cff;--ok:#3ecf8e;--wait:#f0b429;--dim:#444;--muted:#888}
  .proto-hidden{display:none!important}
  @keyframes proto-pulse{0%,100%{opacity:1}50%{opacity:.45}}
  @keyframes proto-nudge{0%,100%{transform:translateX(0)}50%{transform:translateX(4px)}}
  kbd.proto{display:inline-block;border:1px solid #666;border-bottom-width:2px;border-radius:4px;padding:0 5px;font:12px Inter,sans-serif;color:#eee;background:#222}

  /* switcher */
  #proto-bar{position:fixed;right:14px;top:10px;z-index:99;display:flex;gap:10px;align-items:center;
    background:#fff;color:#111;border-radius:999px;padding:6px 10px;box-shadow:0 4px 18px #0008;font:13px Inter,sans-serif;opacity:.25;transition:opacity .2s}
  #proto-bar:hover{opacity:1}
  #proto-bar button{border:0;background:#eee;border-radius:999px;width:26px;height:26px;cursor:pointer;font-size:14px}
  #proto-bar b{min-width:150px;text-align:center}
  #proto-bar label{display:flex;gap:4px;align-items:center;cursor:pointer;border-left:1px solid #ccc;padding-left:10px}

  /* A: beat strip */
  body.proto-A{grid-template-rows:1fr auto auto auto}
  #proto-strip{grid-column:2;display:flex;align-items:center;gap:14px;padding:8px 16px;background:#161616;border-top:1px solid #222}
  body.hide-chapters #proto-strip{grid-column:1}
  #proto-strip .track{flex:1;display:flex;gap:10px}
  #proto-strip .chap{display:flex;flex-direction:column;gap:3px;min-width:0}
  #proto-strip .chap span{font-size:11px;color:var(--muted);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
  #proto-strip .chap.current span{color:#ddd}
  #proto-strip .segs{display:flex;gap:3px}
  #proto-strip .seg{position:relative;height:14px;border-radius:3px;background:#2a2a2a;overflow:hidden}
  #proto-strip .seg .fill{position:absolute;inset:0 auto 0 0;background:#3a4a6a}
  #proto-strip .seg.past .fill{width:100%!important;background:#3a4a6a}
  #proto-strip .seg.current{outline:2px solid var(--acc);outline-offset:1px}
  #proto-strip .seg.current .fill{background:var(--acc)}
  #proto-strip .seg.current.done .fill{background:var(--ok)}
  #proto-strip .dot{position:absolute;top:4px;width:6px;height:6px;margin-left:-3px;border-radius:50%;background:#777}
  #proto-strip .dot.fired{background:#fff}
  #proto-strip .pill{white-space:nowrap;padding:5px 12px;border-radius:999px;font-size:13px;min-width:260px;text-align:center}
  .m-ready .pill,.m-ready.pill{background:#2b3550;color:#cfe0ff}
  .m-animating .pill,.m-animating.pill{background:#1e2a4a;color:#9fbaff}
  .m-waiting .pill,.m-waiting.pill{background:#3a3018;color:var(--wait)}
  .m-done .pill,.m-done.pill{background:#173a2b;color:var(--ok);animation:proto-pulse 1.6s infinite}
  .m-end .pill,.m-end.pill{background:#2a2a2a;color:#aaa}

  /* B: beat outline */
  #proto-outline{grid-row:1/5;width:300px;overflow:auto;padding:10px 8px;background:#1b1b1b;font-size:13px}
  body.proto-B #chapters{display:none}
  body.hide-chapters #proto-outline{display:none}
  #proto-outline h4{margin:12px 6px 4px;font-size:11px;text-transform:uppercase;letter-spacing:.06em;color:var(--muted);cursor:pointer}
  #proto-outline h4.current{color:#fff}
  #proto-outline .row{position:relative;display:grid;grid-template-columns:18px 1fr auto;gap:6px;align-items:start;padding:6px;border-radius:5px;color:#888}
  #proto-outline .row.past{color:#aaa}
  #proto-outline .row.current{background:#262c3a;color:#fff}
  #proto-outline .row.current.m-done{background:#1b3328}
  #proto-outline .icon{font-size:12px;line-height:18px;text-align:center}
  #proto-outline .text{line-height:18px;overflow:hidden;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical}
  #proto-outline .dots{display:flex;gap:3px;padding-top:6px}
  #proto-outline .dots i{width:6px;height:6px;border-radius:50%;background:#444}
  #proto-outline .dots i.fired{background:var(--acc)}
  #proto-outline .row.m-done .dots i.fired{background:var(--ok)}
  #proto-outline .bar{position:absolute;left:6px;right:6px;bottom:2px;height:2px;background:#333;border-radius:2px;overflow:hidden}
  #proto-outline .bar div{height:100%;background:var(--acc)}
  #proto-outline .next{grid-column:2/4;margin-top:4px;color:var(--ok);font-size:12px;animation:proto-pulse 1.6s infinite}
  #proto-outline .wait{grid-column:2/4;margin-top:4px;color:#9fbaff;font-size:12px}

  /* C: stage signal */
  #proto-signal{position:fixed;z-index:50;pointer-events:none}
  #proto-signal .edge{position:absolute;left:0;bottom:0;height:4px;background:var(--acc);transition:background .2s}
  #proto-signal.m-done .edge{background:var(--ok)}
  #proto-signal .badge{position:absolute;right:18px;bottom:18px;width:64px;height:64px}
  #proto-signal .badge svg{width:64px;height:64px}
  #proto-signal .badge .n{position:absolute;inset:0;display:grid;place-items:center;font:600 18px Inter,sans-serif;color:var(--acc)}
  #proto-signal.m-done .badge,#proto-signal.m-ready .badge{animation:proto-nudge 1.2s infinite}
  #proto-signal .hint{position:absolute;right:92px;bottom:36px;font:13px Inter,sans-serif;color:#333;background:#fffd;padding:3px 8px;border-radius:4px;white-space:nowrap}

  /* D: script line */
  body.proto-D #notes{display:none}
  #proto-script{grid-column:2;padding:10px 16px 12px;background:#1b1b1b;font-size:20px;line-height:1.5;display:flex;gap:14px;align-items:flex-end}
  body.hide-chapters #proto-script{grid-column:1}
  body.proto-D{grid-template-rows:1fr auto auto auto}
  body.hide-notes #proto-script{display:none}
  #proto-script .words{flex:1}
  #proto-script .w{color:#666;transition:color .1s}
  #proto-script .w.said{color:#eee}
  #proto-script .cue{display:inline-block;vertical-align:middle;width:9px;height:9px;margin:0 3px 3px;transform:rotate(45deg);border:1.5px solid var(--acc)}
  #proto-script .cue.fired{background:var(--acc)}
  #proto-script .next{font-size:15px;white-space:nowrap;padding:4px 12px;border-radius:999px}
  `;
  document.head.append(css);

  // ---- A: beat strip --------------------------------------------------------------------
  const strip = document.createElement('div');
  strip.id = 'proto-strip';
  const totalPerChapter = chapters.map((c) => c.end - c.start);
  strip.innerHTML =
    `<div class="track">` +
    chapters
      .map((c, ci) =>
        `<div class="chap" data-ch="${c.id}" style="flex:${totalPerChapter[ci]}"><span>${c.title ?? c.id}</span><div class="segs">` +
        c.beats
          .map((b) => {
            const i = info[beats.indexOf(b)];
            const dots = i.anims.map((a) => `<i class="dot" style="left:${(a.t0 / i.length) * 100}%"></i>`).join('');
            return `<div class="seg" data-beat="${b.id}" style="flex:${i.length}"><div class="fill" style="width:0"></div>${dots}</div>`;
          })
          .join('') +
        `</div></div>`,
      )
      .join('') +
    `</div><div class="pill"></div>`;

  function drawA(s) {
    strip.className = `m-${s.mode}`;
    strip.querySelector('.pill').textContent = label(s);
    strip.querySelectorAll('.chap').forEach((el) => el.classList.toggle('current', el.dataset.ch === s.chapterId));
    strip.querySelectorAll('.seg').forEach((el, i) => {
      el.classList.toggle('past', i < s.index);
      el.classList.toggle('current', i === s.index);
      el.classList.toggle('done', i === s.index && (s.mode === 'done' || s.mode === 'end'));
      const fill = el.querySelector('.fill');
      fill.style.width = i < s.index ? '100%' : i === s.index ? `${(s.elapsed / info[i].length) * 100}%` : '0';
      el.querySelectorAll('.dot').forEach((d, k) => d.classList.toggle('fired', i < s.index || (i === s.index && info[i].anims[k].t0 <= s.elapsed && s.phase !== 'ready')));
    });
  }

  // ---- B: beat outline ------------------------------------------------------------------
  const outline = document.createElement('nav');
  outline.id = 'proto-outline';
  const short = (t) => (t.length > 70 ? `${t.slice(0, 68)}…` : t);
  outline.innerHTML = chapters
    .map(
      (c) =>
        `<h4 data-ch="${c.id}">${c.title ?? c.id}</h4>` +
        c.beats
          .map((b) => {
            const i = info[beats.indexOf(b)];
            const dots = i.anims.length === 0 ? '<span style="font-size:11px;color:#666">still</span>' : i.anims.map(() => '<i></i>').join('');
            return `<div class="row" data-beat="${b.id}"><span class="icon"></span><span class="text">${short(b.caption)}</span><span class="dots">${dots}</span><div class="bar"><div></div></div><div class="foot"></div></div>`;
          })
          .join(''),
    )
    .join('');
  outline.addEventListener('click', (e) => {
    const h = e.target.closest('h4');
    if (h) document.querySelector(`#chapters button[data-etoki-chapter="${h.dataset.ch}"]`)?.click();
  });

  function drawB(s) {
    outline.querySelectorAll('h4').forEach((h) => h.classList.toggle('current', h.dataset.ch === s.chapterId));
    outline.querySelectorAll('.row').forEach((row, i) => {
      const cur = i === s.index;
      row.className = `row ${i < s.index ? 'past' : ''} ${cur ? `current m-${s.mode}` : ''}`;
      row.querySelector('.icon').textContent = i < s.index ? '✓' : cur ? { ready: '●', animating: '▶', waiting: '…', done: '✓', end: '■' }[s.mode] : '○';
      row.querySelectorAll('.dots i').forEach((d, k) => d.classList.toggle('fired', i < s.index || (cur && s.phase !== 'ready' && info[i].anims[k].t0 <= s.elapsed)));
      const bar = row.querySelector('.bar');
      bar.style.display = cur && (s.mode === 'animating' || s.mode === 'waiting') ? '' : 'none';
      bar.firstChild.style.width = `${(s.elapsed / info[i].length) * 100}%`;
      const foot = row.querySelector('.foot');
      if (!cur) foot.className = 'foot', (foot.innerHTML = '');
      else if (s.mode === 'done') (foot.className = 'foot next'), (foot.innerHTML = 'Done · press <kbd class="proto">→</kbd>');
      else if (s.mode === 'ready') (foot.className = 'foot wait'), (foot.innerHTML = 'Press <kbd class="proto">→</kbd> to play');
      else if (s.mode === 'animating') (foot.className = 'foot wait'), (foot.textContent = remaining(s) > 0 ? `${remaining(s)} more coming…` : 'finishing…');
      else if (s.mode === 'waiting') (foot.className = 'foot wait'), (foot.textContent = 'no more animation');
      else (foot.className = 'foot wait'), (foot.textContent = 'End of the Script');
    });
    const cur = outline.querySelector('.row.current');
    if (cur && cur.dataset.beat !== outline.dataset.scrolled) {
      cur.scrollIntoView({ block: 'nearest' });
      outline.dataset.scrolled = cur.dataset.beat;
    }
  }

  // ---- C: stage signal ------------------------------------------------------------------
  const signal = document.createElement('div');
  signal.id = 'proto-signal';
  signal.innerHTML = `<div class="edge"></div><div class="hint"></div><div class="badge"><svg viewBox="0 0 64 64"><circle cx="32" cy="32" r="28" fill="#fffe" stroke="#ddd" stroke-width="5"/><circle class="arc" cx="32" cy="32" r="28" fill="none" stroke="#5b8cff" stroke-width="5" stroke-linecap="round" transform="rotate(-90 32 32)" stroke-dasharray="176" stroke-dashoffset="176"/><path class="arrow" d="M22 32h18M33 24l8 8-8 8" fill="none" stroke="#fff" stroke-width="5" stroke-linecap="round" stroke-linejoin="round"/></svg><div class="n"></div></div>`;

  function drawC(s) {
    const r = document.getElementById('stage').getBoundingClientRect();
    Object.assign(signal.style, { left: `${r.left}px`, top: `${r.top}px`, width: `${r.width}px`, height: `${r.height}px` });
    signal.className = `m-${s.mode}`;
    const animEnd = Math.max(s.info.animEnd, 0.001);
    const progress = s.mode === 'ready' ? 0 : Math.min(s.elapsed / animEnd, 1);
    signal.querySelector('.edge').style.width = `${(s.mode === 'ready' ? 0 : s.elapsed / s.info.length) * 100}%`;
    const arc = signal.querySelector('.arc');
    const bg = signal.querySelector('circle');
    const arrow = signal.querySelector('.arrow');
    const n = signal.querySelector('.n');
    const go = s.mode === 'done' || s.mode === 'ready';
    bg.setAttribute('fill', s.mode === 'done' ? '#3ecf8e' : s.mode === 'ready' ? '#5b8cff' : s.mode === 'end' ? '#999' : '#fffe');
    arc.style.display = go || s.mode === 'end' ? 'none' : '';
    arc.setAttribute('stroke', s.mode === 'waiting' ? '#f0b429' : '#5b8cff');
    arc.setAttribute('stroke-dashoffset', String(176 * (1 - progress)));
    arrow.style.display = go ? '' : 'none';
    n.style.color = s.mode === 'waiting' ? '#f0b429' : '#5b8cff';
    n.textContent = s.mode === 'animating' ? String(remaining(s) || '') : s.mode === 'waiting' ? '…' : '';
    const hint = signal.querySelector('.hint');
    hint.textContent = s.mode === 'done' ? 'Next' : s.mode === 'ready' ? 'Play' : s.mode === 'end' ? 'End' : '';
    hint.style.display = hint.textContent === '' ? 'none' : '';
  }

  // ---- D: script line -------------------------------------------------------------------
  const script = document.createElement('div');
  script.id = 'proto-script';
  script.innerHTML = `<div class="words"></div><div class="next pill"></div>`;
  let scriptBeat;
  function drawD(s) {
    const words = script.querySelector('.words');
    const b = s.info.beat;
    if (scriptBeat !== b.id) {
      scriptBeat = b.id;
      // Word by word, with a diamond where each Cue fires.
      const cues = [...b.cues].sort((x, y) => x.time - y.time);
      let html = '';
      let k = 0;
      for (const w of b.words) {
        while (k < cues.length && cues[k].time <= w.start + 1e-6) html += `<i class="cue" data-t="${cues[k++].time - b.start}" title="${cues[k - 1].target} ${cues[k - 1].action}"></i>`;
        html += `<span class="w" data-t="${w.start - b.start}">${w.text}</span> `;
      }
      while (k < cues.length) html += `<i class="cue" data-t="${cues[k++].time - b.start}"></i>`;
      words.innerHTML = html;
    }
    const t = s.phase === 'ready' ? -1 : s.elapsed;
    words.querySelectorAll('.w').forEach((w) => w.classList.toggle('said', Number(w.dataset.t) <= t));
    words.querySelectorAll('.cue').forEach((c) => c.classList.toggle('fired', Number(c.dataset.t) <= t));
    const next = script.querySelector('.next');
    next.className = `next pill m-${s.mode}`;
    next.textContent = s.mode === 'done' ? 'Done · →' : s.mode === 'ready' ? '→ to play' : s.mode === 'animating' ? (remaining(s) > 0 ? `${remaining(s)} more ◆` : 'finishing') : s.mode === 'waiting' ? 'no more ◆' : 'End';
  }

  // ---- mounting -------------------------------------------------------------------------
  const notes = document.getElementById('notes');
  function mount() {
    document.body.classList.remove('proto-A', 'proto-B', 'proto-C', 'proto-D');
    document.body.classList.add(`proto-${variant}`);
    for (const el of [strip, outline, signal, script]) el.remove();
    if (variant === 'A') notes.before(strip);
    if (variant === 'B') document.body.prepend(outline);
    if (variant === 'C') document.body.append(signal);
    if (variant === 'D') notes.before(script);
    scriptBeat = undefined;
    outline.dataset.scrolled = '';
    const p = new URLSearchParams(location.search);
    p.set('variant', variant);
    p.set('tight', tight ? '1' : '0');
    try { history.replaceState(null, '', `?${p}`); } catch {}
    bar.querySelector('b').textContent = `${variant} · ${VARIANTS.find(([k]) => k === variant)[1]}`;
    bar.querySelector('input').checked = tight;
  }

  const bar = document.createElement('div');
  bar.id = 'proto-bar';
  bar.innerHTML = `<button data-d="-1" title="Previous variant ([)">‹</button><b></b><button data-d="1" title="Next variant (])">›</button><label title="T"><input type="checkbox"> Settle when animation ends</label>`;
  document.body.append(bar);
  const cycle = (d) => {
    const i = VARIANTS.findIndex(([k]) => k === variant);
    variant = VARIANTS[(i + d + VARIANTS.length) % VARIANTS.length][0];
    mount();
  };
  bar.addEventListener('click', (e) => {
    const b = e.target.closest('button');
    if (b) (cycle(Number(b.dataset.d)), b.blur());
  });
  bar.querySelector('input').addEventListener('change', (e) => ((tight = e.target.checked), e.target.blur(), mount()));
  document.addEventListener('keydown', (e) => {
    if (e.key === '[') cycle(-1);
    else if (e.key === ']') cycle(1);
    else if (e.key === 't' || e.key === 'T') ((tight = !tight), mount());
  });

  mount();
  function loop(now) {
    const s = state(now);
    enforceTight(s);
    if (variant === 'A') drawA(s);
    if (variant === 'B') drawB(s);
    if (variant === 'C') drawC(s);
    if (variant === 'D') drawD(s);
    requestAnimationFrame(loop);
  }
  requestAnimationFrame(loop);
})();
