#!/usr/bin/env python3
"""
STORY-DIRECTOR voice adapter (owner 2026-12-19: the voices are being reviewed; keep the TTS behind ONE small adapter so the
provider, the model and the per-line emotion direction can be swapped without touching the director).

The director's cut gives provider-neutral lines: {speaker, text, direction: ["whispers", "smug", ...]} and each speaker's voice
({provider, voiceId, archetype}). An adapter turns them into one take and a timeline:

    timeline.json: {"provider", "model", "duration", "lines": [{"beat", "k", "speaker", "text", "t0", "t1", "words": [{"w","t0","t1"}]}]}
    dialogue.wav : 48 kHz mono, the whole take (the head's silence trimmed)

Providers (STORY_TTS_PROVIDER, default elevenlabs_lines on eleven_v4: the owner, 12-19, "much better ... its fillers and little smirks"):
  gemini_tts              one Gemini TTS call a line (gemini-2.5-flash-preview-tts, structured direction prompt)
  elevenlabs_lines        one ElevenLabs call a line (STORY_EL_MODEL, default eleven_v4), neighbouring lines as context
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
import shutil
import ssl
import subprocess
import sys
import urllib.error
import urllib.request

SECRETS = "/Users/lennybeadle/AnimalDex-work/.secrets/elevenlabs.env"
RESERVE = int(os.environ.get("STORY_TTS_RESERVE", "6000"))
HEAD = 0.12
# eleven_v3 stability: 0.0 Creative (wild), 0.5 Natural (owner 12-19: the Creative reads sounded performed and hard to follow)
STABILITY = float(os.environ.get("STORY_TTS_STABILITY", "0.5"))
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
    """Every line in story order: {beat, k, speaker (a cast key or 'narrator'), text, direction}."""
    out = []
    for bi, beat in enumerate(cut["beats"]):
        for line in beat["lines"]:
            # (pause: seconds after the line before, as the scene times it: a quick comeback 0.1, a beat of silence 1.2,
            # an interruption below 0; absent: the scene's own)
            out.append({"beat": bi, "speaker": line["speaker"], "text": line["text"].strip(), "direction": line.get("direction", []), **({"pause": line["pause"]} if "pause" in line else {})})
    for k, line in enumerate(out):
        line["k"] = k
    return out


# ------------------------------------------------------------------ casting (owner 2026-12-19: "the voices don't sound natural")
# The chat's archetype voices were designed for one-to-one chat; a story needs natural CONVERSATIONAL actors with distinct ages
# and timbres. Each archetype has a pool of the account's premade conversational voices (no new service, no new account);
# every speaker gets a different voice, the cast's genders balanced where the pool allows. A cut may name one explicitly
# (cast[].voice.cast = voice id), which wins.
V = {
    "roger": ("CwhRBWXzGAHq8TQ4Fs17", "m"), "bill": ("pqHfZKP75CvOlQylNhV4", "m"), "oldsoft": ("RiOWnMkFrk6Db0x6mnsy", "m"),
    "chris": ("iP95p4xoKVk53GoZ742B", "m"), "will": ("bIHbv24MWmeRgasZH58o", "m"), "eric": ("cjVigY5qzO86Huf0OWal", "m"),
    "brian": ("nPczCjzI2devNBz1zQrb", "m"), "charlie": ("IKne3meq5aSn9XLyUdCD", "m"), "liam": ("TX3LPaxmHKxFdv7VOQHJ", "m"),
    "george": ("JBFqnCBsd6RMkjVDRZzb", "m"), "laz": ("V9nqzC5CH3k65H4HrO1D", "m"), "adam": ("pNInz6obpgDQGcFmaJgB", "m"),
    "jessica": ("cgSgspJ2msm6clMCkdW9", "f"), "callie": ("7YaUDeaStRuoYg3FKsmU", "f"), "laura": ("FGY2WhTYpPnrIDTdsKH5", "f"),
    "alice": ("Xb7hH8MSUJpSbSDYk0k2", "f"), "bella": ("hpp4J3VqNfWAUOO0d1Us", "f"), "sarah": ("EXAVITQu4vr4xnSDxMaL", "f"),
    "matilda": ("XrExE9yKIg1WjnnlVkGX", "f"), "lily": ("pFZP5JQG7iQjIQuC4Bku", "f"), "river": ("SAz9YHcvj6GT2YYXdXww", "n"),
}
POOLS = {
    "ancient_reptile": ["roger", "bill", "oldsoft"], "serpent": ["eric", "lily", "roger"], "apex_big_cat": ["brian", "adam", "laz"],
    "bear": ["laz", "brian", "roger"], "raptor": ["adam", "eric", "liam"], "swift_hunter": ["liam", "charlie", "callie"],
    "waterbird": ["alice", "chris", "bella"], "songbird": ["jessica", "callie", "will"], "small_forager": ["laura", "callie", "will"],
    "tiny_worker": ["laura", "callie", "liam"], "trickster": ["charlie", "will", "laura"], "quirky_amphibian": ["will", "charlie", "jessica"],
    "hooved_grazer": ["will", "chris", "sarah"], "gentle_giant": ["matilda", "river", "george"], "great_ape": ["george", "chris", "matilda"],
    "pack_canine": ["chris", "eric", "sarah"], "cool_cat": ["alice", "eric", "lily"], "cool_shark": ["eric", "brian", "alice"],
    "night_owl": ["lily", "river", "george"], "ocean_giant": ["bill", "brian", "george"], "ocean_glider": ["river", "bella", "sarah"],
    "playful_marine": ["callie", "jessica", "liam"], "delicate_flutter": ["sarah", "callie", "lily"], "sleepy": ["river", "will", "bella"],
}


def cast_voices(cut):
    """{speaker key: voice id}: explicit first, else the archetype's pool, a different voice each, genders balanced."""
    used, genders, out = set(), {"m": 0, "f": 0, "n": 0}, {}
    for c in cut["cast"]:
        v = c.get("voice") or {}
        if v.get("cast"):
            out[c["key"]] = v["cast"]
            used.add(v["cast"])
    for c in cut["cast"]:
        if c["key"] in out:
            continue
        v = c.get("voice") or {}
        pool = [n for n in POOLS.get(v.get("archetype") or "", []) if V[n][0] not in used]
        if not pool:
            pool = [n for n in V if V[n][0] not in used]
        least = min(genders[V[n][1]] for n in pool)
        pick = next(n for n in pool if genders[V[n][1]] == least) if os.environ.get("STORY_TTS_BALANCE", "1") == "1" else pool[0]
        out[c["key"]] = V[pick][0]
        used.add(V[pick][0])
        genders[V[pick][1]] += 1
    return out


