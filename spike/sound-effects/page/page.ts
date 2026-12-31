/** The blind test. Etoki's sounds are made here, by the engine itself, while the page opens; the recordings came with the page. */
import { SOUND_EFFECTS, soundEffect, type SoundEffectName } from '../../../src/sound/effects.ts';
import { gainTo, weighted } from '../../../src/sound/loudness.ts';
import { SOLO, type Data } from './data.ts';
import { plain } from './plain.ts';
import { sha256 } from './sha256.ts';

type Stereo = [Float32Array, Float32Array];
type Kind = 'etoki' | 'recording' | 'plain' | 'yours';
interface Clip { kind: Kind; name: string; from: string; sound: Stereo; hit: number }
interface Pair { effect: SoundEffectName; narrated: boolean; clips: [Clip, Clip]; rather?: 0 | 1 | 2; recording?: 0 | 1 | 2 }

const RATE = 48000, TAKES = [0, 1, 2], TITLES: Record<SoundEffectName, string> = { pop: 'Pop', switch: 'Switch', success: 'Success', error: 'Error', tick: 'Tick', transition: 'Transition' };
const data = JSON.parse(document.getElementById('data')!.textContent!) as Data, main = document.getElementById('main')!;
const scene = (effect: SoundEffectName) => data.scenes.find((s) => s.effect === effect)!;

// ---- Sounds

const samples = (base64: string) => { const text = atob(base64), bytes = new Uint8Array(text.length); for (let i = 0; i < text.length; i++) bytes[i] = text.charCodeAt(i); return Float32Array.from(new Int16Array(bytes.buffer), (v) => v / 32767); };
const sides = (x: Float32Array): Stereo => [0, 1].map((s) => Float32Array.from({ length: x.length >> 1 }, (_, i) => x[i * 2 + s]!)) as Stereo;
/** At the same loudness and in the same 16 bits as the recordings are kept. */
const even = (sound: readonly [ArrayLike<number>, ArrayLike<number>]): Stereo => { const g = gainTo(sound, SOLO); return [0, 1].map((s) => Float32Array.from(sound[s]!, (v) => Math.max(-32768, Math.min(32767, Math.round(v * g * 32767))) / 32767)) as Stereo; };

const speech = Object.fromEntries(data.scenes.map((s) => [s.effect, samples(s.speech)])) as Record<SoundEffectName, Float32Array>;
const recordings = Object.fromEntries(data.scenes.map((s) => [s.effect, s.recordings.map((r): Clip => ({ kind: 'recording', name: r.name, from: r.from, hit: r.hit, sound: sides(samples(r.sound)) }))])) as Record<SoundEffectName, Clip[]>;
const plains = Object.fromEntries(SOUND_EFFECTS.map((name) => { const { sound, hit } = plain(name); return [name, { kind: 'plain', name: 'Plain synthesis', from: 'a few lines of code, for comparison', hit, sound: even(sound) }]; })) as Record<SoundEffectName, Clip>;
const etoki = Object.fromEntries(SOUND_EFFECTS.map((name) => [name, [] as Clip[]])) as Record<SoundEffectName, Clip[]>;
const yours = Object.fromEntries(SOUND_EFFECTS.map((name) => [name, [] as Clip[]])) as Record<SoundEffectName, Clip[]>;
const made = { ms: 0, same: 0, other: [] as string[] };
for (const name of SOUND_EFFECTS) for (const take of TAKES) {
  const from = performance.now(), { sides: both, lands } = soundEffect(name, take);
  made.ms += performance.now() - from;
  const bytes = new Uint8Array(both[0].byteLength * 2);
  both.forEach((x, s) => bytes.set(new Uint8Array(x.buffer), s * x.byteLength));
  if (sha256(bytes) === data.node[name][take]) made.same++; else made.other.push(`${name} ${take + 1}`);
  etoki[name].push({ kind: 'etoki', name: `Etoki, take ${take + 1}`, from: `src/sound/${name}.ts`, hit: lands, sound: even(both) });
}
const proof = made.other.length === 0 ? `This browser has just made Etoki’s ${made.same} sounds in ${Math.round(made.ms)} ms. They are byte for byte those that Node makes.` : `This browser made other bytes than Node for: ${made.other.join(', ')}.`;

