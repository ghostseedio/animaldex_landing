"""Ark auto content (lane C34-AUTOCONTENT): shared paths, the spend ledger, the daily caps, ElevenLabs and Claude calls.

Development tooling, never in the site bundle. Nothing here posts anything: the daily posters in social-queue/ do.
Secrets are read from files/env and never printed or logged.

Caps (owner 12-10, through the coordinator):
- ElevenLabs: at most 1,500 characters a day (WIB day) for this lane, and never below the account's remaining quota;
- drafting with a language model: at most $0.50 a day, logged per call;
- at most 2 new videos a day (both generators together).
A cap that would be passed stops the step and logs "CAP"; the run then ends cleanly.
"""
import base64, datetime, json, os, subprocess, sys, time, urllib.error, urllib.request

HOME = os.environ.get("AC_HOME", "/Users/lennybeadle/AnimalDex-work/c34-autocontent")
REPO = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
TOOLS = os.path.dirname(os.path.abspath(__file__))
HEAVY = "/Users/lennybeadle/AnimalDex-work/heavy.sh"
QUEUE_ROOT = "/Users/lennybeadle/AnimalDex-work/social-queue"
MS4 = "/Users/lennybeadle/AnimalDex-work/c34-ministory4"     # the approved round: voices, sounds, music
PROMO = "/Users/lennybeadle/AnimalDex-work/c34-promo"        # the approved promo examples and their recordings
LEDGER = f"{HOME}/costs.jsonl"
LANE = os.environ.get("AC_LANE", "C34-AUTOCONTENT")  # (proof films by other lanes log as theirs: AC_LANE=c34-viral, coordinator 12-12)
# The brand's only tagline (owner, 2026-12-10): the sign-off line of every caption and end card. Nothing else is a slogan.
MOTTO = "Every animal has a lesson."
EL_DAY_CAP = int(os.environ.get("AC_EL_DAY_CAP", "1500"))
LLM_DAY_CAP = float(os.environ.get("AC_LLM_DAY_CAP", "0.50"))
VIDEOS_DAY_CAP = int(os.environ.get("AC_VIDEOS_DAY_CAP", "2"))
FFMPEG = "/opt/homebrew/bin/ffmpeg"
FFPROBE = "/opt/homebrew/bin/ffprobe"
# (Claude prices, $ per million tokens, input/output; claude-api skill table cached 2026-11-03)
PRICES = {"claude-haiku-5-5": (0.10, 0.50), "claude-sonnet-5-5": (2.00, 10.00)}
# The promo narrators (one per angle, promo.py): never given to an Ark animal.
PROMO_VOICES = {"45Ax8wdajmGTaLOJAJwK": "Megan", "ouFAjcjtdrVBT9bRFhFQ": "David", "q0IMILNRPxOgtBTS4taI": "Drew",
                "cgSgspJ2msm6clMCkdW9": "Jessica", "TX3LPaxmHKxFdv7VOQHJ": "Liam", "iP95p4xoKVk53GoZ742B": "Chris"}


class CapHit(Exception):
    """A daily cap would be passed: the step stops, the run logs it and ends cleanly."""


def wib_day(t=None):
    return datetime.datetime.fromtimestamp(t or time.time(), datetime.timezone(datetime.timedelta(hours=7))).strftime("%Y-%m-%d")


def log(*a):
    print(time.strftime("%Y-%m-%dT%H:%M:%S%z"), *a, flush=True)


def ledger(rec):
    rec = {"at": time.strftime("%Y-%m-%dT%H:%M:%S%z"), "day_wib": wib_day(), "lane": LANE, **rec}
    os.makedirs(HOME, exist_ok=True)
    with open(LEDGER, "a") as f:
        f.write(json.dumps(rec) + "\n")


def ledger_rows(day=None):
    day = day or wib_day()
    if not os.path.exists(LEDGER):
        return []
    rows = []
    with open(LEDGER) as fh:
        lines = fh.readlines()
    for line in lines:
        try:
            r = json.loads(line)
        except ValueError:
            continue
        if r.get("day_wib") == day:
            rows.append(r)
    return rows


def el_used_today():
    return sum(r.get("characters", 0) for r in ledger_rows() if r.get("model") == "elevenlabs" and r.get("ok"))


def llm_spent_today():
    return sum(r.get("usd", 0.0) for r in ledger_rows() if r.get("kind") == "llm")


