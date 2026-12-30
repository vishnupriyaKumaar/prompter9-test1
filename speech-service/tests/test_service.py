import base64, hashlib, hmac, json, os, sys, time

SECRET = "x" * 40
os.environ.update(WHISPER_SHARED_SECRET=SECRET, WHISPER_ENGINE="fake", ALLOWED_ORIGINS="http://localhost:5173", MAX_UPLOAD_MB="1")
sys.path.insert(0, os.path.dirname(os.path.dirname(__file__)))

from fastapi.testclient import TestClient  # noqa: E402
import main  # noqa: E402

client = TestClient(main.app)


def make_pass(exp=None, secret=SECRET):
    body = base64.urlsafe_b64encode(json.dumps({"exp": exp or time.time() + 600, "n": "abc"}).encode()).decode().rstrip("=")
    return "Bearer " + body + "." + hmac.new(secret.encode(), body.encode(), hashlib.sha256).hexdigest()


def wait(job_id, auth):
    for _ in range(100):
        r = client.get(f"/jobs/{job_id}", headers={"Authorization": auth}).json()
        if r["status"] in ("done", "failed"):
            return r
        time.sleep(0.05)
    raise AssertionError("job did not finish")


def test_health():
    r = client.get("/health").json()
    assert r["status"] == "online" and r["configured"] is True


def test_transcribes_with_word_timings():
    auth = make_pass()
    r = client.post("/jobs", headers={"Authorization": auth}, files={"audio": ("take.webm", b"fake-sound", "audio/webm")}, data={"language": "en-IN", "prompt": "good morning everyone"})
    assert r.status_code == 200, r.text
    done = wait(r.json()["id"], auth)
    assert done["status"] == "done"
    words = done["result"]["words"]
    assert [w["word"] for w in words] == ["good", "morning", "everyone"]
    assert words[1]["start"] > words[0]["start"] and "confidence" in words[0]
    assert done["result"]["language"] == "en"


def test_refuses_without_a_good_pass():
    files = {"audio": ("take.webm", b"x", "audio/webm")}
    assert client.post("/jobs", files=files).status_code == 401
    assert client.post("/jobs", headers={"Authorization": make_pass(secret="y" * 40)}, files=files).status_code == 401
    assert client.post("/jobs", headers={"Authorization": make_pass(exp=time.time() - 1)}, files=files).status_code == 401
    assert client.get("/jobs/whatever").status_code == 401


def test_refuses_big_and_wrong_files():
    auth = make_pass()
    big = client.post("/jobs", headers={"Authorization": auth}, files={"audio": ("take.webm", b"0" * (1024 * 1024 + 1), "audio/webm")})
    assert big.status_code == 413
    text = client.post("/jobs", headers={"Authorization": auth}, files={"audio": ("a.txt", b"hello", "text/plain")})
    assert text.status_code == 400
    empty = client.post("/jobs", headers={"Authorization": auth}, files={"audio": ("take.webm", b"", "audio/webm")})
    assert empty.status_code == 400


def test_only_prompter9_may_call_from_a_browser():
    r = client.options("/jobs", headers={"Origin": "https://evil.example", "Access-Control-Request-Method": "POST"})
    assert r.headers.get("access-control-allow-origin") != "https://evil.example"
    ok = client.options("/jobs", headers={"Origin": "http://localhost:5173", "Access-Control-Request-Method": "POST", "Access-Control-Request-Headers": "authorization"})
    assert ok.headers.get("access-control-allow-origin") == "http://localhost:5173"