/** Room left for the narration's peaks and the sound effect together. */
const MASTER = 0.7, SOLO_AT = 0.35, SOLO_SECONDS: Record<SoundEffectName, number> = { pop: 0.85, switch: 0.95, success: 2.2, error: 1.45, tick: 0.85, transition: 1.15 };
/** What is played: the sound alone, or on its word under the narration. `more`: dB on top of its usual level there. */
function mix(effect: SoundEffectName, narrated: boolean, clip: Clip | null, more = 0): Stereo {
  const s = scene(effect), n = narrated ? speech[effect].length : Math.round(SOLO_SECONDS[effect] * RATE), at = Math.round(((narrated ? s.at : SOLO_AT) - (clip?.hit ?? 0)) * RATE), g = narrated ? 10 ** ((s.level + more - SOLO) / 20) : 1;
  return [0, 1].map((side) => {
    const out = narrated ? speech[effect].slice() : new Float32Array(n);
    if (clip) for (let i = Math.max(0, -at); i < clip.sound[side]!.length && at + i < n; i++) out[at + i]! += clip.sound[side]![i]! * g;
    for (let i = 0; i < n; i++) out[i]! *= MASTER;
    return out;
  }) as Stereo;
}

let ctx: AudioContext | undefined, playing: { source: AudioBufferSourceNode; end: () => void } | undefined;
function stop() { const p = playing; playing = undefined; if (p) { p.source.onended = null; try { p.source.stop(); } catch { /* it had ended */ } p.end(); } }
async function play(sound: Stereo, end: () => void = () => {}): Promise<() => number> {
  stop();
  if (!ctx) {
    // An iPad that is set to silent plays a page's sounds only if the page says that they are what it is for.
    const { audioSession } = navigator as { audioSession?: { type: string } };
    if (audioSession) audioSession.type = 'playback';
    ctx = new AudioContext({ sampleRate: RATE });
  }
  const buffer = ctx.createBuffer(2, sound[0].length, RATE), source = ctx.createBufferSource(), now = { source, end };
  sound.forEach((x, s) => buffer.copyToChannel(x as Float32Array<ArrayBuffer>, s));
  source.buffer = buffer;
  source.connect(ctx.destination);
  source.onended = () => { if (playing === now) { playing = undefined; end(); } };
  playing = now;
  await ctx.resume();
  const start = ctx.currentTime + 0.03;
  if (playing === now) source.start(start);
  return () => Math.max(0, Math.min(1, (ctx!.currentTime - start) / buffer.duration));
}

/** A sound of the listener's own: cut to where it begins, then treated as the others are. */
async function read(effect: SoundEffectName, file: File): Promise<Clip> {
  const b = await new OfflineAudioContext(2, 1, RATE).decodeAudioData(await file.arrayBuffer());
  const both = [b.getChannelData(0), b.getChannelData(Math.min(1, b.numberOfChannels - 1))] as Stereo, top = Math.max(...both.map((x) => x.reduce((m, v) => Math.max(m, Math.abs(v)), 0)));
  if (!(top > 0)) throw new Error('there is no sound in it');
  const first = (part: number) => both[0].findIndex((v, i) => Math.abs(v) >= top * part || Math.abs(both[1][i]!) >= top * part);
  let hit = first(0.1);
  if (effect === 'transition') {
    // A sweep belongs on the word where it is loudest, over 20 ms.
    const [l, r] = both.map(weighted) as [Float64Array, Float64Array], w = 960;
    let sum = 0, best = 0;
    for (let i = 0; i < l.length; i++) { sum += l[i]! ** 2 + r[i]! ** 2; if (i >= w) sum -= l[i - w]! ** 2 + r[i - w]! ** 2; if (sum > best) { best = sum; hit = i - w / 2; } }
  }
  const from = Math.max(0, Math.min(first(0.003), hit) - 240, hit - 1.5 * RATE), to = Math.min(both[0].length, hit + 2 * RATE);
  return { kind: 'yours', name: file.name, from: 'your file', hit: (hit - from) / RATE, sound: even(both.map((x) => x.slice(from, to)) as Stereo) };
}

// ---- The pairs

const shuffled = <T>(x: readonly T[]): T[] => { const y = [...x]; for (let i = y.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [y[i], y[j]] = [y[j]!, y[i]!]; } return y; };
const pair = (effect: SoundEffectName, narrated: boolean, a: Clip, b: Clip, turned = Math.random() < 0.5): Pair => ({ effect, narrated, clips: turned ? [b, a] : [a, b] });
/** The sound effects that the listener wants to judge. */
let wanted: readonly SoundEffectName[] = SOUND_EFFECTS;
/** One round: per sound effect three pairs alone and three under narration, every take once each, and three pairs to check the listener.
 * Etoki's is A as often as B, for many listeners lean to one side. */
