"""Prompter9 speech service: exact words, with timings, for each finished take.

Prompter9 (on Vercel) gives the browser a pass that lasts ten minutes; the browser sends the take's
sound here with that pass. Long takes run as background jobs, so no request has to stay open for
the whole transcription:

  POST /jobs            (pass, audio, language, prompt)  ->  {"id"}
  GET  /jobs/{id}       (pass)                           ->  {"status": "waiting" | "working" | "done" | "failed", ...}
  GET  /health                                           ->  {"status": "online", ...}
"""
from __future__ import annotations

import base64
import hashlib
import hmac
import json
import os
import tempfile
import threading
import time
import uuid
from concurrent.futures import ThreadPoolExecutor

from dotenv import load_dotenv

load_dotenv()

from fastapi import FastAPI, File, Form, Header, HTTPException, UploadFile  # noqa: E402
from fastapi.middleware.cors import CORSMiddleware  # noqa: E402

import whisper_engine  # noqa: E402

SECRET = os.getenv("WHISPER_SHARED_SECRET", "")
ORIGINS = [o.strip() for o in os.getenv("ALLOWED_ORIGINS", "http://localhost:5173").split(",") if o.strip()]
MAX_BYTES = int(float(os.getenv("MAX_UPLOAD_MB", "80")) * 1024 * 1024)
MAX_JOBS = max(1, int(os.getenv("MAX_JOBS", "1")))
KEEP_SECONDS = 60 * 60  # finished results are kept for an hour, then forgotten
MAX_WAITING = 20  # jobs in the queue at once

app = FastAPI(title="Prompter9 Speech Service", docs_url=None, redoc_url=None)
app.add_middleware(CORSMiddleware, allow_origins=ORIGINS, allow_credentials=False, allow_methods=["GET", "POST"], allow_headers=["Authorization"])

pool = ThreadPoolExecutor(max_workers=MAX_JOBS)
jobs: dict[str, dict] = {}
jobs_lock = threading.Lock()


def check_pass(authorization: str | None) -> dict:
    """A pass is base64(json {exp, n}) + "." + HMAC-SHA256 of it with the shared secret, made by /api/whisper on Vercel."""
    if not SECRET or len(SECRET) < 32:
        raise HTTPException(503, "WHISPER_SHARED_SECRET is not set (32 characters or more).")
    token = (authorization or "").removeprefix("Bearer ").strip()
    body, _, mac = token.partition(".")
    good = hmac.new(SECRET.encode(), body.encode(), hashlib.sha256).hexdigest()
    if not body or not hmac.compare_digest(good, mac):
        raise HTTPException(401, "Not allowed.")
    try:
        claims = json.loads(base64.urlsafe_b64decode(body + "=" * (-len(body) % 4)))
    except Exception as error:  # noqa: BLE001
        raise HTTPException(401, "Not allowed.") from error
    if not isinstance(claims, dict) or float(claims.get("exp", 0)) < time.time():
        raise HTTPException(401, "This pass has expired. Try again.")
    return claims


def tidy() -> None:
    now = time.time()
    with jobs_lock:
        for key in [k for k, j in jobs.items() if j.get("finished") and now - j["finished"] > KEEP_SECONDS]:
            jobs.pop(key, None)


def run(job_id: str, path: str, language: str | None, prompt: str | None) -> None:
    with jobs_lock:
        jobs[job_id]["status"] = "working"
        jobs[job_id]["started"] = time.time()
    try:
        result = whisper_engine.transcribe_audio(path, language, prompt)
        update = {"status": "done", "result": result}
    except Exception as error:  # noqa: BLE001
        update = {"status": "failed", "error": f"Transcription failed: {error}"}
    finally:
        try:
            os.remove(path)
        except OSError:
            pass
    with jobs_lock:
        jobs[job_id].update(update, finished=time.time())


@app.get("/health")
def health():
    return {"status": "online", **whisper_engine.describe(), "configured": len(SECRET) >= 32}


@app.post("/jobs")
async def start_job(
    audio: UploadFile = File(...),
    language: str | None = Form(None),
    prompt: str | None = Form(None),
    authorization: str | None = Header(None),
):
    check_pass(authorization)
    tidy()
    kind = audio.content_type or ""
    if not (kind.startswith("audio/") or kind.startswith("video/") or kind == "application/octet-stream"):
        raise HTTPException(400, "Send the take's sound (audio or video).")
    with jobs_lock:
        if sum(1 for j in jobs.values() if j["status"] in ("waiting", "working")) >= MAX_WAITING:
            raise HTTPException(429, "The speech service is busy. Try again in a few minutes.")

    suffix = ".mp4" if "mp4" in kind or "m4a" in kind or "aac" in kind else ".webm"
    size = 0
    with tempfile.NamedTemporaryFile(suffix=suffix, delete=False) as temp:
        path = temp.name
        while chunk := await audio.read(1024 * 1024):
            size += len(chunk)
            if size > MAX_BYTES:
                temp.close()
                os.remove(path)
                raise HTTPException(413, f"The take's sound is over {MAX_BYTES // (1024 * 1024)} MB.")
            temp.write(chunk)
    if size == 0:
        os.remove(path)
        raise HTTPException(400, "The sound file is empty.")

    job_id = uuid.uuid4().hex
    with jobs_lock:
        jobs[job_id] = {"status": "waiting", "created": time.time(), "bytes": size}
    pool.submit(run, job_id, path, language, (prompt or "")[:800] or None)
    return {"id": job_id}


@app.get("/jobs/{job_id}")
def job_status(job_id: str, authorization: str | None = Header(None)):
    check_pass(authorization)
    with jobs_lock:
        job = jobs.get(job_id)
        if not job:
            raise HTTPException(404, "No such job (results are kept for an hour).")
        out = {"status": job["status"]}
        if job["status"] == "done":
            out["result"] = job["result"]
        if job["status"] == "failed":
            out["error"] = job["error"]
        if job["status"] == "waiting":
            out["ahead"] = sum(1 for j in jobs.values() if j["status"] in ("waiting", "working") and j["created"] < job["created"])
    return out
