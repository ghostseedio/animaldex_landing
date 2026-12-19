#!/usr/bin/env python3
"""
STORY-DIRECTOR voice adapter (owner 2026-12-19: the voices are being reviewed; keep the TTS behind ONE small adapter so the
provider, the model and the per-line emotion direction can be swapped without touching the director).

The director's cut gives provider-neutral lines: {speaker, text, direction: ["whispers", "smug", ...]} and each speaker's voice
({provider, voiceId, archetype}). An adapter turns them into one take and a timeline:

    timeline.json: {"provider", "model", "duration", "lines": [{"beat", "k", "speaker", "text", "t0", "t1", "words": [{"w","t0","t1"}]}]}
    dialogue.wav : 48 kHz mono, the whole take (the head's silence trimmed)

Providers (STORY_TTS_PROVIDER, default elevenlabs_v3_dialogue):
  elevenlabs_v3_dialogue  ONE Text-to-Dialogue call (eleven_v3, with-timestamps): the direction becomes audio tags
                          ("[whispers] [nervous] text"), every speaker in one acted take (no stitched lines).
Add another provider by writing one function with the same signature and registering it in PROVIDERS.

Spend rule (check-provider-balance-before-bulk-generation): the account's remaining characters are read first; the take
is refused when it would leave less than STORY_TTS_RESERVE characters (default 6000) for the other lanes.

    python3 tts.py <cut.json> <out_dir> [--index 0]
"""
import base64
import json
import os
import ssl
import subprocess
import sys
import urllib.error
import urllib.request

SECRETS = "/Users/lennybeadle/AnimalDex-work/.secrets/elevenlabs.env"
RESERVE = int(os.environ.get("STORY_TTS_RESERVE", "6000"))
HEAD = 0.12
# (python.org builds ship no CA store: the system's bundle)
CTX = ssl.create_default_context(cafile="/etc/ssl/cert.pem") if os.path.exists("/etc/ssl/cert.pem") else ssl.create_default_context()


def _el_key():
    key = os.environ.get("ELEVENLABS_API_KEY")
    if key:
        return key.strip()
    for line in open(SECRETS):
        if line.startswith("ELEVENLABS_API_KEY="):
            return line.split("=", 1)[1].strip().strip('"')
    raise SystemExit("no ElevenLabs key")


def _get(url):
    req = urllib.request.Request(url, headers={"xi-api-key": _el_key()})
    return json.load(urllib.request.urlopen(req, timeout=60, context=CTX))


def _post(url, body, timeout=300, tries=3):
    """A refused call is not charged; a 404/429/5xx is tried again (the dialogue endpoint answered 404 now and then)."""
    import time
    for attempt in range(tries):
        req = urllib.request.Request(url, data=json.dumps(body).encode(), headers={"xi-api-key": _el_key(), "Content-Type": "application/json"})
        try:
            return json.load(urllib.request.urlopen(req, timeout=timeout, context=CTX))
        except urllib.error.HTTPError as e:
            detail = e.read()[:300].decode("utf-8", "replace")
            print(f"tts: HTTP {e.code} (attempt {attempt + 1}): {detail}", file=sys.stderr)
            if e.code not in (404, 429, 500, 502, 503) or attempt == tries - 1:
                raise
            time.sleep(8 * (attempt + 1))


def remaining_characters():
    sub = _get("https://api.elevenlabs.io/v1/user/subscription")
    return int(sub["character_limit"]) - int(sub["character_count"]), sub


def lines_of(cut):
    out = []
    for bi, beat in enumerate(cut["beats"]):
        for line in beat["lines"]:
            out.append({"beat": bi, "speaker": line["speaker"], "text": line["text"].strip(), "direction": line.get("direction", [])})
    for k, line in enumerate(out):
        line["k"] = k
    return out


# ------------------------------------------------------------------ provider: ElevenLabs v3 Text-to-Dialogue