function round(): Pair[] {
  const checks = shuffled(wanted).slice(0, 3);
  return shuffled(wanted.flatMap((effect) => {
    const real = recordings[effect], sides = Math.random() < 0.5 ? [true, false, true, false, true, false] : [false, true, false, true, false, true];
    return [
      ...[false, true].flatMap((narrated) => { const order = shuffled(real); return shuffled(etoki[effect]).map((clip, i) => pair(effect, narrated, clip, order[i % order.length]!, sides[i + (narrated ? 3 : 0)])); }),
      ...(checks.includes(effect) ? [pair(effect, false, plains[effect], shuffled(real)[0]!)] : []),
      ...yours[effect].flatMap((clip) => [false, true].map((narrated, i) => pair(effect, narrated, shuffled(etoki[effect])[0]!, clip, sides[i]))),
    ];
  }));
}
let pairs: Pair[] = [], at = 0;
const has = (p: Pair, kind: Kind) => p.clips.some((c) => c.kind === kind);
const done = () => pairs.filter((p) => p.rather !== undefined);

// ---- The page

const escape = (text: string) => text.replace(/[&<>"]/g, (c) => `&#${c.charCodeAt(0)};`);
const $ = <T extends HTMLElement = HTMLElement>(selector: string) => main.querySelector<T>(selector)!;
const say = (effect: SoundEffectName) => { const s = scene(effect); return `<blockquote>${s.words.map((w, i) => (i === s.nth ? `<mark>${escape(w)}</mark>` : escape(w))).join(' ')}</blockquote>`; };

function start() {
  stop();
  main.innerHTML = `<h1>Etoki sound effects: blind test</h1>
<p>Etoki’s sound effects are calculated, not recorded. Here each one meets a real recording, without saying which is which. You decide.</p>
<ul><li><span id="n"></span> pairs: some alone, some under narration at the level an explainer would use.</li><li>Both sounds of a pair are equally loud, in random order. Each is as often A as B.</li><li>Nothing is revealed until the end. You can stop at any time.</li></ul>
<fieldset id="wanted"><legend>Judge these</legend><div class="row">${SOUND_EFFECTS.map((e) => `<label class="pick"><input type="checkbox" value="${e}"${wanted.includes(e) ? ' checked' : ''}> ${TITLES[e]}</label>`).join('')}</div></fieldset>
<p><b>Use headphones.</b> Play the narration and set a comfortable volume, then leave it there.</p>
<div class="row"><button id="voice">▶ Narration</button><button id="go" class="main">Start</button></div>
<details><summary>Add sounds of your own, for instance from Nemisindo</summary><p class="soft">They join the test unnamed, against Etoki’s. They stay on this device.</p>${SOUND_EFFECTS.map((e) => `<label class="file">${TITLES[e]} <input type="file" accept="audio/*,.wav,.mp3,.m4a,.flac,.ogg" multiple data-effect="${e}"></label>`).join('')}<p id="added" role="status"></p></details>
<details><summary>How the test is made</summary><ul>
<li>The recordings are CC0: switches and swishes by Ben Burnes, pops from SoundKit, and a marimba, woodblocks, claves and a log drum by Versilian Studios. They are cut to the sound, faded out, freed of rumble below 60 Hz and set equally loud on both sides. Phrases of two strokes are put together from single ones.</li>
<li>They keep their own faint background noise, which can give them away. That counts against Etoki.</li>
<li>Etoki’s sounds were tuned on other recordings by the same people. For pop, tick and error, the recordings here were set aside before anything was measured. For the other three they were measured while the engine was designed, so those are not entirely unseen.</li>
<li>Three pairs set a recording against plain synthesis. They check that your ears and speakers can tell a difference at all.</li></ul></details>
<p><small id="proof">${proof}</small></p>`;
  $('#voice').onclick = () => { if (playing) { stop(); return; } $('#voice').textContent = '■ Stop'; void play(mix('transition', true, null), () => { const b = main.querySelector('#voice'); if (b) b.textContent = '▶ Narration'; }); };
  const picks = [...main.querySelectorAll<HTMLInputElement>('#wanted input')], tally = () => { wanted = SOUND_EFFECTS.filter((e) => picks.some((p) => p.value === e && p.checked)); $('#n').textContent = String(round().length); $<HTMLButtonElement>('#go').disabled = wanted.length === 0; };
  picks.forEach((p) => { p.onchange = tally; });
  tally();
  $('#go').onclick = () => { stop(); pairs = round(); at = 0; ask(); };
  const added = () => { tally(); $('#added').textContent = SOUND_EFFECTS.flatMap((e) => yours[e].map((c) => `${TITLES[e]}: ${c.name}`)).join(', '); };
  added();
  main.querySelectorAll<HTMLInputElement>('input[type=file]').forEach((input) => {
    input.onchange = async () => {
      const effect = input.dataset.effect as SoundEffectName, wrong: string[] = [];
      yours[effect] = [];
      for (const file of input.files!) try { yours[effect].push(await read(effect, file)); } catch (e) { wrong.push(`${file.name} cannot be read (${(e as Error).message})`); }
      added();
      if (wrong.length > 0) $('#added').textContent += ` ${wrong.join('. ')}`;
    };
  });
}

function ask() {
  const p = pairs[at]!, mixes = p.clips.map((c) => mix(p.effect, p.narrated, c)), heard = [false, false], both = !has(p, 'yours');
  main.innerHTML = `<progress max="${pairs.length}" value="${at}" aria-label="Pairs done"></progress><p class="soft">Pair ${at + 1} of ${pairs.length}</p>
<h1>${TITLES[p.effect]}, ${p.narrated ? 'under narration' : 'on its own'}</h1>${p.narrated ? `${say(p.effect)}<p class="soft">The sound effect falls on the marked word. The narration is the same in both.</p>` : ''}
<div class="ab">${['A', 'B'].map((x, i) => `<button data-play="${i}">${x}<small>play</small><i></i></button>`).join('')}</div>
<fieldset id="rather"><legend>Which would you rather hear in an explainer?</legend><div class="three">${['A', 'B', 'No difference'].map((x, i) => `<button data-v="${i}" aria-pressed="false" disabled>${x}</button>`).join('')}</div></fieldset>
<fieldset id="recording"><legend>${both ? 'Which one is a real recording?' : 'Which one sounds more like a real recording?'}</legend><div class="three">${['A', 'B', 'Can’t tell'].map((x, i) => `<button data-v="${i}" aria-pressed="false" disabled>${x}</button>`).join('')}</div></fieldset>
<p class="row" style="margin-top:26px"><button id="next" class="main" disabled>${at + 1 < pairs.length ? 'Next pair' : 'Show the results'}</button><button id="enough">Stop here and show results</button></p><p><small id="hint">Play both first. Keys: A and B.</small></p>`;
  const plays = [...main.querySelectorAll<HTMLButtonElement>('[data-play]')], answer: { rather?: 0 | 1 | 2; recording?: 0 | 1 | 2 } = {};
  plays.forEach((b, i) => {
    b.onclick = async () => {
      if (b.classList.contains('on')) { stop(); return; }
      const line = b.querySelector('i')!, label = b.querySelector('small')!, reached = play(mixes[i]!, () => { b.classList.remove('on'); line.style.transform = ''; label.textContent = 'play again'; });
      b.classList.add('on'); label.textContent = 'stop';
      heard[i] = true;
      if (heard[0] && heard[1]) { main.querySelectorAll<HTMLButtonElement>('.three button').forEach((x) => { x.disabled = false; }); $('#hint').textContent = 'Play them as often as you like. Keys: A and B.'; }
      const how = await reached, draw = () => { if (b.classList.contains('on') && b.isConnected) { line.style.transform = `scaleX(${how()})`; requestAnimationFrame(draw); } };
      draw();
    };
  });
  for (const question of ['rather', 'recording'] as const) {
    const all = [...main.querySelectorAll<HTMLButtonElement>(`#${question} button`)];
    all.forEach((b, i) => { b.onclick = () => { answer[question] = i as 0 | 1 | 2; all.forEach((x) => x.setAttribute('aria-pressed', String(x === b))); $<HTMLButtonElement>('#next').disabled = answer.rather === undefined || answer.recording === undefined; }; });
  }
  $('#next').onclick = () => { stop(); Object.assign(p, answer); at++; if (at < pairs.length) ask(); else results(); window.scrollTo(0, 0); };
  $('#enough').onclick = () => { stop(); if (done().length === 0) start(); else results(); window.scrollTo(0, 0); };
}
addEventListener('keydown', (e) => { const i = ['a', 'b'].indexOf(e.key.toLowerCase()); if (i >= 0 && !e.metaKey && !e.ctrlKey && !e.altKey) main.querySelectorAll<HTMLButtonElement>('[data-play]')[i]?.click(); });

/** How often tossed coins split `a` to `b` at least this unevenly, either way round. */
function luck(a: number, b: number): number {
  const n = a + b, most = Math.max(a, b);
  let ways = 1, sum = 0;
  for (let k = 0; k <= n; k++) { if (k >= most || k <= n - most) sum += ways; ways = (ways * (n - k)) / (k + 1); }
  return Math.min(1, sum / 2 ** n);
}
const percent = (x: number) => (x < 0.01 ? 'under 1%' : `${Math.round(x * 100)}%`);
/** Of these pairs: how many went to Etoki, to the other sound and to neither; and in how many the recording was found. */
function count(these: Pair[]) {
  const to = (p: Pair, v: 0 | 1 | 2) => (v === 2 ? 'neither' : p.clips[v]!.kind === 'etoki' ? 'etoki' : 'other'), c = { etoki: 0, other: 0, neither: 0, found: 0, fooled: 0, unsure: 0 };
  for (const p of these) { c[to(p, p.rather!)]++; const r = to(p, p.recording!); c[r === 'neither' ? 'unsure' : r === 'etoki' ? 'fooled' : 'found']++; }
  return c;
}
function lines(effect: SoundEffectName | null, narrated?: boolean) {
  return count(done().filter((p) => (effect === null || p.effect === effect) && (narrated === undefined || p.narrated === narrated) && has(p, 'etoki') && has(p, 'recording')));
}
function verdict(effect: SoundEffectName): string {
  const c = lines(effect), n = c.etoki + c.other + c.neither;
  if (n === 0) return 'Not heard.';
  const chanceOf = (a: number, b: number) => (a === b ? '' : ` Chance alone gives a split this uneven ${percent(luck(a, b))} of the time.`);
  const rather = c.etoki > c.other ? `You preferred Etoki’s ${c.etoki} to ${c.other}.` : c.other > c.etoki ? `You preferred the recording ${c.other} to ${c.etoki}.` : c.etoki > 0 ? `You preferred each ${c.etoki} times.` : 'You preferred neither.';
  const told = c.found > c.fooled ? `You found the recording in ${c.found} of ${n} pairs.` : c.fooled > c.found ? `You took Etoki’s for the recording in ${c.fooled} of ${n} pairs.` : c.found > 0 ? `You found the recording ${c.found} times and took Etoki’s for it as often.` : 'You could not tell which was the recording.';
  return `${rather}${chanceOf(c.etoki, c.other)}<br>${told}${chanceOf(c.found, c.fooled)}`;
}
function bar(a: number, b: number, none: number) {
  return `<div class="bar">${([['e', a], ['n', none], ['r', b]] as const).filter(([, v]) => v > 0).map(([k, v]) => `<span class="${k}" style="flex:${v}">${v}</span>`).join('')}</div>`;
}
/** The results as text, to paste elsewhere. */
function report(): string {
  const row = (name: string, c: ReturnType<typeof count>) => `${name}: preferred Etoki ${c.etoki}, recording ${c.other}, no difference ${c.neither}; recording found ${c.found}, mistaken ${c.fooled}, can't tell ${c.unsure}`;
  const added = done().filter((p) => has(p, 'yours'));
  return ['Etoki sound effects, blind test', ...SOUND_EFFECTS.flatMap((e) => [row(`${e}, alone`, lines(e, false)), row(`${e}, under narration`, lines(e, true))]), `check: ${checked()}`, `sides: ${leaning()}`,
    ...[...new Set(added.flatMap((p) => p.clips.filter((c) => c.kind === 'yours').map((c) => `${p.effect} ${c.name}`)))].map((name) => { const c = count(added.filter((p) => p.clips.some((x) => `${p.effect} ${x.name}` === name))); return `against ${name}: preferred Etoki ${c.etoki}, yours ${c.other}, no difference ${c.neither}`; }),
    '', ...done().map((p) => `${p.effect}${p.narrated ? ' narrated' : ''}: A ${p.clips[0].name} | B ${p.clips[1].name} | rather ${'AB-'[p.rather!]} | recording ${'AB-'[p.recording!]}`),
    '', proof, navigator.userAgent].join('\n');
}
function checked(): string {
  const these = done().filter((p) => has(p, 'plain')), right = these.filter((p) => p.recording !== 2 && p.clips[p.recording!]!.kind === 'recording').length;
  return `recording told from plain synthesis in ${right} of ${these.length} pairs`;
}

/** Whether the listener leans to one side, whatever is on it. */
function leaning(): string {
  const [a, b] = ([0, 1] as const).map((v) => done().filter((p) => p.rather === v).length) as [number, number];
  return `A chosen ${a} times, B ${b}${a === b ? '' : `; chance alone gives a split this uneven ${percent(luck(a, b))} of the time`}`;
}

function results() {
  const added = done().filter((p) => has(p, 'yours'));
  main.innerHTML = `<h1>What you heard</h1><p class="key"><span><b class="e"></b>Etoki’s</span><span><b class="n"></b>neither</span><span><b class="r"></b>the recording</span></p>
${SOUND_EFFECTS.filter((e) => done().some((p) => p.effect === e)).map((e) => `<section class="cue"><h2>${TITLES[e]}</h2><p>${verdict(e)}</p>${[false, true].map((narrated) => { const c = lines(e, narrated), where = narrated ? 'under narration' : 'on its own'; return c.etoki + c.other + c.neither === 0 ? '' : `<small>Preferred, ${where}</small>${bar(c.etoki, c.other, c.neither)}<small>Taken for the recording, ${where}</small>${bar(c.fooled, c.found, c.unsure)}`; }).join('')}</section>`).join('')}
<section class="cue"><h2>How much this says</h2><p>Check: ${checked()}. If you missed those, headphones or a quieter room would help.</p><p>Sides: ${leaning()}. Etoki’s is on each side equally often in a full round, so leaning to one favours neither.</p><p>One round is only six pairs for each sound effect. A split below about 5% is unlikely to be luck. Another round adds to these results.</p>
${added.length > 0 ? `<p>Against your own sounds: Etoki’s preferred ${count(added).etoki} times, yours ${count(added).other}, no difference ${count(added).neither}.</p>` : ''}
<div class="row"><button id="more" class="main">Another round</button><button id="again">Start over</button></div></section>
<section class="cue"><h2>Every pair, unmasked</h2><div class="scroll"><table><tr><th>Pair</th><th>A</th><th>B</th><th>You</th></tr>${done().map((p, i) => `<tr><td>${TITLES[p.effect]}${p.narrated ? ', narrated' : ''}</td>${p.clips.map((c, k) => `<td><button data-pair="${i}" data-side="${k}" aria-label="Play ${k ? 'B' : 'A'}">▶</button> ${escape(c.name)}<br><small>${escape(c.from)}</small></td>`).join('')}<td><small>rather ${['A', 'B', 'either'][p.rather!]}<br>recording: ${['A', 'B', 'can’t tell'][p.recording!]}</small></td></tr>`).join('')}</table></div></section>
<section class="cue"><h2>How loud under narration?</h2><p class="soft">Move the level until it feels right. The number is what Etoki would use.</p><div class="row"><input type="range" id="level" min="-9" max="12" step="1" value="0" aria-label="Level"><output id="out"></output></div><div class="row" id="levels" style="margin-top:10px">${SOUND_EFFECTS.map((e) => `<button data-level="${e}">▶ ${TITLES[e]}</button>`).join('')}</div></section>
<section class="cue"><h2>Results as text</h2><textarea readonly id="text" aria-label="Results as text">${escape(report())}</textarea><button id="copy">Copy</button></section>`;
  const level = $<HTMLInputElement>('#level'), show = () => { const v = Number(level.value); $('#out').textContent = `${v > 0 ? '+' : v < 0 ? '−' : ''}${Math.abs(v)} dB: ${SOUND_EFFECTS.map((e) => `${e} −${Math.abs(scene(e).level + v)} LUFS`).join(', ')}`; };
  level.oninput = show; show();
  main.querySelectorAll<HTMLButtonElement>('[data-level]').forEach((b) => { b.onclick = () => { const e = b.dataset.level as SoundEffectName; void play(mix(e, true, etoki[e][0]!, Number(level.value))); }; });
  main.querySelectorAll<HTMLButtonElement>('[data-pair]').forEach((b) => { const p = done()[Number(b.dataset.pair)]!; b.onclick = () => { void play(mix(p.effect, p.narrated, p.clips[Number(b.dataset.side)]!)); }; });
  $('#more').onclick = () => { stop(); pairs = done(); at = pairs.length; pairs.push(...round()); ask(); window.scrollTo(0, 0); };
  $('#again').onclick = () => { pairs = []; start(); window.scrollTo(0, 0); };
  $('#copy').onclick = async () => { const text = $<HTMLTextAreaElement>('#text'); text.select(); try { await navigator.clipboard.writeText(text.value); } catch { document.execCommand('copy'); } $('#copy').textContent = 'Copied'; };
}
start();
