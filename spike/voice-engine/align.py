"""Measure each engine's word timings against an independent forced aligner.

Usage: python align.py work_dir
Reads work_dir/corpus.json and each engine's <id>.wav/.json, aligns the WAV to the words
with torchaudio's MMS_FA (wav2vec2 CTC; measuring tool only, its weights are CC-BY-NC),
and prints the error of each engine's word starts and ends, per Etoki word.
"""
import json
import re
import sys
from pathlib import Path

import numpy as np
import soundfile as sf
import torch
import torchaudio
import torchaudio.functional as F
from num2words import num2words

work = Path(sys.argv[1])
corpus = json.loads((work / "corpus.json").read_text())
bundle = torchaudio.pipelines.MMS_FA
model = bundle.get_model(with_star=False).eval()
dictionary = bundle.get_dict(star=None)
FPS = 30


def spoken(word: str) -> list[str]:
    """An Etoki word as the aligner's lowercase a-z words; digits read out."""
    w = word.lower().replace("’", "'")
    w = re.sub(r"\d+(\.\d+)?", lambda m: " " + num2words(float(m.group()) if "." in m.group() else int(m.group())).replace("-", " ").replace(",", "") + " ", w)
    w = re.sub(r"[^a-z' ]", " ", w)
    return [p.strip("'") for p in w.split() if p.strip("'")]


def reference(wav: Path, words: list[str]) -> list[tuple[float, float] | None]:
    samples, rate = sf.read(str(wav), dtype="float32")
    waveform = torch.from_numpy(samples).unsqueeze(0)
    waveform = torchaudio.functional.resample(waveform, rate, bundle.sample_rate)
    parts = [spoken(w) for w in words]
    flat = [p for ps in parts for p in ps]
    tokens = [dictionary[c] for p in flat for c in p]
    with torch.inference_mode():
        emission, _ = model(waveform)
    aligned, scores = F.forced_align(emission, torch.tensor([tokens], dtype=torch.int32), blank=0)
    spans = F.merge_tokens(aligned[0], scores[0].exp())
    seconds = waveform.size(1) / emission.size(1) / bundle.sample_rate
    # Split character spans back into aligner words, then into Etoki words.
    per_word, i = [], 0
    for p in flat:
        per_word.append(spans[i:i + len(p)])
        i += len(p)
    out, k = [], 0
    for ps in parts:
        if not ps:
            out.append(None)
            continue
        chars = [s for sp in per_word[k:k + len(ps)] for s in sp]
        k += len(ps)
        out.append((chars[0].start * seconds, chars[-1].end * seconds))
    return out


def head_words(data, words):
    got = data["words"]
    if [w["text"] for w in got] != words:
        print(f"  headtts word mismatch: {[w['text'] for w in got]}")
    return [(w["start"], w["end"]) for w in got] if len(got) == len(words) else None


def py_words(data, words):
    """Map misaki tokens back to Etoki words by character position."""
    text = " ".join(words)
    bounds, pos = [], 0
    for w in words:
        bounds.append((pos, pos + len(w)))
        pos += len(w) + 1
    out = [[None, None] for _ in words]
    cursor = 0
    for t in data["tokens"]:
        at = text.find(t["text"], cursor)
        if at < 0:
            print(f"  kokoro-py token not found: {t['text']!r}")
            continue
        cursor = at + len(t["text"])
        if t["start"] is None:
            continue
        for i, (a, b) in enumerate(bounds):
            if at < b and cursor > a:
                out[i][0] = t["start"] if out[i][0] is None else min(out[i][0], t["start"])
                out[i][1] = t["end"] if out[i][1] is None else max(out[i][1], t["end"])
    return [tuple(o) if o[0] is not None else None for o in out]


def stats(errors: list[float]) -> str:
    e = np.array(errors) * 1000
    a = np.abs(e)
    c = np.abs(e - np.median(e))
    return (f"bias {e.mean():+5.0f} ms | spread (median |err - median err|) {np.median(c):3.0f} ms, p95 {np.percentile(c, 95):3.0f} ms | median |err| {np.median(a):4.0f} ms | p95 {np.percentile(a, 95):4.0f} ms | "
            f"max {a.max():4.0f} ms | within 1 frame {np.mean(a <= 1000 / FPS):4.0%} | within 2 {np.mean(a <= 2000 / FPS):4.0%} | "
            f"bias removed: within 1 frame {np.mean(c <= 1000 / FPS):4.0%}, within 2 {np.mean(c <= 2000 / FPS):4.0%}")


results = {}
for engine, read in (("kokoro-py", py_words), ("headtts", head_words)):
    starts, ends, worst, missing, total = [], [], [], 0, 0
    for line in corpus:
        wav = work / engine / f"{line['id']}.wav"
        if not wav.exists():
            continue
        words = line["words"]
        data = json.loads((work / engine / f"{line['id']}.json").read_text())
        mine = read(data, words)
        ref = reference(wav, words)
        if mine is None:
            missing += len(words)
            continue
        for w, m, r in zip(words, mine, ref):
            total += 1
            if m is None or r is None or None in m:
                missing += 1
                continue
            starts.append(m[0] - r[0])
            ends.append(m[1] - r[1])
            worst.append((abs(m[0] - r[0]), line["id"], w, m[0], r[0]))
    if not starts:
        continue
    worst.sort(reverse=True)
    results[engine] = {"starts": starts, "ends": ends}
    print(f"\n{engine}: {len(starts)} of {total} words timed ({missing} without a time)")
    print(f"  start: {stats(starts)}")
    print(f"  end:   {stats(ends)}")
    print("  worst starts: " + "; ".join(f"{l}/{w} {m:.2f} vs {r:.2f}" for _, l, w, m, r in worst[:6]))


def silence_onsets(wav: Path, after: float) -> float | None:
    """First time after `after` where the 10 ms RMS rises above -35 dBFS, i.e. speech resumes."""
    samples, rate = sf.read(str(wav), dtype="float32")
    hop = rate // 100
    rms = np.sqrt(np.convolve(samples ** 2, np.ones(hop) / hop, mode="same"))[::hop]
    loud = 20 * np.log10(rms + 1e-9) > -35
    i = int(after * 100)
    while i < len(loud) and not loud[i]:
        i += 1
    return i / 100 if i < len(loud) else None


print("\nWords after a pause, against the audio's own energy onset (no aligner):")
for engine, read in (("kokoro-py", py_words), ("headtts", head_words)):
    errors = []
    for line in corpus:
        wav = work / engine / f"{line['id']}.wav"
        if not wav.exists():
            continue
        words = line["words"]
        mine = read(json.loads((work / engine / f"{line['id']}.json").read_text()), words)
        if mine is None:
            continue
        for i, (w, m) in enumerate(zip(words, mine)):
            if m is None or None in m:
                continue
            first = i == 0
            after_stop = i > 0 and re.search(r"[.?!,:]$", words[i - 1]) is not None
            if not (first or after_stop):
                continue
            prev_end = 0.0 if first else max(0.0, m[0] - 0.4)
            onset = silence_onsets(wav, prev_end if first else m[0] - 0.15)
            if onset is not None:
                errors.append(m[0] - onset)
    if errors:
        print(f"  {engine}: {len(errors)} words | {stats(errors)}")
