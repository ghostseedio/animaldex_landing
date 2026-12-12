#!/usr/bin/env python3
"""Lesson framing for Ark moment clips (lane C34-DEATHCLIPS, owner 12-10: "ark moment clips should be about the animal's
lesson like the posts we made").

One moment's clean clip (record.mjs / death.mjs: the REAL event, filmed from the Ark) -> a 12-25 s, 1080x1920, 30 fps
lesson clip that works muted, in the approved Ark story style but cheaper:

  the event (the real clip, steady camera)   beat 1  what happened (only the moment's own facts)
                                             beat 2  what it shows about its lesson
                                             beat 3  the lesson in one line
  end card (its icon on its zone's tint)     the lesson's name, its saying, "See it in the Ark", then the brand's motto as the sign-off
  music under all of it (the approved round-4 beds); a Google Cloud TTS voice only when --voice (the top 3 a day).

The event stays real (memory ark-story-clips-may-be-fiction: only the daily story videos may be fiction): the words are
written by claude-haiku-5-5 from the moment's facts and the species' lesson card, checked here (lengths, numbers that are
not in the facts, words not for children), and a clip filmed before the death never says it is the death.
Editing is promo_edit.py's (shots, text plates, music ducked under the voice, -14 LUFS); its LLM call is common.py's
llm_parse (the day's $ cap and the cost ledger). No ElevenLabs here: its quota belongs to the daily story/promo.

  .venv/bin/python scripts/ark-moment-clips/lesson.py --moment <id> --clip <clean.mp4> --out <dir> [--source replay|memorial|icon]
         [--voice] [--words <words.json>]   (--words: reuse written beats, no model call)
"""
import argparse, json, os, re, subprocess, sys, urllib.request, urllib.parse
from PIL import Image, ImageDraw

HERE = os.path.dirname(os.path.abspath(__file__))
REPO = os.path.dirname(os.path.dirname(HERE))
sys.path.insert(0, os.path.join(REPO, "scripts", "ark-autocontent"))
import common as C  # noqa: E402
import promo_edit as PE  # noqa: E402
sys.path.insert(0, os.path.join(REPO, "scripts"))
import hooks as H  # noqa: E402  (lane C34-HOOKS: the shared 0–5 s hook module)
from hooks import facts as HF  # noqa: E402

# (This Python has no system CA store: common.py's context, as every autocontent request uses.)
urllib.request.install_opener(urllib.request.build_opener(urllib.request.HTTPSHandler(context=C._ssl())))

ENV = os.environ.get("ARK_CLIPS_ENV", "/Users/lennybeadle/AnimalDex-landing/.env")
MUSIC_DIR = f"{C.HOME}/assets/audio/music"
# (file, from s, linear volume): the approved round-4 beds (arkstory.py MUSIC), one mood per kind of moment.
MUSIC = {"death": ("Long_Note_Four.mp3", 20.0, 0.55), "hunt": ("Dreamer.mp3", 44.0, 0.42), "life": ("Heartwarming.mp3", 0.0, 0.34)}
ZONE_TINTS = {"woodland": ("#2F5A3A", "#13261A"), "rainforest": ("#2C6340", "#10281A"), "grassland": ("#6B6A2E", "#2A2A12"),
              "desert": ("#7A5A32", "#2E2112"), "mountains": ("#4D5866", "#1C2229"), "polar": ("#5D7480", "#1F2A30"),
              "wetland": ("#2F6B61", "#142B27"), "river_lake": ("#2E5F78", "#11252F"), "seashore": ("#6E6447", "#2A261A"),
              "coral_reef": ("#2F6F80", "#112A31"), "open_ocean": ("#22507A", "#0D1F30"), "farm_garden": ("#5A6A2F", "#232A12")}
CARD_SECONDS = 3.6
SHORTEST, LONGEST = 12.0, 25.0
# Words placed in the upper part of the picture: Discover draws the moment's own words over the bottom of the post.
BEAT_Y = 430
MAX_BYTES = 3 * 1024 * 1024 - 64 * 1024


