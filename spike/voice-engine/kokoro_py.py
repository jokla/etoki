"""Python `kokoro`: speak each corpus line, write a WAV and the engine's own word timings.

Usage: python kokoro_py.py corpus.json out_dir [voice]
Writes out_dir/<id>.wav (24 kHz mono) and out_dir/<id>.json:
  {"tokens": [{"text", "start", "end", "whitespace"}...], "seconds", "synthesis_seconds"}
Token times come from Kokoro's predicted durations (misaki tokens; punctuation separate).
"""
import json
import sys
import time
from pathlib import Path

import numpy as np
import soundfile as sf
import torch
from kokoro import KPipeline

corpus = json.loads(Path(sys.argv[1]).read_text())
out = Path(sys.argv[2])
voice = sys.argv[3] if len(sys.argv) > 3 else "af_heart"
out.mkdir(parents=True, exist_ok=True)

pipeline = KPipeline(lang_code="a", repo_id="hexgrad/Kokoro-82M", device="cpu")
RATE = 24000

for line in corpus:
    text = " ".join(line["words"])
    torch.manual_seed(0)  # the vocoder adds random noise; seed it per line for repeatable audio
    started = time.perf_counter()
    audio, tokens, offset = [], [], 0.0
    for result in pipeline(text, voice=voice, speed=1):
        for t in result.tokens:
            tokens.append({
                "text": t.text,
                "phonemes": t.phonemes,
                "start": None if t.start_ts is None else offset + t.start_ts,
                "end": None if t.end_ts is None else offset + t.end_ts,
                "whitespace": t.whitespace,
            })
        chunk = result.audio.numpy()
        audio.append(chunk)
        offset += len(chunk) / RATE
    elapsed = time.perf_counter() - started
    samples = np.concatenate(audio)
    sf.write(out / f"{line['id']}.wav", samples, RATE)
    (out / f"{line['id']}.json").write_text(json.dumps({
        "tokens": tokens, "seconds": len(samples) / RATE, "synthesis_seconds": elapsed,
    }, indent=1))
    print(f"kokoro-py {line['id']}: {len(samples) / RATE:.2f} s audio in {elapsed:.2f} s")