def elevenlabs_v3_dialogue(cut, lines, out_dir):
    voices = {c["key"]: (c.get("voice") or {}).get("voiceId") for c in cut["cast"]}
    inputs = []
    for line in lines:
        vid = voices.get(line["speaker"])
        if not vid:
            raise SystemExit(f"no voice for {line['speaker']}")
        tags = "".join(f"[{d}] " for d in line["direction"][:2])
        inputs.append({"text": f"{tags}{line['text']}", "voice_id": vid})
    chars = sum(len(i["text"]) for i in inputs)
    left, sub = remaining_characters()
    if chars > left - RESERVE:
        raise SystemExit(f"ElevenLabs: the take needs {chars} characters, {left} left, reserve {RESERVE}: not spent")
    seed = int(os.environ.get("STORY_TTS_SEED", "7"))
    d = _post("https://api.elevenlabs.io/v1/text-to-dialogue/with-timestamps?output_format=mp3_44100_128",
              {"inputs": inputs, "model_id": "eleven_v3", "settings": {"stability": 0.0}, "seed": seed})
    mp3 = os.path.join(out_dir, "take.mp3")
    open(mp3, "wb").write(base64.b64decode(d["audio_base64"]))
    json.dump({"segments": d.get("voice_segments", []), "alignment": d.get("alignment") or {}, "chars": chars, "seed": seed,
               "account_before": sub["character_count"]}, open(mp3 + ".json", "w"), indent=1)
    al = d.get("alignment") or {}
    ch, st, en = al.get("characters", []), al.get("character_start_times_seconds", []), al.get("character_end_times_seconds", [])
    segs = sorted(d.get("voice_segments", []), key=lambda x: x["start_time_seconds"])
    timed = []
    for k, line in enumerate(lines):
        mine = [x for x in segs if x.get("dialogue_input_index") == k]
        if not mine:
            raise SystemExit(f"line {k} has no voice segment")
        words, cur, cs, pe, depth = [], "", None, 0.0, 0
        for x in mine:
            for i in range(x["character_start_index"], min(x["character_end_index"], len(ch))):
                c = ch[i]
                if c == "[":
                    depth = 1
                if depth:
                    if c == "]":
                        depth = 0
                    continue
                if c.isspace():
                    if cur:
                        words.append({"w": cur, "t0": round(cs, 3), "t1": round(pe, 3)})
                    cur, cs = "", None
                else:
                    cs = st[i] if cs is None else cs
                    cur += c
                    pe = en[i]
            if cur:
                words.append({"w": cur, "t0": round(cs, 3), "t1": round(pe, 3)})
                cur, cs = "", None
        t0 = min(x["start_time_seconds"] for x in mine)
        t1 = max(x["end_time_seconds"] for x in mine)
        if words:
            t0, t1 = min(t0, words[0]["t0"]), max(t1, words[-1]["t1"])
        timed.append({**line, "t0": round(t0, 3), "t1": round(t1, 3), "words": words})
    return mp3, timed, {"provider": "elevenlabs_v3_dialogue", "model": "eleven_v3", "characters": chars, "seed": seed}


PROVIDERS = {"elevenlabs_v3_dialogue": elevenlabs_v3_dialogue}
TEMPO = float(os.environ.get("STORY_TTS_TEMPO", "1.08"))


def tempo(out_dir, factor=TEMPO):
    """The take a touch quicker, pitch kept (v3's acted reads run ~1.8 words a second); every time scaled to match. Once."""
    tl_path = os.path.join(out_dir, "timeline.json")
    tl = json.load(open(tl_path))
    if tl.get("tempo") or abs(factor - 1) < 0.01:
        return tl
    wav = os.path.join(out_dir, "dialogue.wav")
    tmp = wav + ".tmp.wav"
    subprocess.run(["ffmpeg", "-y", "-v", "error", "-i", wav, "-af", f"atempo={factor:.3f}", "-ar", "48000", "-ac", "1", tmp], check=True)
    os.replace(tmp, wav)
    for l in tl["lines"]:
        l["t0"], l["t1"] = round(l["t0"] / factor, 3), round(l["t1"] / factor, 3)
        for w in l["words"]:
            w["t0"], w["t1"] = round(w["t0"] / factor, 3), round(w["t1"] / factor, 3)
    tl["duration"] = round(tl["duration"] / factor, 3)
    tl["tempo"] = factor
    json.dump(tl, open(tl_path, "w"), indent=1)
    return tl


def synthesize(cut, out_dir, provider=None):
    os.makedirs(out_dir, exist_ok=True)
    provider = provider or os.environ.get("STORY_TTS_PROVIDER", "elevenlabs_v3_dialogue")
    lines = lines_of(cut)
    take, timed, meta = PROVIDERS[provider](cut, lines, out_dir)
    # the head's silence (or breath) trimmed; times shifted to match
    first = min(l["t0"] for l in timed)
    shift = max(0.0, first - HEAD)
    for l in timed:
        l["t0"] = round(l["t0"] - shift, 3)
        l["t1"] = round(l["t1"] - shift, 3)
        for w in l["words"]:
            w["t0"] = round(w["t0"] - shift, 3)
            w["t1"] = round(w["t1"] - shift, 3)
    wav = os.path.join(out_dir, "dialogue.wav")
    subprocess.run(["ffmpeg", "-y", "-v", "error", "-i", take, "-af", f"atrim=start={shift:.3f},asetpts=PTS-STARTPTS,aresample=48000", "-ac", "1", "-ar", "48000", wav], check=True)
    dur = float(subprocess.run(["ffprobe", "-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", wav], capture_output=True, text=True, check=True).stdout)
    timeline = {**meta, "duration": round(dur, 3), "head_trim": round(shift, 3), "lines": timed}
    json.dump(timeline, open(os.path.join(out_dir, "timeline.json"), "w"), indent=1)
    return tempo(out_dir)


if __name__ == "__main__":
    if sys.argv[1] == "--tempo":
        print(json.dumps({"duration": tempo(sys.argv[2])["duration"]}))
        sys.exit(0)
    cut_path, out = sys.argv[1], sys.argv[2]
    idx = int(sys.argv[sys.argv.index("--index") + 1]) if "--index" in sys.argv else 0
    cuts = json.load(open(cut_path))
    cut = cuts[idx] if isinstance(cuts, list) else cuts
    t = synthesize(cut, out)
    print(json.dumps({"provider": t["provider"], "duration": t["duration"], "lines": len(t["lines"]), "characters": t.get("characters")}))
