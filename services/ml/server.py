"""
Parchi local ML service: OCR (PP-OCR models run by RapidOCR on ONNX Runtime; real word + line
coordinates) and faster-whisper (speech).

Why RapidOCR instead of the paddleocr package: on this Windows laptop paddlepaddle 3.3.1 crashes in its
oneDNN path ("ConvertPirAttribute2RuntimeAttribute not support"), and with oneDNN off it took ~22 s per
page. RapidOCR runs the same PP-OCR detection/recognition models via ONNX Runtime in ~4 s per page.

- Binds to 127.0.0.1 only. Every request except /health needs header x-ml-token == ML_SERVICE_TOKEN.
- One inference at a time per model (locks). Models load lazily on first use (or via /warmup).
- Never logs request content (images, audio, text). Only sizes, timings and errors.

Run: services/ml/.venv/Scripts/python.exe services/ml/server.py   (scripts/start-local.ps1 does this)
"""
import hmac
import json
import os
import sys
import tempfile
import threading
import time
import traceback
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from urllib.parse import parse_qs, urlparse

HOST = os.environ.get("ML_HOST", "127.0.0.1")
PORT = int(os.environ.get("ML_PORT", "8765"))
TOKEN = os.environ.get("ML_SERVICE_TOKEN", "")
MAX_BODY = 12 * 1024 * 1024
WHISPER_MODEL = os.environ.get("WHISPER_MODEL", "small")
WHISPER_COMPUTE = os.environ.get("WHISPER_COMPUTE", "int8")
WHISPER_BEAM_SIZE = max(1, int(os.environ.get("WHISPER_BEAM_SIZE", "2")))

_ocr = None
_ocr_lock = threading.Lock()
_asr = None
_asr_lock = threading.Lock()
_versions = {}


def log(msg):
    print(f"[ml {time.strftime('%H:%M:%S')}] {msg}", flush=True)


def get_ocr():
    """RapidOCR with orientation classification OFF so polygons stay in the stored image's coordinates."""
    global _ocr
    if _ocr is None:
        from rapidocr import RapidOCR
        import rapidocr
        _versions["rapidocr"] = getattr(rapidocr, "__version__", "?")
        t = time.time()
        _ocr = RapidOCR(params={"Global.use_cls": False})
        log(f"OCR loaded (RapidOCR {_versions['rapidocr']}) in {time.time() - t:.1f}s")
    return _ocr


def get_asr():
    global _asr
    if _asr is None:
        from faster_whisper import WhisperModel
        import faster_whisper
        _versions["faster_whisper"] = getattr(faster_whisper, "__version__", "?")
        t = time.time()
        try:
            _asr = WhisperModel(WHISPER_MODEL, device="cpu", compute_type=WHISPER_COMPUTE, local_files_only=True)
        except Exception:
            _asr = WhisperModel(WHISPER_MODEL, device="cpu", compute_type=WHISPER_COMPUTE)
        log(f"ASR loaded (whisper {WHISPER_MODEL}, cpu {WHISPER_COMPUTE}) in {time.time() - t:.1f}s")
    return _asr


def _to_list(x):
    return x.tolist() if hasattr(x, "tolist") else x