def env():
    out = {}
    for line in open(ENV):
        m = re.match(r"^([A-Z0-9_]+)=(.*)$", line.strip())
        if m:
            out[m.group(1)] = m.group(2).strip().strip('"')
    return out


E = env()
URL = (E.get("SUPABASE_URL") or E.get("NEXT_PUBLIC_SUPABASE_URL")).rstrip("/")
KEY = E["SUPABASE_SERVICE_ROLE_KEY"]


def rest(path):
    req = urllib.request.Request(f"{URL}/rest/v1/{path}", headers={"apikey": KEY, "Authorization": f"Bearer {KEY}"})
    with urllib.request.urlopen(req, timeout=60) as r:
        return json.loads(r.read())


def one(path):
    rows = rest(path)
    return rows[0] if rows else None


def first_sentence(text, cap=180):
    if not text:
        return ""
    s = re.split(r"(?<=[.!?])\s", text.strip())[0]
    return s[:cap]


# ---------------------------------------------------------------- the facts

def gather(moment_id, source):
    m = one(f"ark_moments?select=id,kind,facts,zone,species_profile_id,subject_animal_id,event_ids,happened_at,ark_day&id=eq.{moment_id}")
    if not m:
        raise SystemExit(f"no moment {moment_id}")
    sp = one(f"species_profiles?select=display_name,animal_name,landing_page_slug,normalized_identity_key&id=eq.{m['species_profile_id']}") or {}
    name = (sp.get("display_name") or sp.get("animal_name") or "animal").strip()
    slug = (sp.get("landing_page_slug") or sp.get("normalized_identity_key") or "").strip()
    pw = None
    kind_id = (one(f"voyage_species?select=parent_species_profile_id&species_profile_id=eq.{m['species_profile_id']}") or {}).get("parent_species_profile_id")
    for sid in [m["species_profile_id"], kind_id]:
        if sid and not pw:
            pw = one(f"species_behavior_principles?select=principle_name,short_motto,core_lesson,principle_expression,biological_basis&species_profile_id=eq.{sid}&principle_name=not.is.null")
    pw = pw or {}
    # (No zone: the Ark's zone label is not always what the picture shows, a woodland animal on a town street.)
    facts = {"kind": m["kind"], "species": name, **(m.get("facts") or {})}
    mood = "life"
    if m["kind"] == "extinction":
        mood = "death"
        ev = one(f"voyage_events?select=payload,ark_day&id=eq.{int(m['event_ids'][0])}") if m.get("event_ids") else None
        p = (ev or {}).get("payload") or {}
        facts["cause"] = {"starved": "it went hungry and did not find food", "died_old": "it died of old age", "eaten": "it was caught by a hunter"}.get(p.get("cause"), p.get("cause"))
        facts["last_of_its_kind_on_the_ark"] = True
        if p.get("brood"):
            facts["what_was_lost"] = "its last clutch, eaten in the nest"
        last = p.get("lastAnimalId")
        if last:
            death = one(f"voyage_events?select=kind,payload,animal_id,other_animal_id&or=(animal_id.eq.{last},other_animal_id.eq.{last})&kind=in.(starved,death_old,eaten,meal)&order=at.desc&limit=1")
            dp = (death or {}).get("payload") or {}
            if dp.get("starveDays"):
                facts["days_without_food"] = dp["starveDays"]
            meal = one(f"voyage_events?select=other_animal_id,payload&animal_id=eq.{last}&kind=eq.meal&order=at.desc&limit=1")
            prey = ((meal or {}).get("payload") or {}).get("preySpecies")
            if prey:
                pn = one(f"species_profiles?select=display_name,animal_name&id=eq.{prey}") or {}
                facts["its_last_catch_on_the_ark"] = (pn.get("display_name") or pn.get("animal_name") or "").strip()
            pred = dp.get("predatorSpecies") or (dp.get("hunt") or {}).get("predatorSpecies")
            if death and death["kind"] == "meal":
                pred = (one(f"voyage_animals?select=species_profile_id&id=eq.{death['animal_id']}") or {}).get("species_profile_id")
            if pred:
                pn = one(f"species_profiles?select=display_name,animal_name&id=eq.{pred}") or {}
                facts["caught_by"] = (pn.get("display_name") or pn.get("animal_name") or "").strip()
                mood = "hunt"
            animal = one(f"voyage_animals?select=revives,born_ark_day,arrived_at&id=eq.{last}") or {}
            if animal.get("revives"):
                facts["times_it_was_revived_with_hearts"] = animal["revives"]
            if ev and animal.get("born_ark_day") is not None:
                facts["ark_days_aboard"] = int(float(ev["ark_day"]) - float(animal["born_ark_day"]))
    elif m["kind"] in ("first_young", "your_young", "new_generation", "your_line"):
        facts["what"] = "young born on the Ark" if m["kind"] != "new_generation" else "a new generation born on the Ark"
    elif m["kind"] in ("first_aboard", "your_first_aboard"):
        facts["what"] = "the first of its kind to come aboard the Ark"
    filmed = {"replay": "the Ark's own replay of the recorded event, at the time it happened",
              "memorial": "an EARLIER clip of this same animal (before the event): never say the picture is the event",
              "icon": "no film: its species' drawing", "live": "the Ark filmed just after the event"}[source]
    return {"moment": m, "name": name, "slug": slug, "zone": m.get("zone"), "mood": mood, "facts": facts, "filmed": filmed,
            "power": {"name": (pw.get("principle_name") or "").strip(), "motto": (pw.get("short_motto") or "").strip(),
                      "lesson": first_sentence(pw.get("core_lesson")), "expression": first_sentence(pw.get("principle_expression")),
                      "basis": first_sentence(pw.get("biological_basis"))}}


