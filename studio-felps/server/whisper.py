"""Transcreve PCM s16le estéreo 48 kHz com faster-whisper; emite uma linha JSON por segmento."""
import json, sys
import numpy as np
from faster_whisper import WhisperModel

path, model, lang = sys.argv[1:4]
x = np.fromfile(path, dtype=np.int16).astype(np.float32).reshape(-1, 2).mean(axis=1) / 32768
x = x[: len(x) // 3 * 3].reshape(-1, 3).mean(axis=1)  # 48k -> 16k
segs, _ = WhisperModel(model, device="auto", compute_type="auto").transcribe(x, language=lang, word_timestamps=True, vad_filter=True)
for s in segs:
    print(json.dumps({"s": s.start, "e": s.end, "text": s.text.strip(), "words": [{"t": w.word.strip(), "s": w.start, "e": w.end} for w in (s.words or [])]}, ensure_ascii=False), flush=True)