def run_ocr(data: bytes, params=None):
    import base64
    import cv2
    import numpy as np
    img = cv2.imdecode(np.frombuffer(data, dtype=np.uint8), cv2.IMREAD_COLOR)
    if img is None:
        raise ValueError("could not decode image")
    h, w = img.shape[:2]
    vlm_b64 = None
    vlm_max = int((params or {}).get("vlm_max", ["0"])[0] or 0)
    if vlm_max > 0:
        s = min(1.0, vlm_max / max(w, h))
        small = cv2.resize(img, (max(1, int(w * s)), max(1, int(h * s))), interpolation=cv2.INTER_AREA) if s < 1 else img
        ok, enc = cv2.imencode(".jpg", small, [int(cv2.IMWRITE_JPEG_QUALITY), 88])
        vlm_b64 = base64.b64encode(enc.tobytes()).decode("ascii") if ok else None
    cold = _ocr is None
    with _ocr_lock:
        ocr = get_ocr()
        t = time.time()
        out = ocr(img, use_cls=False, return_word_box=True)
        ms = int((time.time() - t) * 1000)

    def norm_box(poly):
        if poly is None or len(poly) < 4:
            return None
        xs = [float(p[0]) for p in poly]
        ys = [float(p[1]) for p in poly]
        return [max(0.0, min(xs) / w), max(0.0, min(ys) / h), min(1.0, max(xs) / w), min(1.0, max(ys) / h)]

    def inside(b, line, tol=0.01):
        return b and line and b[0] >= line[0] - tol and b[1] >= line[1] - tol and b[2] <= line[2] + tol and b[3] <= line[3] + tol

    txts = list(out.txts or [])
    scores = list(out.scores or [])
    boxes = _to_list(out.boxes) if out.boxes is not None else []
    word_results = list(out.word_results or [])
    lines = []
    for i, text in enumerate(txts):
        if not str(text).strip():
            continue
        lbox = norm_box(boxes[i]) if i < len(boxes) else None
        words = []
        for wr in (word_results[i] if i < len(word_results) else []):
            wtext, wconf, wpoly = wr[0], wr[1], wr[2]
            wbox = norm_box(wpoly)
            # Keep only word boxes that lie inside their own line box; never invent positions.
            if str(wtext).strip() and inside(wbox, lbox):
                words.append({"text": str(wtext), "conf": float(wconf), "box": wbox})
        lines.append({"text": str(text), "conf": float(scores[i]) if i < len(scores) else None, "box": lbox, "words": words})
    return {
        "width": w, "height": h, "lines": lines, "ms": ms, "cold": cold,
        "model": f"PP-OCR via RapidOCR {_versions.get('rapidocr', '?')} (ONNX Runtime, local CPU)",
        "granularity": "word", "vlm_jpeg_b64": vlm_b64,
    }


def _is_usable_char(ch: str) -> bool:
    o = ord(ch)
    if ch.isspace() or 0x20 <= o <= 0x024F or 0x0900 <= o <= 0x097F:
        return True
    return ch in "।॥–—‘’“”₹•…"