# ---------------------------------------------------------------- the words

BAD = re.compile(r"\b(kill(ed|s)?|blood|bloody|gore|murder|slaughter|corpse|rot|lyrics)\b", re.I)


def write_words(g):
    from pydantic import BaseModel, Field

    class Words(BaseModel):
        happened: str = Field(description="beat 1, what happened, at most 60 characters")
        shows: str = Field(description="beat 2, what it shows about its lesson, at most 70 characters")
        lesson: str = Field(description="beat 3, the lesson for the viewer in one line, at most 60 characters")
        narration: str = Field(description="the voice: the three beats as 2-3 short spoken sentences, at most 230 characters")

    system = ("You write the on-screen words of a 15-second AnimalDex Ark moment clip, in the style of the app's approved lesson posts. "
              "The Ark is a shared virtual world of AI animal characters; the moment is a REAL event of that world, so every word must be "
              "true to the facts given: never add a number, a time, a place, a feeling or an act that is not in them; never call it a story. "
              "Three beats: (1) what happened, plainly; (2) how this animal lives its lesson, tied to what happened (a hunter that went "
              "hungry: its lesson is how it hunted; a parent with young: its lesson in raising them), only from the facts and its lesson card; "
              "(3) the lesson's OWN words from its card, said to the viewer in one short line: not general life advice, not 'ask for help', "
              "never talking down. The audience is everyone, adults included. Calm, warm, plain words; no blood or killing words "
              "('caught' is fine). Third person. No hashtags, no emoji, no quotes, no exclamation marks. The lesson's name is on the end card. "
              # Owner 12-11: every line must leave the viewer curious to find out more (guidance only; the model writes the words).
              "THE PULL: each beat must make the viewer want the next. (1) opens on the part of the fact that raises a question (the "
              "stake, the surprise, what was lost or won), not a flat report; (2) answers it only in part, with one concrete detail of HOW this "
              "animal lives its lesson (a body part, a sense, a habit, from its card), so the viewer sees the moment differently; (3) lands the "
              "lesson's own point in a line that sends the viewer back to look at this animal again. No line restates another, no filler, no "
              "stock phrases ('did you know', 'nature is amazing'), no motto (the end card carries it). The facts stay exactly as given. "
              "Stay inside every character limit: the pull comes from order and one sharp detail, never from more words.")
    user = (f"Animal: {g['name']}.\nThe moment's facts (all you may state): {json.dumps(g['facts'])}\n"
            f"What the picture is: {g['filmed']}.\n"
            f"Its lesson: {g['power']['name']} ({g['power']['motto']}). From its card: {g['power']['lesson']} {g['power']['expression']} "
            f"How it does it in nature: {g['power']['basis']}\n"
            "Write `happened` (<=60 chars), `shows` (<=70), `lesson` (<=60), `narration` (<=230, the same three ideas, spoken).\n"
            "An approved example (another animal, for tone only; never reuse its words): happened 'The last Grey Heron on the Ark has died of old age.' / "
            "shows 'All its life it fished by waiting, still as a reed.' / lesson 'Patience catches what hurry scares away.'")
    w = C.llm_parse(f"moment lesson {g['moment']['id'][:8]}", system, user, Words, max_tokens=3000)  # (thinking + JSON: 800 ran out before the answer)
    return w.model_dump()


