"""Generated photoreal openers (lane C34-HOOKS) under a hard day cap.

A generated opener always starts from a REAL frame of the animal (its capture photo, our own footage, or a real Ark
frame of it):
  1. photoreal still: Gemini image model re-renders that exact frame as a wildlife photograph (same species, pose,
     position and framing). Skipped when the frame is already a real photo/footage frame.
  2. motion: Higgsfield Kling 2.5 Turbo Pro image-to-video, 5 s, from that still, with a motion prompt that describes
     only true behaviour of the species.
Spend: every call is checked against OPENER_DAY_CAP (default $3.00 a WIB day, all flows on this Mac together, read from
the shared costs.jsonl) BEFORE it is made, and logged there as kind "opener". When the cap would be passed, or a provider
fails (e.g. Higgsfield "not_enough_credits"), the caller falls back to real footage.
Provider balance: Higgsfield has no balance endpoint. budget_check() calls its price-estimate endpoint (free; proves the
key works and reads the live rate) and looks for a recent not_enough_credits failure in the ledger; Gemini is
pay-as-you-go on the owner's key.
"""
import base64, json, os, re, ssl, sys, time, urllib.error, urllib.request

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.join(os.path.dirname(HERE), "ark-autocontent"))
import common as C  # noqa: E402

# Coordinator 12-12: no generated openers until the owner OKs the spend (Higgsfield top-up). The lane's cap is $3/day:
# set AC_OPENER_DAY_CAP=3 (daily.sh or the shell) to turn them on.
OPENER_DAY_CAP = float(os.environ.get("AC_OPENER_DAY_CAP", "0"))
ENV_FILE = os.environ.get("HOOKS_ENV", "/Users/lennybeadle/AnimalDex-landing/.env")
HF = "https://api.higgsfield.ai"
I2V_PATH = os.environ.get("HOOKS_I2V_PATH", "/kling-video/v2.5-turbo/pro/image-to-video")
I2V_USD_PER_S = 0.0525   # live rate read 12-12 from /estimate (1080p); budget_check() refreshes it
IMG_MODEL = os.environ.get("HOOKS_IMAGE_MODEL", "gemini-3-pro-image")
IMG_USD = 0.14           # Gemini 3 Pro Image, one 1K–2K output (list price, rounded up)
NEGATIVE = "text, watermark, logo, cartoon, CGI look, video game, distorted anatomy, extra limbs, extra heads, morphing, melting, flicker, wrong species"


def _env(name):
    v = os.environ.get(name)
    if v:
        return v.strip()
    try:
        for line in open(ENV_FILE):
            if line.startswith(name + "="):
                return line.split("=", 1)[1].strip().strip('"')
    except OSError:
        pass
    return None


def _hf_auth():
    for n in ("HIGGSFIELD_API_KEY", "HIGGSFIELD_API_KEY_ID"):
        v = _env(n)
        if v and ":" in v:
            return f"Key {v}"
    i, s = _env("HIGGSFIELD_API_KEY_ID"), _env("HIGGSFIELD_API_KEY_SECRET")
    return f"Key {i}:{s}" if i and s else None


def _req(url, data=None, headers=None, method=None, timeout=60):
    body = json.dumps(data).encode() if isinstance(data, (dict, list)) else data
    r = urllib.request.Request(url, data=body, headers=headers or {}, method=method)
    return urllib.request.urlopen(r, timeout=timeout, context=C._ssl())


# The opener cap is for all flows together, so it always reads and writes the shared costs.jsonl (also from proof runs
# with their own AC_HOME). Tests point HOOKS_LEDGER elsewhere.
def ledger_path():
    # (read at call time, so a test's HOOKS_LEDGER always wins, whatever was imported first)
    return os.environ.get("HOOKS_LEDGER", "/Users/lennybeadle/AnimalDex-work/c34-autocontent/costs.jsonl")


def _rows_today():
    day, out = C.wib_day(), []
    try:
        for line in open(ledger_path()):
            try:
                r = json.loads(line)
            except ValueError:
                continue
            if r.get("day_wib") == day and r.get("kind") == "opener":
                out.append(r)
    except OSError:
        pass
    return out


def spent_today():
    # (a failed call that may still have been billed is logged with ok=false and its usd: it counts)
    return round(sum(r.get("usd", 0.0) for r in _rows_today()), 4)


def budget_left():
    return round(OPENER_DAY_CAP - spent_today(), 4)


def budget_check(need):
    """(ok, why). Checks the day cap, the Higgsfield key (estimate endpoint) and a recent out-of-credit failure."""
    global I2V_USD_PER_S
    left = budget_left()
    if need > left:
        return False, f"opener cap: ${need:.2f} needed, ${left:.2f} of ${OPENER_DAY_CAP:.2f} left today"
    recent = [r for r in _rows_today() if "not_enough_credits" in str(r.get("error", ""))]
    if recent:
        return False, "Higgsfield said not_enough_credits earlier today"
    auth = _hf_auth()
    if not auth:
        return False, "no Higgsfield key"
    try:
        d = json.load(_req(f"{HF}/estimate{I2V_PATH}", {"prompt": "x", "image_url": "https://example.com/a.jpg", "duration": 5},
                           {"Authorization": auth, "Content-Type": "application/json"}, timeout=30))
        m = re.search(r"\$([\d.]+)", json.dumps(d))
        if m:
            I2V_USD_PER_S = float(m.group(1))
    except Exception as e:
        return False, f"Higgsfield estimate failed: {str(e)[:120]}"
    return True, f"${left:.2f} left today; Kling rate ${I2V_USD_PER_S}/s"


