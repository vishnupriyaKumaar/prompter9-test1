"""Turns a take's sound into exact words with their timings.

Two engines, chosen with WHISPER_ENGINE:
  faster  Faster-Whisper (CTranslate2): the same Whisper models, several times faster, less memory.
  openai  The original OpenAI Whisper package (the project in whisper-main.zip).
A third, "fake", returns fixed words without a model, for tests only.
"""
from __future__ import annotations

import os
import threading

ENGINE = os.getenv("WHISPER_ENGINE", "faster").strip().lower()
MODEL_SIZE = os.getenv("WHISPER_MODEL", "small").strip()
DEVICE = os.getenv("WHISPER_DEVICE", "cpu").strip()
COMPUTE_TYPE = os.getenv("WHISPER_COMPUTE_TYPE", "int8").strip()

_model = None
_lock = threading.Lock()


def _load():
    """Loads the model once, on first use (the first load downloads it)."""
    global _model
    with _lock:
        if _model is not None:
            return _model
        if ENGINE == "fake":
            _model = "fake"
        elif ENGINE == "openai":
            import whisper  # pip install openai-whisper, or pip install ./whisper-main

            _model = whisper.load_model(MODEL_SIZE, device=DEVICE)
        else:
            from faster_whisper import WhisperModel

            _model = WhisperModel(MODEL_SIZE, device=DEVICE, compute_type=COMPUTE_TYPE)
        return _model


def describe() -> dict:
    return {"engine": ENGINE, "model": MODEL_SIZE, "device": DEVICE, "loaded": _model is not None}


def transcribe_audio(audio_path: str, language: str | None = None, prompt: str | None = None) -> dict:
    """
    Returns {"language", "language_probability", "duration", "words": [{"word", "start", "end", "confidence"}]}.
    `language` is a code such as "en" or "ta"; None lets Whisper detect it.
    `prompt` is a little of the script, which helps Whisper spell names and terms the way the script does.
    """
    model = _load()
    language = (language or "").split("-")[0] or None

    if model == "fake":
        words = (prompt or "hello world").split()
        return {
            "language": language or "en",
            "language_probability": 1.0,
            "duration": 0.4 * len(words),
            "words": [{"word": w, "start": 0.4 * i, "end": 0.4 * i + 0.3, "confidence": 0.95} for i, w in enumerate(words)],
        }

    if ENGINE == "openai":
        result = model.transcribe(
            audio_path,
            language=language,
            word_timestamps=True,
            condition_on_previous_text=False,
            initial_prompt=prompt,
            fp16=DEVICE != "cpu",
        )
        words = [
            {"word": w["word"].strip(), "start": float(w["start"]), "end": float(w["end"]), "confidence": float(w.get("probability", 0))}
            for seg in result.get("segments", [])
            for w in seg.get("words", [])
            if w["word"].strip()
        ]
        end = words[-1]["end"] if words else 0.0
        return {"language": result.get("language"), "language_probability": None, "duration": end, "words": words}

    segments, info = model.transcribe(
        audio_path,
        language=language,
        beam_size=5,
        word_timestamps=True,
        vad_filter=True,  # skips silences, so pauses are not filled with made-up words
        condition_on_previous_text=False,  # stops one misheard line repeating through a long take
        initial_prompt=prompt,
    )
    words = []
    for segment in segments:  # a generator: the work happens here
        for w in segment.words or []:
            text = w.word.strip()
            if text:
                words.append({"word": text, "start": float(w.start), "end": float(w.end), "confidence": float(w.probability)})
    return {
        "language": info.language,
        "language_probability": float(info.language_probability),
        "duration": float(info.duration),
        "words": words,
    }