def videos_made_today():
    return len({r.get("path") for r in ledger_rows() if r.get("kind") == "video" and r.get("ok")})  # (a rebuild of one video counts once)


def run(cmd, heavy=False, **kw):
    log("$", " ".join(str(c) for c in cmd[:8]), "…" if len(cmd) > 8 else "")
    return subprocess.run((["bash", HEAVY] if heavy else []) + [str(c) for c in cmd], check=True, **kw)


def probe_duration(path):
    return float(subprocess.check_output([FFPROBE, "-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", path]).decode().strip())


def loudness(path):
    """Integrated loudness (LUFS) and true peak (dBTP) of a file's audio."""
    e = subprocess.run([FFMPEG, "-hide_banner", "-nostats", "-i", path, "-vn", "-af", "ebur128=peak=true", "-f", "null", "-"], capture_output=True, text=True).stderr
    s = e[e.rindex("Summary:"):]
    import re
    i = float(re.search(r"I:\s*(-?[\d.]+) LUFS", s).group(1))
    tp = float(re.search(r"Peak:\s*(-?[\d.]+) dBFS", s).group(1))
    return i, tp


# ---------------- ElevenLabs ----------------

def _el_key():
    k = os.environ.get("ELEVENLABS_API_KEY")
    if not k:
        for line in open("/Users/lennybeadle/AnimalDex-work/.secrets/elevenlabs.env"):
            if line.startswith("ELEVENLABS_API_KEY="):
                k = line.split("=", 1)[1].strip().strip('"')
    return k


def _ssl():
    import ssl
    try:
        import certifi
        return ssl.create_default_context(cafile=certifi.where())
    except ImportError:
        return ssl.create_default_context()


def _el(req, timeout=120):
    for wait in (3, 8, 20, 45, 0):
        try:
            return urllib.request.urlopen(req, timeout=timeout, context=_ssl())
        except urllib.error.HTTPError as e:
            if e.code == 429 and wait:
                time.sleep(wait)
                continue
            raise


def el_subscription():
    r = _el(urllib.request.Request("https://api.elevenlabs.io/v1/user/subscription", headers={"xi-api-key": _el_key()}))
    d = json.load(r)
    return {"used": d["character_count"], "limit": d["character_limit"], "tier": d["tier"], "reset_unix": d.get("next_character_count_reset_unix")}


def el_voices():
    """The account's voices (premade + added library voices): id, name, labels. No characters used."""
    r = _el(urllib.request.Request("https://api.elevenlabs.io/v1/voices", headers={"xi-api-key": _el_key()}))
    return [{"voice_id": v["voice_id"], "name": v["name"], "category": v.get("category"), "labels": v.get("labels") or {}, "description": (v.get("description") or "")[:160]} for v in json.load(r)["voices"]]


def el_budget_left():
    """Characters this lane may still send today (the day cap and the account's remaining quota)."""
    sub = el_subscription()
    return min(EL_DAY_CAP - el_used_today(), sub["limit"] - sub["used"]), sub


def el_speak(voice_id, text, out_mp3, what, seed=7, stability=0.5, fallback_voice_id=None):
    """One eleven_v3 line with character timestamps. Checks the day cap and the account first; logs the call.
    Writes out_mp3 and out_mp3 + '.align.json' ({chars, starts, ends}). Raises CapHit when the cap would be passed."""
    left, sub = el_budget_left()
    if len(text) > left:
        ledger({"kind": "cap", "model": "elevenlabs", "what": what, "need": len(text), "left": left})
        raise CapHit(f"ElevenLabs: {what} needs {len(text)} characters, {left} left today")
    voice = voice_id
    body = json.dumps({"text": text, "model_id": "eleven_v3", "seed": seed, "voice_settings": {"stability": stability, "similarity_boost": 0.8}}).encode()
    err = None
    for attempt in range(2):
        req = urllib.request.Request(f"https://api.elevenlabs.io/v1/text-to-speech/{voice}/with-timestamps?output_format=mp3_44100_128", data=body,
                                     headers={"xi-api-key": _el_key(), "Content-Type": "application/json"})
        try:
            d = json.load(_el(req, timeout=180))
            open(out_mp3, "wb").write(base64.b64decode(d["audio_base64"]))
            al = d.get("normalized_alignment") or d.get("alignment") or {}
            json.dump({"chars": al.get("characters", []), "starts": al.get("character_start_times_seconds", []), "ends": al.get("character_end_times_seconds", []), "text": text}, open(out_mp3 + ".align.json", "w"))
            err = None
            break
        except urllib.error.HTTPError as e:
            err = f"{e.code} {e.read()[:200].decode(errors='replace')}"
            if fallback_voice_id and voice != fallback_voice_id and e.code in (400, 401, 403, 404, 422):
                voice = fallback_voice_id
                continue
            break
    after = el_subscription()
    ok = err is None
    ledger({"kind": "voice", "model": "elevenlabs", "model_id": "eleven_v3", "what": what, "voice_id": voice, "ok": ok,
            "characters": max(after["used"] - sub["used"], len(text)) if ok else 0, "text_length": len(text),
            "account_before": sub["used"], "account_after": after["used"], "tier": sub["tier"], "usd": 0, "error": err})
    if not ok:
        raise RuntimeError(f"ElevenLabs failed for {what}: {err}")
    return voice


