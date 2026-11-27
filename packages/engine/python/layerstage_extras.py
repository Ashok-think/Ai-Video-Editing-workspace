"""LayerStage optional extras (Python). Run by packages/engine/src/python-extras.ts.

  probe                                  which extras are installed (JSON)
  transcribe AUDIO --out JSON [--model base.en] [--language en] [--initial-prompt TEXT]
                                         word timestamps measured from the audio (faster-whisper, MIT);
                                         an initial prompt with disfluencies ("Umm, uh, so...") helps keep um and uh in the text
  speak TEXTFILE --out WAV --words JSON [--voice af_heart] [--speed 1.0]
                                         local narration (Kokoro-82M, Apache-2.0) with the synthesizer's word times

Models download once into HF_HOME (LayerStage sets it to its extras folder) and are reused offline afterwards.
Prints one JSON line on success; errors go to stderr with a non-zero exit code.
"""
import argparse
import importlib.util
import json
import sys


REPO = "hexgrad/Kokoro-82M"


def _stub_spacy():
    """misaki imports spaCy at module level; when Windows blocks spaCy's DLLs, a stub lets Kokoro load (espeak G2P)."""
    import types

    class _Any:
        def __init__(self, *a, **k):
            pass

        def __call__(self, *a, **k):
            raise RuntimeError("spaCy is unavailable")

        def __getattr__(self, n):
            return _Any()

    for name in ("spacy", "spacy.tokens", "spacy.language", "spacy.util", "spacy.cli"):
        m = types.ModuleType(name)
        m.__getattr__ = lambda n: _Any
        m.__path__ = []
        sys.modules[name] = m


def _english_pipeline(voice):
    """(pipeline, word_times): misaki's English G2P when spaCy loads, else espeak-ng G2P (no synthesizer word times)."""
    try:
        import spacy  # noqa: F401
        from kokoro import KPipeline

        return KPipeline(lang_code=voice[0], repo_id=REPO), True
    except Exception:
        for k in [k for k in sys.modules if k.split(".")[0] in ("spacy", "misaki", "kokoro")]:
            del sys.modules[k]
        _stub_spacy()
        from kokoro import KPipeline
        from misaki import espeak

        p = KPipeline(lang_code="e", repo_id=REPO)
        p.g2p = espeak.EspeakG2P(language="en-gb" if voice[0] == "b" else "en-us")
        return p, False


def _try(stmt):
    try:
        exec(stmt, {})
        return True, None
    except Exception as e:
        return False, f"{type(e).__name__}: {str(e)[:160]}"


def probe():
    """Imports each extra for real: on Windows, Smart App Control can block a package's DLLs even when it is installed."""
    mods, notes = {}, {}
    for key, stmt in (("faster_whisper", "import faster_whisper"), ("transformers", "import transformers, torch"), ("kokoro_full", "import spacy, kokoro"), ("espeak", "import espeakng_loader, phonemizer"), ("earshot", "import earshot.make"), ("soundfile", "import soundfile, numpy, scipy.signal")):
        mods[key], err = _try(stmt)
        if err:
            notes[key] = err
    mods["kokoro"] = importlib.util.find_spec("kokoro") is not None and (mods["kokoro_full"] or mods["espeak"])
    print(json.dumps({"python": sys.version.split()[0], "modules": mods, "notes": notes}))


def transcribe_transformers(a):
    """Fallback when CTranslate2 cannot load: the same Whisper weights through transformers (word times by DTW)."""
    import numpy as np
    import soundfile as sf
    from scipy.signal import resample_poly
    from transformers import pipeline

    audio, sr = sf.read(a.audio, dtype="float32", always_2d=True)
    audio = audio.mean(axis=1)
    if sr != 16000:
        audio = resample_poly(audio, 16000, sr).astype(np.float32)
    asr = pipeline("automatic-speech-recognition", model=f"openai/whisper-{a.model}", device="cpu")
    r = asr({"raw": audio, "sampling_rate": 16000}, return_timestamps="word", chunk_length_s=30, generate_kwargs={} if a.model.endswith(".en") else {"language": a.language})
    words = [{"word": c["text"], "start": c["timestamp"][0], "end": c["timestamp"][1] if c["timestamp"][1] is not None else c["timestamp"][0] + 0.2} for c in r.get("chunks", [])]
    out = {"language": a.language or "en", "duration": len(audio) / 16000, "words": words, "engine": "transformers"}
    with open(a.out, "w", encoding="utf-8") as f:
        json.dump(out, f)
    print(json.dumps({"ok": True, "out": a.out, "model": a.model, "words": len(words), "engine": "transformers"}))