# ------------------------------------------------------------------ provider: ElevenLabs v3 Text-to-Dialogue

def elevenlabs_v3_dialogue(cut, lines, out_dir):
    voices = cast_voices(cut) if os.environ.get("STORY_TTS_CAST", "natural") == "natural" else {c["key"]: (c.get("voice") or {}).get("voiceId") for c in cut["cast"]}
    inputs = []
    for line in lines:
        vid = voices.get(line["speaker"])
        if not vid:
            raise SystemExit(f"no voice for {line['speaker']}")
        # (one light tag at most: stacked tags made the reads sound performed)
        tags = "".join(f"[{d}] " for d in line["direction"][:1])
        inputs.append({"text": f"{tags}{line['text']}", "voice_id": vid})
    chars = sum(len(i["text"]) for i in inputs)
    left, sub = remaining_characters()
    if chars > left - RESERVE:
        raise SystemExit(f"ElevenLabs: the take needs {chars} characters, {left} left, reserve {RESERVE}: not spent")
    seed = int(os.environ.get("STORY_TTS_SEED", "7"))
    d = _post("https://api.elevenlabs.io/v1/text-to-dialogue/with-timestamps?output_format=mp3_44100_128",
              {"inputs": inputs, "model_id": "eleven_v3", "settings": {"stability": STABILITY}, "seed": seed})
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
    return mp3, timed, {"provider": "elevenlabs_v3_dialogue", "model": "eleven_v3", "characters": chars, "seed": seed, "stability": STABILITY, "voices": voices}