def _needs_translate_fallback(segs, text: str, duration_s: float) -> bool:
    """Detect Devanagari repetition loops or multi-script Whisper hallucinations."""
    if not text.strip():
        return duration_s >= 1.5
    if "\ufffd" in text:
        return True
    stray = sum(1 for ch in text if not _is_usable_char(ch))
    if stray >= 2:
        return True
    if any(getattr(s, "compression_ratio", 1.0) > 2.4 for s in segs):
        return True
    words = text.lower().split()
    if len(words) >= 8 and len(set(words)) <= max(2, len(words) // 4):
        return True
    return False


def run_asr(data: bytes, params):
    raw_lang = (params.get("language", ["auto"])[0] or "").strip().lower()
    # Map Hinglish / auto / blank to None so faster-whisper runs automatic language detection.
    language = None if raw_lang in ("", "auto", "hinglish") else raw_lang
    task = params.get("task", ["transcribe"])[0]
    prompt = params.get("initial_prompt", [None])[0]
    cold = _asr is None
    with tempfile.NamedTemporaryFile(suffix=".audio", delete=False) as f:
        f.write(data)
        path = f.name
    fallback_task = None
    try:
        with _asr_lock:
            model = get_asr()
            t = time.time()
            # Single-pass deterministic decode (temperature=0.0) prevents 90s+ random-sampling loops on noisy mic clips.
            raw_segs_iter, info = model.transcribe(
                path,
                language=language,
                task=task,
                beam_size=WHISPER_BEAM_SIZE,
                temperature=0.0,
                vad_filter=True,
                initial_prompt=prompt,
                condition_on_previous_text=False,
                no_repeat_ngram_size=4,
                repetition_penalty=1.1,
            )
            raw_segs = list(raw_segs_iter)
            segs = [{"start": round(s.start, 2), "end": round(s.end, 2), "text": s.text.strip()} for s in raw_segs if s.text.strip()]
            text = " ".join(s["text"] for s in segs).strip()
            if task == "transcribe" and language != "en" and _needs_translate_fallback(raw_segs, text, getattr(info, "duration", 0.0)):
                fb_lang = language or (info.language if getattr(info, "language", None) in ("hi", "en") else "hi")
                fb_iter, fb_info = model.transcribe(
                    path,
                    language=fb_lang,
                    task="translate",
                    beam_size=WHISPER_BEAM_SIZE,
                    temperature=0.0,
                    vad_filter=True,
                    condition_on_previous_text=False,
                    no_repeat_ngram_size=4,
                    repetition_penalty=1.1,
                )
                fb_segs = [{"start": round(s.start, 2), "end": round(s.end, 2), "text": s.text.strip()} for s in fb_iter if s.text.strip()]
                fb_text = " ".join(s["text"] for s in fb_segs).strip()
                if fb_text and not _needs_translate_fallback([], fb_text, 0.0):
                    segs, text, info = fb_segs, fb_text, fb_info
                    fallback_task = "translate"
            ms = int((time.time() - t) * 1000)
    finally:
        try:
            os.unlink(path)
        except OSError:
            pass
    return {
        "text": text, "segments": segs, "language": info.language,
        "language_probability": round(info.language_probability, 3), "duration_s": round(info.duration, 2),
        "ms": ms, "cold": cold, "task": fallback_task or task,
        **({"fallback_task": fallback_task} if fallback_task else {}),
        "model": f"faster-whisper {_versions.get('faster_whisper', '?')} {WHISPER_MODEL} (local, CPU {WHISPER_COMPUTE})",
    }


class Handler(BaseHTTPRequestHandler):
    server_version = "parchi-ml"

    def log_message(self, fmt, *args):  # no request logging (paths only would be fine, but keep quiet)
        pass

    def _send(self, code, obj):
        body = json.dumps(obj, ensure_ascii=False).encode("utf-8")
        self.send_response(code)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def _authorized(self):
        given = self.headers.get("x-ml-token", "")
        return bool(TOKEN) and hmac.compare_digest(given, TOKEN)

    def do_GET(self):
        u = urlparse(self.path)
        if u.path == "/health":
            return self._send(200, {"ok": True, "ocr_loaded": _ocr is not None, "asr_loaded": _asr is not None,
                                    "ocr_engine": "rapidocr", "whisper_model": WHISPER_MODEL, "versions": _versions})
        return self._send(404, {"error": "not found"})

    def do_POST(self):
        u = urlparse(self.path)
        if not self._authorized():
            return self._send(401, {"error": "unauthorized"})
        n = int(self.headers.get("Content-Length", "0") or 0)
        if n <= 0 or n > MAX_BODY:
            return self._send(413, {"error": f"body must be 1..{MAX_BODY} bytes"})
        data = self.rfile.read(n)
        try:
            if u.path == "/ocr":
                out = run_ocr(data, parse_qs(u.query))
                log(f"ocr {n}B -> {len(out['lines'])} lines in {out['ms']}ms{' (cold)' if out['cold'] else ''}")
                return self._send(200, out)
            if u.path == "/transcribe":
                out = run_asr(data, parse_qs(u.query))
                log(f"asr {n}B -> {len(out['segments'])} segments in {out['ms']}ms{' (cold)' if out['cold'] else ''}")
                return self._send(200, out)
            if u.path == "/warmup":
                what = parse_qs(u.query).get("what", ["ocr"])[0]
                t = time.time()
                get_ocr() if what == "ocr" else get_asr()
                return self._send(200, {"ok": True, "what": what, "ms": int((time.time() - t) * 1000)})
            return self._send(404, {"error": "not found"})
        except ValueError as e:
            return self._send(400, {"error": str(e)})
        except Exception as e:  # noqa: BLE001
            log(f"error on {u.path}: {type(e).__name__}: {e}")
            traceback.print_exc(limit=3)
            return self._send(500, {"error": f"{type(e).__name__}: {e}"})


def main():
    if not TOKEN or len(TOKEN) < 16:
        print("ML_SERVICE_TOKEN (16+ chars) must be set", file=sys.stderr)
        sys.exit(2)
    if os.environ.get("ML_PRELOAD_ASR", "1") == "1":
        def _warm():
            with _asr_lock:
                try:
                    get_asr()
                except Exception as e:
                    log(f"ASR preload skipped: {e}")
        threading.Thread(target=_warm, daemon=True).start()
    srv = ThreadingHTTPServer((HOST, PORT), Handler)
    log(f"listening on http://{HOST}:{PORT} (OCR RapidOCR, whisper {WHISPER_MODEL})")
    srv.serve_forever()


if __name__ == "__main__":
    main()
