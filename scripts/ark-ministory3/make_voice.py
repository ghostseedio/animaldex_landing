#!/usr/bin/env python3
"""ElevenLabs eleven_v3 lines for one story, one call per line (lane C34-MINISTORY3).

  python3 voice/make_voice.py <story.json> [--only 1,3] [--take b]

story.json: {"voice_id", "voice_name", "fallback_voice_id", "seed", "stability"?, "lines": [{"id", "text", "seed"?, "stability"?}]}
MS_ROOT / MS_LANE / MS_CAP: the lane's folder, its name in costs.jsonl and its character cap (default round 3's, 3,000).
Before EVERY call: GET /v1/user/subscription; refuses if the lane's logged total + this line would pass 3,000 characters
or the account has fewer characters left than the line. Each call is logged to costs.jsonl. The key is read from the
environment (source .secrets/elevenlabs.env); it is never printed.
"""
import json, os, sys, time, urllib.request, urllib.error

LANE_CAP = int(os.environ.get("MS_CAP", "3000"))
ROOT = os.environ.get("MS_ROOT", "/Users/lennybeadle/AnimalDex-work/c34-ministory3")
LANE = os.environ.get("MS_LANE", "C34-MINISTORY3")
COSTS = f"{ROOT}/costs.jsonl"
KEY = os.environ["ELEVENLABS_API_KEY"]


def lane_used():
    n = 0
    if os.path.exists(COSTS):
        for line in open(COSTS):
            r = json.loads(line)
            if r.get("model") == "elevenlabs" and r.get("ok") and r.get("lane", LANE) == LANE:
                n += r.get("characters", 0)
    return n


def subscription():
    req = urllib.request.Request("https://api.elevenlabs.io/v1/user/subscription", headers={"xi-api-key": KEY})
    for wait in (2, 5, 10, 20, 40, 0):  # (429: too many requests; back off)
        try:
            d = json.load(urllib.request.urlopen(req))
            return d["character_count"], d["character_limit"], d["tier"]
        except urllib.error.HTTPError as e:
            if e.code != 429 or not wait:
                raise
            time.sleep(wait)


def speak(voice_id, text, seed, out, stability=0.5):
    body = json.dumps({"text": text, "model_id": "eleven_v3", "seed": seed,
                       "voice_settings": {"stability": stability, "similarity_boost": 0.8}}).encode()
    req = urllib.request.Request(f"https://api.elevenlabs.io/v1/text-to-speech/{voice_id}?output_format=mp3_44100_128",
                                 data=body, headers={"xi-api-key": KEY, "Content-Type": "application/json", "Accept": "audio/mpeg"})
    for wait in (3, 8, 20, 45, 0):
        try:
            r = urllib.request.urlopen(req, timeout=120)
            open(out, "wb").write(r.read())
            return True, None
        except urllib.error.HTTPError as e:
            if e.code == 429 and wait:
                time.sleep(wait)
                continue
            return False, f"{e.code} {e.read()[:300].decode(errors='replace')}"


def main():
    story = json.load(open(sys.argv[1]))
    only = None
    if "--only" in sys.argv:
        only = set(sys.argv[sys.argv.index("--only") + 1].split(","))
    take = sys.argv[sys.argv.index("--take") + 1] if "--take" in sys.argv else "a"
    outdir = os.path.join(os.path.dirname(os.path.abspath(sys.argv[1])), story["name"])
    os.makedirs(outdir, exist_ok=True)
    voice = story["voice_id"]
    for line in story["lines"]:
        if only and line["id"] not in only:
            continue
        text = line["text"]
        used, limit, tier = subscription()
        mine = lane_used()
        if mine + len(text) > LANE_CAP:
            sys.exit(f"STOP: lane total {mine} + {len(text)} would pass {LANE_CAP}")
        if limit - used < len(text):
            sys.exit(f"STOP: account has {limit - used} characters left, line needs {len(text)}")
        out = f"{outdir}/{line['id']}-{take}.mp3"
        seed = line.get("seed", story.get("seed", 7))
        stab = line.get("stability", story.get("stability", 0.5))
        ok, err = speak(voice, text, seed, out, stab)
        if not ok and story.get("fallback_voice_id") and voice != story["fallback_voice_id"] and ("voice" in err.lower() or err.startswith("4")):
            print(f"voice {voice} refused ({err[:160]}); falling back to {story['fallback_voice_id']}")
            voice = story["fallback_voice_id"]
            ok, err = speak(voice, text, seed, out, stab)
        used2, _, _ = subscription()
        rec = {"at": time.strftime("%Y-%m-%dT%H:%M:%S%z"), "lane": LANE, "what": f"{story['name']} line {line['id']} take {take}",
               "model": "elevenlabs", "model_id": "eleven_v3", "voice_id": voice, "characters": max(used2 - used, len(text)) if ok else 0,  # (the account counter can lag: never log less than the text)
               "text_length": len(text), "ok": ok, "account_before": used, "account_after": used2, "tier": tier, "usd": 0, "error": err}
        open(COSTS, "a").write(json.dumps(rec) + "\n")
        print(json.dumps({k: rec[k] for k in ("what", "voice_id", "characters", "ok", "account_after", "error")}))
        if not ok:
            sys.exit(1)


main()