# ------------------------------------------------------------------ provider: Google Gemini TTS (owner 12-19: "do Gemini first")
# One call per line (a speaker each, the line's direction in plain words), the account's existing GEMINI_API_KEY (prepaid and
# shared with production: a hard cap of calls a take, stop on the first refusal). 24 kHz PCM back; the line's words are spread
# over its spoken span by their length (Gemini returns no word times). Cost: ~$0.01 a clip.
# (gemini-3.8-flash-tts reads any direction aloud, tags too; 2.5 Flash TTS takes Google's structured prompt and speaks only
# the transcript: tested 2026-12-19, transcribed back)
GEMINI_MODEL = os.environ.get("STORY_GEMINI_TTS_MODEL", "gemini-2.5-flash-preview-tts")
GEMINI_MAX_CALLS = 14
# Prebuilt voices by archetype (distinct per speaker, as the ElevenLabs pools): name -> gender.
GV = {"Umbriel": "m", "Algenib": "m", "Charon": "m", "Achird": "m", "Iapetus": "m", "Orus": "m", "Puck": "m", "Fenrir": "m",
      "Sadaltager": "m", "Schedar": "m", "Zubenelgenubi": "m", "Alnilam": "m", "Enceladus": "m", "Algieba": "m", "Rasalgethi": "m", "Sadachbia": "m",
      "Laomedeia": "f", "Kore": "f", "Leda": "f", "Aoede": "f", "Despina": "f", "Sulafat": "f", "Callirrhoe": "f", "Autonoe": "f",
      "Erinome": "f", "Achernar": "f", "Gacrux": "f", "Pulcherrima": "f", "Vindemiatrix": "f"}
GPOOLS = {"ancient_reptile": ["Algenib", "Gacrux", "Charon"], "serpent": ["Algieba", "Despina"], "apex_big_cat": ["Alnilam", "Orus"],
          "bear": ["Algenib", "Schedar"], "raptor": ["Orus", "Kore"], "swift_hunter": ["Fenrir", "Erinome"], "waterbird": ["Umbriel", "Aoede", "Despina"],
          "songbird": ["Laomedeia", "Leda", "Puck"], "small_forager": ["Leda", "Puck", "Autonoe"], "tiny_worker": ["Autonoe", "Puck"],
          "trickster": ["Puck", "Sadachbia", "Laomedeia"], "quirky_amphibian": ["Zubenelgenubi", "Puck"], "hooved_grazer": ["Achird", "Callirrhoe"],
          "gentle_giant": ["Sulafat", "Iapetus"], "great_ape": ["Sadaltager", "Sulafat"], "pack_canine": ["Achird", "Kore"], "cool_cat": ["Despina", "Algieba"],
          "cool_shark": ["Algieba", "Kore"], "night_owl": ["Achernar", "Enceladus"], "ocean_giant": ["Charon", "Gacrux"], "ocean_glider": ["Aoede", "Vindemiatrix"],
          "playful_marine": ["Laomedeia", "Puck"], "delicate_flutter": ["Achernar", "Leda"], "sleepy": ["Enceladus", "Vindemiatrix"]}
NARRATOR_GEMINI = "Charon"


def gemini_cast(cut):
    used, genders, out = set(), {"m": 0, "f": 0}, {}
    for c in cut["cast"]:
        v = c.get("voice") or {}
        if v.get("gemini"):
            out[c["key"]] = v["gemini"]
            used.add(v["gemini"])
    for c in cut["cast"]:
        if c["key"] in out:
            continue
        pool = [n for n in GPOOLS.get((c.get("voice") or {}).get("archetype") or "", []) if n not in used] or [n for n in GV if n not in used]
        least = min(genders[GV[n]] for n in pool)
        pick = next(n for n in pool if genders[GV[n]] == least)
        out[c["key"]] = pick
        used.add(pick)
        genders[GV[pick]] += 1
    out["narrator"] = NARRATOR_GEMINI if NARRATOR_GEMINI not in used else next(n for n in ("Iapetus", "Sadaltager", "Schedar") if n not in used)
    return out


def _gemini_key():
    key = os.environ.get("GEMINI_API_KEY")
    if not key:
        for line in open("/Users/lennybeadle/AnimalDex-landing/.env"):
            if line.startswith("GEMINI_API_KEY="):
                key = line.split("=", 1)[1].strip().strip('"')
    if not key:
        raise SystemExit("no GEMINI_API_KEY")
    return key


ZONE_PLACE = {"river_lake": "a river", "wetland": "a swamp", "grassland": "open grassland", "woodland": "a wood", "rainforest": "a jungle",
              "desert": "a desert", "mountains": "the mountains", "polar": "the snow", "seashore": "a beach", "farm_garden": "a meadow"}