def transcribe(a):
    try:
        from faster_whisper import WhisperModel
    except Exception:
        return transcribe_transformers(a)

    import numpy as np
    import soundfile as sf
    from scipy.signal import resample_poly

    # Decode here: faster-whisper's own decoder breaks with newer PyAV releases.
    audio, sr = sf.read(a.audio, dtype="float32", always_2d=True)
    audio = audio.mean(axis=1)
    if sr != 16000:
        audio = resample_poly(audio, 16000, sr).astype(np.float32)
    model = WhisperModel(a.model, device="cpu", compute_type="int8")
    segments, info = model.transcribe(audio, language=a.language or None, word_timestamps=True, vad_filter=False, beam_size=5, initial_prompt=a.initial_prompt or None)
    out = {"language": info.language, "duration": info.duration, "segments": []}
    for s in segments:
        out["segments"].append({
            "start": s.start, "end": s.end, "text": s.text,
            "words": [{"word": w.word, "start": w.start, "end": w.end, "probability": w.probability} for w in (s.words or [])],
        })
    with open(a.out, "w", encoding="utf-8") as f:
        json.dump(out, f)
    print(json.dumps({"ok": True, "out": a.out, "model": a.model, "words": sum(len(s["words"]) for s in out["segments"])}))


def speak(a):
    import numpy as np
    import soundfile as sf

    if a.voice[0] not in "ab":
        from kokoro import KPipeline
    text = open(a.textfile, encoding="utf-8").read().strip()
    pipeline, word_times = _english_pipeline(a.voice) if a.voice[0] in "ab" else (KPipeline(lang_code=a.voice[0], repo_id=REPO), False)
    rate = 24000
    chunks, words, offset = [], [], 0.0
    for result in pipeline(text, voice=a.voice, speed=a.speed, split_pattern=r"\n+"):
        audio = result.audio
        if audio is None:
            continue
        audio = audio.detach().cpu().numpy() if hasattr(audio, "detach") else np.asarray(audio)
        for t in result.tokens or []:
            if t.start_ts is None or t.end_ts is None or not any(ch.isalnum() for ch in t.text):
                continue
            words.append({"text": t.text, "start": round(offset + t.start_ts, 4), "end": round(offset + t.end_ts, 4)})
        chunks.append(audio)
        offset += len(audio) / rate
    if not chunks:
        raise SystemExit("Kokoro produced no audio")
    sf.write(a.out, np.concatenate(chunks), rate, subtype="PCM_16")
    with open(a.words, "w", encoding="utf-8") as f:
        json.dump({"words": words, "voice": a.voice, "speed": a.speed, "sample_rate": rate, "g2p": "misaki" if word_times else "espeak-ng"}, f)
    print(json.dumps({"ok": True, "out": a.out, "words": len(words), "seconds": round(offset, 3), "g2p": "misaki" if word_times else "espeak-ng"}))


def music(a):
    import os
    import soundfile as sf

    sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
    from beatbed import SR, render

    audio, grid = render(seconds=a.seconds, bpm=a.bpm, stinger=a.stinger, seed=a.seed)
    sf.write(a.out, audio, SR, subtype="PCM_16")
    with open(a.grid, "w", encoding="utf-8") as f:
        json.dump(grid, f)
    print(json.dumps({"ok": True, "out": a.out, "beats": len(grid["beats"]), "bpm": grid["bpm"]}))


def main():
    p = argparse.ArgumentParser(prog="layerstage_extras")
    sub = p.add_subparsers(dest="cmd", required=True)
    sub.add_parser("probe")
    m = sub.add_parser("music")
    m.add_argument("--out", required=True)
    m.add_argument("--grid", required=True)
    m.add_argument("--seconds", type=float, default=26.0)
    m.add_argument("--bpm", type=float, default=120.0)
    m.add_argument("--stinger", type=float, default=24.5)
    m.add_argument("--seed", type=int, default=7)
    t = sub.add_parser("transcribe")
    t.add_argument("audio")
    t.add_argument("--out", required=True)
    t.add_argument("--model", default="base.en")
    t.add_argument("--language", default="en")
    t.add_argument("--initial-prompt", default=None, help="Text Whisper reads before the audio; disfluencies in it keep um and uh in the transcript")
    s = sub.add_parser("speak")
    s.add_argument("textfile")
    s.add_argument("--out", required=True)
    s.add_argument("--words", required=True)
    s.add_argument("--voice", default="af_heart")
    s.add_argument("--speed", type=float, default=1.0)
    a = p.parse_args()
    {"probe": lambda: probe(), "transcribe": lambda: transcribe(a), "speak": lambda: speak(a), "music": lambda: music(a)}[a.cmd]()


if __name__ == "__main__":
    main()