def _log(what, usd, ok, **kw):
    rec = {"at": time.strftime("%Y-%m-%dT%H:%M:%S%z"), "day_wib": C.wib_day(), "lane": "C34-HOOKS", "kind": "opener", "what": what,
           "usd": round(usd, 4), "ok": ok, **kw}
    os.makedirs(os.path.dirname(ledger_path()), exist_ok=True)
    with open(ledger_path(), "a") as f:
        f.write(json.dumps(rec) + "\n")


def photoreal_still(src_jpg, species, direction, out_png, what):
    """Gemini: the same frame as a real wildlife photograph. Returns out_png or None (logged either way)."""
    ok, why = budget_check(IMG_USD)
    if not ok:
        _log(what + " still", 0, False, error=why, skipped=True)
        return None
    key = _env("GEMINI_API_KEY")
    prompt = (f"Re-render this exact frame as a real, high-end wildlife photograph of a {species}. Keep the same animal, its exact species "
              f"look, pose, position, size in frame, camera angle and composition; keep the light direction. Photoreal fur/feathers/scales, "
              f"real eyes, natural habitat, shallow depth of field, telephoto or macro lens look, 9:16 vertical. {direction} "
              "No text, no logos, no people, no extra animals, nothing that looks like a game or a 3D render.")
    body = {"contents": [{"parts": [{"text": prompt}, {"inline_data": {"mime_type": "image/jpeg", "data": base64.b64encode(open(src_jpg, "rb").read()).decode()}}]}],
            "generationConfig": {"responseModalities": ["IMAGE"], "imageConfig": {"aspectRatio": "9:16"}}}
    try:
        d = json.load(_req(f"https://generativelanguage.googleapis.com/v1beta/models/{IMG_MODEL}:generateContent?key={key}", body,
                           {"Content-Type": "application/json"}, timeout=180))
        parts = d["candidates"][0]["content"]["parts"]
        img = next(p for p in parts if "inlineData" in p or "inline_data" in p)
        data = (img.get("inlineData") or img.get("inline_data"))["data"]
        open(out_png, "wb").write(base64.b64decode(data))
        _log(what + " still", IMG_USD, True, model=IMG_MODEL, provider="gemini")
        return out_png
    except Exception as e:
        _log(what + " still", IMG_USD, False, model=IMG_MODEL, provider="gemini", error=str(e)[:200])  # (billed or not: counted, to stay safe)
        return None


def _upload(auth, jpeg_bytes):
    t = json.load(_req(f"{HF}/files/generate-upload-url", {"content_type": "image/jpeg"}, {"Authorization": auth, "Content-Type": "application/json"}))
    _req(t["upload_url"], jpeg_bytes, {"Content-Type": "image/jpeg", **(t.get("upload_headers") or {})}, method="PUT", timeout=60)
    return t["public_url"]


def kling_i2v(still, motion_prompt, out_mp4, what, seconds=5, idem=None, poll_s=900):
    """Higgsfield Kling 2.5 Turbo Pro image-to-video from `still`. Returns out_mp4 or None (logged either way)."""
    usd = seconds * I2V_USD_PER_S
    ok, why = budget_check(usd)
    if not ok:
        _log(what + " i2v", 0, False, error=why, skipped=True)
        return None
    auth = _hf_auth()
    from PIL import Image
    import io
    im = Image.open(still).convert("RGB")
    buf = io.BytesIO(); im.save(buf, "JPEG", quality=92)
    try:
        url = _upload(auth, buf.getvalue())
        payload = {"prompt": motion_prompt[:2400], "negative_prompt": NEGATIVE, "image_url": url, "duration": seconds}
        r = urllib.request.Request(f"{HF}{I2V_PATH}", data=json.dumps(payload).encode(), method="POST",
                                   headers={"Authorization": auth, "Content-Type": "application/json", "Idempotency-Key": idem or f"hooks-{what}-{int(time.time())}"[:120]})
        sub = json.load(urllib.request.urlopen(r, timeout=60, context=C._ssl()))
    except urllib.error.HTTPError as e:
        err = f"{e.code} {e.read()[:200].decode(errors='replace')}"
        _log(what + " i2v", 0, False, provider="higgsfield", path=I2V_PATH, error=err)
        return None
    except Exception as e:
        _log(what + " i2v", 0, False, provider="higgsfield", path=I2V_PATH, error=str(e)[:200])
        return None
    status = sub.get("status_url") or f"{HF}/requests/{sub['request_id']}/status"
    if not status.startswith(HF + "/"):
        _log(what + " i2v", usd, False, error="unexpected status URL")
        return None
    t0 = time.time()
    while time.time() - t0 < poll_s:
        time.sleep(8)
        try:
            b = json.load(_req(status, headers={"Authorization": auth}, timeout=30))
        except Exception:
            continue
        st = b.get("status")
        if st in ("failed", "nsfw", "canceled"):
            _log(what + " i2v", 0, False, provider="higgsfield", path=I2V_PATH, request=sub.get("request_id"), error=str(b.get("error") or st)[:200])
            return None
        if st == "completed" and (b.get("video") or {}).get("url"):
            with _req(b["video"]["url"], timeout=120) as resp:
                open(out_mp4, "wb").write(resp.read())
            _log(what + " i2v", usd, True, provider="higgsfield", path=I2V_PATH, request=sub.get("request_id"), seconds=seconds)
            return out_mp4
    _log(what + " i2v", usd, False, provider="higgsfield", path=I2V_PATH, request=sub.get("request_id"), error="poll timeout (counted as spent)")
    return None