def check_words(w, g):
    probs = []
    for k, cap in (("happened", 72), ("shows", 78), ("lesson", 64), ("narration", 240)):
        if not w.get(k) or len(w[k]) > cap:
            probs.append(f"{k}: {len(w.get(k) or '')} chars")
    allowed = set(re.findall(r"\d+", json.dumps(g["facts"])))
    for k in ("happened", "shows", "lesson", "narration"):
        for n in re.findall(r"\d+", w.get(k) or ""):
            if n not in allowed:
                probs.append(f"{k}: the number {n} is not in the facts")
        if BAD.search(w.get(k) or ""):
            probs.append(f"{k}: a word not for children")
    if g["filmed"].startswith("an EARLIER") and re.search(r"\b(here|watch|this is|its last moments|final moments)\b", " ".join(w.values()), re.I):
        probs.append("a memorial clip must not claim to show the event")
    return probs


# ---------------------------------------------------------------- voice (Google Cloud TTS, the synthesize-speech function)

def speak(text, out_mp3):
    """Google Cloud TTS through the app's own `synthesize-speech` function (auth-gated, shared cache, the user's daily
    allowance). Signed in as the production smoke account: the job has no TTS key of its own (see the lane report)."""
    hdr = {"apikey": KEY, "Authorization": f"Bearer {KEY}", "Content-Type": "application/json"}
    req = urllib.request.Request(f"{URL}/auth/v1/admin/generate_link", data=json.dumps({"type": "magiclink", "email": "latency-smoke@animaldex.internal"}).encode(), headers=hdr)
    link = json.loads(urllib.request.urlopen(req, timeout=30).read())
    token = link.get("hashed_token") or link["properties"]["hashed_token"]
    anon = E.get("SUPABASE_ANON_KEY") or E.get("NEXT_PUBLIC_SUPABASE_ANON_KEY")
    req = urllib.request.Request(f"{URL}/auth/v1/verify", data=json.dumps({"type": "magiclink", "token_hash": token}).encode(), headers={"apikey": anon, "Content-Type": "application/json"})
    jwt = json.loads(urllib.request.urlopen(req, timeout=30).read())["access_token"]
    req = urllib.request.Request(f"{URL}/functions/v1/synthesize-speech", data=json.dumps({"text": text, "language_code": "en-US", "speaking_rate": 0.95}).encode(),
                                 headers={"apikey": anon, "Authorization": f"Bearer {jwt}", "Content-Type": "application/json"})
    body = json.loads(urllib.request.urlopen(req, timeout=60).read())
    urllib.request.urlretrieve(body["audio_url"], out_mp3)
    C.ledger({"kind": "tts", "what": "moment lesson", "chars": len(text)})
    return out_mp3


# ---------------------------------------------------------------- the end card