def _gemini_prompt(cut, line):
    """Google's structured TTS prompt (profile, scene, director's notes, transcript): only the transcript is spoken."""
    if line["speaker"] == "narrator":
        name, who = "Narrator", "A warm, calm nature-documentary narrator."
    else:
        c = next(x for x in cut["cast"] if x["key"] == line["speaker"])
        name, who = c["name"], (c.get("performance") or f"A {c['name'].lower()}.")
    beat = cut["beats"][line["beat"]]
    mood = line["direction"][0] if line.get("direction") else "natural"
    return (f"# AUDIO PROFILE: {name}\n{who[0].upper() + who[1:]}\n\n"
            f"## THE SCENE: {ZONE_PLACE.get(cut.get('zone') or '', 'the wild')}\n{beat.get('whatHappens', '')}\n\n"
            f"### DIRECTOR'S NOTES\nStyle: {mood}, natural and conversational, like a real actor in a film scene. Unforced.\n"
            f"Pace: natural, with the pauses a real person takes.\n\n#### TRANSCRIPT\n{line['text']}")


def gemini_tts(cut, lines, out_dir):
    import base64 as b64
    if len(lines) > GEMINI_MAX_CALLS:
        raise SystemExit(f"Gemini: {len(lines)} lines over the cap of {GEMINI_MAX_CALLS}")
    out_dir = os.path.abspath(out_dir)
    voices = gemini_cast(cut)
    key = _gemini_key()
    url = f"https://generativelanguage.googleapis.com/v1beta/models/{GEMINI_MODEL}:generateContent"
    parts = []
    for line in lines:
        wav = os.path.join(out_dir, f"line-{line['k']:02d}.wav")
        if os.path.exists(wav) and os.path.exists(wav + ".json") and json.load(open(wav + ".json")).get("voice") == voices[line["speaker"]] and json.load(open(wav + ".json")).get("text") == line["text"]:
            parts.append((line, wav, {}))
            continue
        body = {"contents": [{"parts": [{"text": _gemini_prompt(cut, line)}]}],
                "generationConfig": {"responseModalities": ["AUDIO"], "speechConfig": {"voiceConfig": {"prebuiltVoiceConfig": {"voiceName": voices[line["speaker"]]}}}}}
        req = urllib.request.Request(url, data=json.dumps(body).encode(), headers={"x-goog-api-key": key, "Content-Type": "application/json"})
        try:
            d = json.load(urllib.request.urlopen(req, timeout=120, context=CTX))
        except urllib.error.HTTPError as e:
            raise SystemExit(f"Gemini TTS refused (HTTP {e.code}): {e.read()[:300].decode('utf-8', 'replace')} - stopped, nothing more spent")
        inline = next(p["inlineData"] for p in d["candidates"][0]["content"]["parts"] if "inlineData" in p)
        raw = os.path.join(out_dir, f"line-{line['k']:02d}.pcm")
        open(raw, "wb").write(b64.b64decode(inline["data"]))
        wav = os.path.join(out_dir, f"line-{line['k']:02d}.wav")
        rate = int((inline.get("mimeType", "").split("rate=") + ["24000"])[1].split(";")[0] or 24000)
        # (its leading and trailing silence trimmed, 48 kHz)
        subprocess.run(["ffmpeg", "-y", "-v", "error", "-f", "s16le", "-ar", str(rate), "-ac", "1", "-i", raw, "-af",
                        "silenceremove=start_periods=1:start_threshold=-45dB,areverse,silenceremove=start_periods=1:start_threshold=-45dB,areverse,aresample=48000",
                        "-ac", "1", wav], check=True)
        os.remove(raw)
        usage = d.get("usageMetadata", {})
        json.dump({"voice": voices[line["speaker"]], "text": line["text"], "usage": usage}, open(wav + ".json", "w"))
        parts.append((line, wav, usage))
    # one take: the lines back to back with a short gap (the shot plan spaces them as the scene needs)
    gap = 0.35
    listing = os.path.join(out_dir, "concat.txt")
    sil = os.path.join(out_dir, "gap.wav")
    subprocess.run(["ffmpeg", "-y", "-v", "error", "-f", "lavfi", "-i", f"anullsrc=r=48000:cl=mono", "-t", str(gap), sil], check=True)
    with open(listing, "w") as f:
        for _, wav, _ in parts:
            f.write(f"file '{wav}'\nfile '{sil}'\n")
    take = os.path.join(out_dir, "take.wav")
    subprocess.run(["ffmpeg", "-y", "-v", "error", "-f", "concat", "-safe", "0", "-i", listing, "-ac", "1", "-ar", "48000", take], check=True)
    timed, t = [], 0.0
    tokens = 0
    for line, wav, usage in parts:
        dur = float(subprocess.run(["ffprobe", "-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", wav], capture_output=True, text=True, check=True).stdout)
        words = line["text"].split()
        total = sum(len(w) + 1 for w in words) or 1
        acc, ws = 0, []
        for w in words:
            w0 = t + dur * acc / total
            acc += len(w) + 1
            ws.append({"w": w, "t0": round(w0, 3), "t1": round(t + dur * acc / total, 3)})
        timed.append({**line, "t0": round(t, 3), "t1": round(t + dur, 3), "words": ws})
        t += dur + gap
        tokens += int(usage.get("candidatesTokenCount", 0)) + int(usage.get("promptTokenCount", 0))
    return take, timed, {"provider": "gemini_tts", "model": GEMINI_MODEL, "voices": voices, "tokens": tokens, "characters": sum(len(l["text"]) for l in lines)}