# ---------------- Claude ----------------

def _anthropic_key():
    k = os.environ.get("ANTHROPIC_API_KEY")
    if k:
        return k
    for f in ("/Users/lennybeadle/AnimalDex-work/.secrets/owner-api-key.env",):
        for line in open(f):
            if line.startswith("ANTHROPIC_API_KEY="):
                return line.split("=", 1)[1].strip().strip('"')
    raise RuntimeError("no Anthropic key")


# ---------------- LLM backend (owner money rule 12-12) ----------------
# One shared function, identical prompts on both paths:
#   api      today's paid API path (the day's $ cap, the ledger). Default for the scheduled launchd runs (daily.sh).
#   session  headless `claude -p` on session tokens (Opus 5.5, high effort, JSON schema output). Default for any
#            on-demand or hand-run video. Never counted against LLM_DAY_CAP; the ledger keeps claude's list price
#            under `usd_session` for the record.
# Choose with `--llm api|session` (set_backend_from_argv), env AC_LLM_BACKEND, else api when AC_SCHEDULED is set
# (daily.sh sets it), else session. Kling/ElevenLabs are not LLM steps and keep their own caps.
SESSION_MODEL = os.environ.get("AC_SESSION_MODEL", "claude-opus-5-5")
SESSION_EFFORT = os.environ.get("AC_SESSION_EFFORT", "high")
# The CLI moved to ~/.local/bin on 2026-12-21 (native install); the old nvm path stays as a fallback.
CLAUDE_BIN = os.environ.get("AC_CLAUDE_BIN") or next(
    (p for p in ("/Users/lennybeadle/.local/bin/claude", "/Users/lennybeadle/.nvm/versions/node/v22.13.0/bin/claude") if os.path.exists(p)),
    "claude")
_backend_logged = set()


def llm_backend(backend=None):
    b = (backend or os.environ.get("AC_LLM_BACKEND") or ("api" if os.environ.get("AC_SCHEDULED") else "session")).strip().lower()
    if b not in ("api", "session"):
        raise ValueError(f"unknown LLM backend {b!r} (api | session)")
    if b not in _backend_logged:
        _backend_logged.add(b)
        log("llm backend:", b, f"({SESSION_MODEL}, effort {SESSION_EFFORT}, session tokens)" if b == "session" else "(paid API, day cap)")
    return b


def set_backend_from_argv(argv=None):
    """Reads `--llm api|session` from argv (removing it) and exports it for this run and its child processes."""
    argv = sys.argv if argv is None else argv
    if "--llm" in argv:
        i = argv.index("--llm")
        val = argv[i + 1] if i + 1 < len(argv) else ""
        del argv[i:i + 2]
        if val not in ("api", "session"):
            raise SystemExit(f"--llm must be api or session, not {val!r}")
        os.environ["AC_LLM_BACKEND"] = val
    return llm_backend()