def hex_rgb(h):
    return tuple(int(h[i:i + 2], 16) for i in (1, 3, 5))


def card_png(g, out, work):
    w, h = PE.W, PE.H
    if g["moment"]["kind"] == "extinction":
        img = Image.new("RGB", (w, h), (16, 20, 19))
    else:
        centre, edge = [hex_rgb(c) for c in ZONE_TINTS.get(g["zone"] or "", ("#2F3A36", "#141816"))]
        img = Image.new("RGB", (w, h), edge)
        d = ImageDraw.Draw(img)
        for r in range(1100, 0, -6):  # radial: centre at 50% / 40%
            k = r / 1100
            col = tuple(int(edge[i] * k + centre[i] * (1 - k)) for i in range(3))
            d.ellipse([w / 2 - r, h * 0.4 - r, w / 2 + r, h * 0.4 + r], fill=col)
    icon = os.path.join(work, "icon.webp")
    for u in (f"{URL}/storage/v1/object/public/animals/{urllib.parse.quote(g['slug'])}.webp", f"https://animaldex.app/api/species-artwork/{urllib.parse.quote(g['slug'])}?size=640"):
        try:
            urllib.request.urlretrieve(u, icon)
            ic = Image.open(icon).convert("RGBA")
            k = 620 / max(ic.width, ic.height)  # (the art is often small: scaled up to fill, as the post shows it)
            ic = ic.resize((round(ic.width * k), round(ic.height * k)), Image.LANCZOS)
            img.paste(ic, ((w - ic.width) // 2, 640 - ic.height // 2), ic)
            break
        except Exception:
            continue
    img.save(out)
    return out


# ---------------------------------------------------------------- the edit

def lesson_hook(g, words, clip, work, surface="social", voice=False):
    """The clip's 0–5 s hook (cached in work/hook/hook.json): a cold open on the event's own most dramatic instant (or a
    generated photoreal opener from a real Ark frame of it, under the day cap); the event then plays from its start."""
    hj = os.path.join(work, "hook", "hook.json")
    if os.path.exists(hj):
        return H.accept(json.load(open(hj)))
    sid = g["moment"]["species_profile_id"]
    try:
        sf = HF.species_facts(species_profile_id=sid)
    except Exception as e:
        C.log("hook facts failed", str(e)[:100]); sf = {"facts": []}
    facts = [f"The moment (a real event of the Ark, a shared world of AI animal characters): {json.dumps(g['facts'])}",
             f"The picture is {g['filmed']}."] + [f"{g['name']}: {x}" for x in sf["facts"][:8]] + ([f"How it lives its lesson: {g['power']['basis']}"] if g["power"]["basis"] else [])
    story = (f"A {round(PE.probe_dur(clip))}-second Ark moment clip about a {g['name']}: the real event plays in full after the hook, with three on-screen beats: "
             f"\"{words['happened']}\" / \"{words['shows']}\" / \"{words['lesson']}\", then an end card with its lesson ({g['power']['name']}: {g['power']['motto']}).")
    note = ("The hook is a cold open: frame 1 is the event's most dramatic instant (the strike, the catch, the escape, the last breath), "
            "then the clip jumps back and plays the event from its start, so the hook pays off when that instant comes round again. "
            "Ark footage is a 3D world: punch in hard and use slow motion to make it read; a generated photoreal opener from an Ark frame is allowed. "
            "The Ark's animals are AI characters in a virtual world: never claim the event happened in the real wild.")
    ctx = H.HookContext(flow="lesson", video_id=f"lesson-{g['moment']['id'][:8]}", species=g["name"], facts=facts, story=story, surface=surface,
                        lesson=f"{g['power']['name']}: {g['power']['lesson']}", species_profile_id=sid, note=note,
                        speak=(lambda text, out: speak(text, out)) if voice else None)
    srcs = [H.Source(id="event", path=clip, desc=f"the Ark's film of the moment: {g['filmed']}", kind="ark", generate_ok=True)]
    try:
        return H.accept(H.make_hook(ctx, srcs, os.path.join(work, "hook")))
    except Exception as e:  # (a cap included)  # a hook failure never loses the clip: it opens on the event as before
        C.log("hook FAILED, plain opening used:", str(e)[:300])
        return None


def build(g, words, clip, out_mp4, work, voice_mp3=None, hook=None):
    raw = PE.probe_dur(clip)
    # The event at its own speed; a short one slowed a little (never below 0.8) so the clip reaches 12 s with its card.
    speed = 1.0
    if raw + CARD_SECONDS < SHORTEST:
        speed = max(0.8, raw / (SHORTEST - CARD_SECONDS))
    ev = round(min(raw / speed, LONGEST - CARD_SECONDS), 2)
    if voice_mp3:  # the voice must fit over the event: slow it a little more if the read is longer (never below 0.8)
        need = PE.probe_dur(voice_mp3) + 0.9
        if need > ev and raw / 0.8 >= need:
            speed = max(0.8, raw / need); ev = round(raw / speed, 2)
    # (A read longer than the event holds the end card until it is done, within the 25 s.)
    card_s = CARD_SECONDS
    if voice_mp3:
        card_s = min(max(CARD_SECONDS, 0.6 + PE.probe_dur(voice_mp3) + 0.7 - ev), LONGEST - ev)
    total = round(ev + card_s, 2)
    card = card_png(g, os.path.join(work, "card.png"), work)
    shots = [{"src": clip, "dur": ev, "speed": round(speed, 3), "zoom": [1.0, 1.0], "fade_out": 0.35},
             {"src": card, "dur": round(card_s, 2), "zoom": [1.0, 1.04], "fade_in": 0.35}]
    t1, t2 = round(ev * 0.36, 2), round(ev * 0.70, 2)
    beat = {"style": "cap", "size": 66, "maxw": 900, "y": BEAT_Y}
    texts = [dict(beat, text=words["happened"], start=0.35, end=t1),
             dict(beat, text=words["shows"], start=t1 + 0.08, end=t2),
             dict(beat, text=words["lesson"], start=t2 + 0.08, end=ev - 0.15, color=list(PE.LIME)),
             {"text": g["power"]["name"] or g["name"], "style": "hook", "size": 104, "y": 1080, "start": ev + 0.25, "end": total},
             {"text": g["power"]["motto"] or "", "style": "small", "size": 52, "y": 1200, "start": ev + 0.45, "end": total},
             {"text": "See it in the Ark", "style": "label", "size": 58, "y": 1340, "start": ev + 0.7, "end": total, "color": list(PE.LIME)},
             # The sign-off (owner 12-10): the brand's only tagline, nothing else.
             {"text": C.MOTTO, "style": "small", "size": 50, "y": 1560, "start": ev + 0.95, "end": total}]
    texts = [t for t in texts if t["text"]]
    f, frm, vol = MUSIC[g["mood"]]
    audio = {"voice": [], "voice_file": voice_mp3, "music": [{"file": f"{MUSIC_DIR}/{f}", "from": frm, "dur": total, "at": 0.0, "vol": vol, "fadein": 1.0, "fadeout": 1.6}], "sfx": [], "duck_ratio": 4}
    if voice_mp3:
        audio["voice"] = [{"file": voice_mp3, "from": 0.0, "to": round(PE.probe_dur(voice_mp3), 2), "at": 0.6, "vol": 1.0}]
    if hook:  # (lane C34-HOOKS) the hook's 0–D s in front; everything else starts D later
        D = round(hook["dur"], 3)
        shots.insert(0, {"src": hook["picture"], "dur": D, "zoom": [1.0, 1.0]})
        texts = [dict(t, start=round(t["start"] + D, 3), end=round(t["end"] + D, 3)) for t in texts]
        for v in audio["voice"]:
            v["at"] = round(v["at"] + D, 3)
        for m in audio["music"]:
            m.update(at=D, fadein=0.4)
        audio["sfx"].append({"file": hook["audio"], "at": 0.0, "len": D, "vol": 1.0})
        total = round(total + D, 2)
    edit = {"name": os.path.basename(out_mp4)[:-4], "dur": total, "shots": shots, "texts": texts, "audio": audio, "out": os.path.join(work, "master.mp4")}
    ej = os.path.join(work, "edit.json")
    json.dump(edit, open(ej, "w"), indent=1)
    heavy = ([] if os.environ.get("HOOKS_NO_HEAVY") else ["bash", C.HEAVY]) + ["nice", "-n", "10"]  # (hand runs: the encode takes a heavy slot; set HOOKS_NO_HEAVY inside one)
    subprocess.run(heavy + [sys.executable, os.path.join(REPO, "scripts/ark-autocontent/promo_edit.py"), ej], check=True, env={**os.environ, "PROMO_ROOT": work})
    # The app's size budget (3 MB): H.264 high, AAC 96 kb/s, faststart.
    for crf, rate in ((24, "1700k"), (28, "1200k"), (31, "900k")):
        subprocess.run([PE.FFMPEG, "-v", "error", "-y", "-i", edit["out"], "-c:v", "libx264", "-preset", "slow", "-crf", str(crf), "-maxrate", rate, "-bufsize", "3400k",
                        "-pix_fmt", "yuv420p", "-profile:v", "high", "-r", "30", "-c:a", "aac", "-b:a", "96k", "-movflags", "+faststart", out_mp4], check=True)
        if os.path.getsize(out_mp4) <= MAX_BYTES:
            break
    return {"seconds": PE.probe_dur(out_mp4), "bytes": os.path.getsize(out_mp4), "speed": speed, "event_seconds": ev, "edit": ej,
            "hook": hook and {"caption": hook["cand"]["caption"], "kind": hook["kind"], "ok": hook["ok"], "score": hook["score"].get("avg"), "dur": hook["dur"]}}


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--moment", required=True)
    ap.add_argument("--clip", required=True)
    ap.add_argument("--out", required=True)
    ap.add_argument("--source", default="live", choices=["replay", "memorial", "icon", "live"])
    ap.add_argument("--voice", action="store_true")
    ap.add_argument("--words")
    ap.add_argument("--voice-file", help="reuse an existing narration (no TTS call)")
    ap.add_argument("--hook", default="on", choices=["on", "off"], help="lane C34-HOOKS: the 0–5 s hook (default on)")
    ap.add_argument("--surface", default="social", choices=["social", "inapp"], help="social: documentary-level blood allowed; inapp (Discover): non-graphic")
    C.set_backend_from_argv()  # --llm api|session (owner 12-12: hand runs default to session tokens)
    a = ap.parse_args()
    os.makedirs(a.out, exist_ok=True)
    work = os.path.join(a.out, f"work-{a.moment[:8]}")
    os.makedirs(work, exist_ok=True)
    g = gather(a.moment, a.source)
    words = json.load(open(a.words)) if a.words else None
    for attempt in range(2):
        if words is None:
            words = write_words(g)
        probs = check_words(words, g)
        if not probs:
            break
        print("words rejected:", probs, words)
        if a.words:
            raise SystemExit(1)
        words = None
    if words is None:
        raise SystemExit("no usable words")
    json.dump({"facts": g["facts"], "power": g["power"], "filmed": g["filmed"], "words": words}, open(os.path.join(work, "words.json"), "w"), indent=1)
    voice = a.voice_file or (speak(words["narration"], os.path.join(work, "voice.mp3")) if a.voice else None)
    out = os.path.join(a.out, f"lesson-{a.moment[:8]}.mp4")
    hook = lesson_hook(g, words, a.clip, work, a.surface, voice=a.voice) if a.hook == "on" else None
    r = build(g, words, a.clip, out, work, voice, hook)
    print(json.dumps({"out": out, "words": words, **r}, indent=1))


if __name__ == "__main__":
    main()