# ------------------------------------------------------------------ provider: ElevenLabs per line (v4 / v4 Turbo / any model)
# One text-to-speech call a line on the cast's natural voices, the neighbouring lines given as context (previous_text /
# next_text) so the reads join up; the line's direction as one plain-word tag where the model takes tags (v3/v4), none else.
EL_MODEL = os.environ.get("STORY_EL_MODEL", "eleven_v4")


def _aligned_words(align_file, words, t, dur):
    """Each word's time in the take from the call's character timings (the audio tag's characters skipped; the head's
    trimmed silence taken off: the first spoken character is the trimmed file's start). None when there are no timings
    or they do not match the words."""
    if not os.path.exists(align_file):
        return None
    try:
        a = json.load(open(align_file))
        al = a["alignment"]
        ch, st, en = al["characters"], al["character_start_times_seconds"], al["character_end_times_seconds"]
        skip = len(a.get("tag") or "")
        out, cur, cs, pe = [], "", None, 0.0
        for i in range(skip, len(ch)):
            c = ch[i]
            if c.isspace():
                if cur:
                    out.append((cur, cs, pe))
                cur, cs = "", None
            else:
                cs = st[i] if cs is None else cs
                cur += c
                pe = en[i]
        if cur:
            out.append((cur, cs, pe))
        if len(out) != len(words) or not out:
            return None
        head = out[0][1]
        ws = []
        for w, (_, a0, a1) in zip(words, out):
            w0 = min(max(a0 - head, 0.0), dur)
            w1 = min(max(a1 - head, w0 + 0.02), dur)
            ws.append({"w": w, "t0": round(t + w0, 3), "t1": round(t + w1, 3)})
        return ws
    except (KeyError, ValueError, TypeError):
        return None