def _session_call(what, system, user, schema, images=None, effort=None, timeout=1500):
    """claude -p with the same system and user text; returns (parsed object, result json)."""
    js = schema.model_json_schema()
    prompt = user
    cmd = [CLAUDE_BIN, "-p", "--model", SESSION_MODEL, "--effort", effort or SESSION_EFFORT, "--system-prompt", system,
           "--no-session-persistence", "--output-format", "json", "--json-schema", json.dumps(js)]
    if images:
        dirs = sorted({os.path.dirname(os.path.abspath(p)) for p in images})
        prompt = user + "\n\nImages for this task (open each one with the Read tool before answering):\n" + "\n".join(f"- {os.path.abspath(p)}" for p in images)
        cmd += ["--tools", "Read", "--allowedTools", "Read"]
        for d in dirs:
            cmd += ["--add-dir", d]
    else:
        cmd += ["--tools", ""]
    env = {k: v for k, v in os.environ.items() if k != "ANTHROPIC_API_KEY"}
    last = None
    for attempt in range(2):
        p = subprocess.run(cmd, input=prompt, capture_output=True, text=True, env=env, timeout=timeout, cwd="/tmp")
        try:
            d = json.loads(p.stdout)
        except ValueError:
            last = f"exit {p.returncode}: {(p.stderr or p.stdout)[-300:]}"
            log("llm session", what, f"attempt {attempt + 1} failed:", last[:200])
            continue
        so = d.get("structured_output")
        if d.get("is_error") or so is None:
            last = f"{d.get('subtype')}: {str(d.get('result'))[:300]}"
            log("llm session", what, f"attempt {attempt + 1} failed:", last[:200])
            continue
        try:
            return schema.model_validate(so), d
        except Exception as e:  # (schema drift: one retry)
            last = f"validation: {e}"[:300]
    raise RuntimeError(f"LLM session {what}: {last}")


def _image_block(path):
    ext = os.path.splitext(path)[1].lower()
    mt = {".png": "image/png", ".jpg": "image/jpeg", ".jpeg": "image/jpeg", ".webp": "image/webp"}.get(ext, "image/jpeg")
    return {"type": "image", "source": {"type": "base64", "media_type": mt, "data": base64.b64encode(open(path, "rb").read()).decode()}}


def llm_parse(what, system, user, schema, model="claude-haiku-5-5", max_tokens=6000, effort="low", images=None, backend=None):
    """One structured-output call (Pydantic schema) on the run's LLM backend (see llm_backend).
    api: checks the day's $ cap first (with a worst-case estimate of this call), logs tokens and dollars.
    session: claude -p (Opus 5.5) with the same prompts; logged with backend=session, not counted against the cap.
    images: optional list of local image paths the model must look at. Returns the parsed object."""
    if llm_backend(backend) == "session":
        t0 = time.time()
        try:
            out, d = _session_call(what, system, user, schema, images=images)
        except Exception as e:
            ledger({"kind": "llm", "backend": "session", "model": SESSION_MODEL, "what": what, "usd": 0, "ok": False, "error": str(e)[:300]})
            raise
        u = d.get("usage") or {}
        ledger({"kind": "llm", "backend": "session", "model": SESSION_MODEL, "what": what, "input_tokens": u.get("input_tokens"),
                "output_tokens": u.get("output_tokens"), "usd": 0, "usd_session": d.get("total_cost_usd"), "seconds": round(time.time() - t0, 1), "ok": True})
        return out
    import anthropic
    pin, pout = PRICES[model]
    worst = ((len(system) + len(user)) / 3.0 + 1700 * len(images or [])) * pin / 1e6 + max_tokens * pout / 1e6
    spent = llm_spent_today()
    if spent + worst > LLM_DAY_CAP:
        ledger({"kind": "cap", "model": model, "what": what, "spent": round(spent, 4), "worst": round(worst, 4)})
        raise CapHit(f"LLM: {what} could cost ${worst:.3f}; ${spent:.3f} of ${LLM_DAY_CAP:.2f} spent today")
    client = anthropic.Anthropic(api_key=_anthropic_key())
    content = user if not images else [_image_block(p) for p in images] + [{"type": "text", "text": user}]
    r = client.messages.parse(model=model, max_tokens=max_tokens, system=system, output_config={"effort": effort},
                              messages=[{"role": "user", "content": content}], output_format=schema)
    u = r.usage
    usd = u.input_tokens * pin / 1e6 + u.output_tokens * pout / 1e6 + (getattr(u, "cache_read_input_tokens", 0) or 0) * pin * 0.1 / 1e6
    ledger({"kind": "llm", "backend": "api", "model": model, "what": what, "input_tokens": u.input_tokens, "output_tokens": u.output_tokens, "usd": round(usd, 5), "stop": r.stop_reason})
    if r.stop_reason == "refusal" or r.parsed_output is None:
        raise RuntimeError(f"LLM {what}: no output ({r.stop_reason})")
    return r.parsed_output