def elevenlabs_lines(cut, lines, out_dir):
    import base64 as b64
    out_dir = os.path.abspath(out_dir)
    voices = cast_voices(cut)
    voices.setdefault("narrator", V["george"][0])
    chars = sum(len(l["text"]) for l in lines)
    left, sub = remaining_characters()
    if chars > left - RESERVE:
        raise SystemExit(f"ElevenLabs: {chars} characters needed, {left} left, reserve {RESERVE}: not spent")
    os.makedirs(out_dir, exist_ok=True)
    tagged = EL_MODEL.startswith("eleven_v3") or EL_MODEL.startswith("eleven_v4")
    parts = []
    # (STORY_TTS_REUSE=<an earlier voice dir>: a line already voiced there, same speaker, words and direction, is reused,
    # so a trimmed or partly rewritten script re-voices only what changed)
    reuse = {}
    rdir = os.environ.get("STORY_TTS_REUSE")
    if rdir and os.path.exists(os.path.join(rdir, "timeline.json")):
        for old in json.load(open(os.path.join(rdir, "timeline.json")))["lines"]:
            src = os.path.join(rdir, f"line-{old['k']:02d}.mp3")
            if os.path.exists(src):
                reuse[(old["speaker"], old["text"], tuple(old.get("direction", [])[:1]))] = src
    for i, line in enumerate(lines):
        wav = os.path.join(out_dir, f"line-{line['k']:02d}.wav")
        tag = f"[{line['direction'][0]}] " if tagged and line.get("direction") else ""
        hit = reuse.get((line["speaker"], line["text"], tuple(line.get("direction", [])[:1])))
        if hit:
            mp3 = wav.replace(".wav", ".mp3")
            shutil.copyfile(hit, mp3)
            # (its word timings too, so a reused line's captions stay word-timed)
            if os.path.exists(hit + ".align.json"):
                shutil.copyfile(hit + ".align.json", mp3 + ".align.json")
            subprocess.run(["ffmpeg", "-y", "-v", "error", "-i", mp3, "-af",
                            "silenceremove=start_periods=1:start_threshold=-45dB,areverse,silenceremove=start_periods=1:start_threshold=-45dB,areverse,aresample=48000",
                            "-ac", "1", wav], check=True)
            parts.append((line, wav))
            continue
        body = {"text": tag + line["text"], "model_id": EL_MODEL,
                "previous_text": lines[i - 1]["text"] if i else None, "next_text": lines[i + 1]["text"] if i + 1 < len(lines) else None}
        d = _post(f"https://api.elevenlabs.io/v1/text-to-speech/{voices[line['speaker']]}/with-timestamps?output_format=mp3_44100_128", body)
        mp3 = wav.replace(".wav", ".mp3")
        open(mp3, "wb").write(b64.b64decode(d["audio_base64"]))
        # (the call's own character timings, kept for word-timed captions: AUTO-STORY's caption sync)
        if d.get("alignment"):
            json.dump({"tag": tag, "alignment": d["alignment"]}, open(mp3 + ".align.json", "w"))
        subprocess.run(["ffmpeg", "-y", "-v", "error", "-i", mp3, "-af",
                        "silenceremove=start_periods=1:start_threshold=-45dB,areverse,silenceremove=start_periods=1:start_threshold=-45dB,areverse,aresample=48000",
                        "-ac", "1", wav], check=True)
        parts.append((line, wav))
    gap = 0.35
    sil = os.path.join(out_dir, "gap.wav")
    subprocess.run(["ffmpeg", "-y", "-v", "error", "-f", "lavfi", "-i", "anullsrc=r=48000:cl=mono", "-t", str(gap), sil], check=True)
    listing = os.path.join(out_dir, "concat.txt")
    with open(listing, "w") as f:
        for _, wav in parts:
            f.write(f"file '{wav}'\nfile '{sil}'\n")
    take = os.path.join(out_dir, "take.wav")
    subprocess.run(["ffmpeg", "-y", "-v", "error", "-f", "concat", "-safe", "0", "-i", listing, "-ac", "1", "-ar", "48000", take], check=True)
    timed, t = [], 0.0
    for line, wav in parts:
        dur = float(subprocess.run(["ffprobe", "-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", wav], capture_output=True, text=True, check=True).stdout)
        words = line["text"].split()
        ws = _aligned_words(wav.replace(".wav", ".mp3") + ".align.json", words, t, dur)
        aligned = ws is not None
        if ws is None:
            # (no timings from the call (a reused take): spread by the words' lengths)
            total = sum(len(w) + 1 for w in words) or 1
            acc, ws = 0, []
            for w in words:
                w0 = t + dur * acc / total
                acc += len(w) + 1
                ws.append({"w": w, "t0": round(w0, 3), "t1": round(t + dur * acc / total, 3)})
        timed.append({**line, "t0": round(t, 3), "t1": round(t + dur, 3), "words": ws, "aligned": aligned})
        t += dur + gap
    return take, timed, {"provider": "elevenlabs_lines", "model": EL_MODEL, "voices": voices, "characters": chars}


PROVIDERS = {"elevenlabs_v3_dialogue": elevenlabs_v3_dialogue, "gemini_tts": gemini_tts, "elevenlabs_lines": elevenlabs_lines}
TEMPO = float(os.environ.get("STORY_TTS_TEMPO", "1.0"))  # (owner 12-19: natural pace; 1.08 sounded hurried)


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
    provider = provider or os.environ.get("STORY_TTS_PROVIDER", "elevenlabs_lines")  # (owner 12-19: "ElevenLabs v4 is much better"; Gemini: gemini_tts)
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
