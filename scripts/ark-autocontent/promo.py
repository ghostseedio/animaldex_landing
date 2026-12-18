#!/usr/bin/env python3
"""App promo generator (lane C34-AUTOCONTENT): one first-person "sell the experience" app video a day.

  promo.py pick                      the angle today's run would use (no spend)
  promo.py make [--angle A] [--out DIR] [--enqueue]

Shape (c34-promo AUTOMATION.md): Hook (real footage, 0–3 s) → Turn (real footage, until ≥ 5 s) → Proof (real app screens
from the clip library app-clips.json) → Payoff → end card. One angle per day, rotated: the same angle never runs two days
in a row, and an angle's lead feature never within 3 days.

Spend per video: one Claude Haiku script (~$0.003; Sonnet only if Haiku fails the checks twice), one ElevenLabs
eleven_v3 take with timestamps (~350–520 characters; the captions come from its alignment). Both are checked against the
day caps first (common.py) and logged to costs.jsonl.

Honesty: lines may only claim what the chosen clips show (each clip's `shows`) plus the FACTS below. Dramatised angles
(a made-up first-person story) carry "Dramatised story" on screen for the first 6.5 s and in every caption, and say in
the payoff what it really is (an AI animal in the Ark). Only the founder appears in footage; clips with bystanders are
excluded (EXCLUDE_FOOTAGE). Demo-data screens (clip "demo": true) are never used automatically.
"""
import json, os, random, re, shutil, subprocess, sys, time
from typing import List, Literal

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import common as C  # noqa: E402
from pydantic import BaseModel, Field  # noqa: E402
sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
import hooks as H  # noqa: E402  (lane C34-HOOKS: the shared 0–5 s hook module)
from hooks import facts as HF  # noqa: E402

HOOKS_ON = os.environ.get("AC_HOOKS", "on") != "off"   # AC_HOOKS=off: the pre-12-12 opening (footage + hook text)

A = f"{C.HOME}/assets"
STATE = f"{C.HOME}/state"
CLIPS = f"{C.TOOLS}/app-clips.json"
FOOT = f"{A}/footage"
MUSIC = f"{A}/audio/music"
FX = f"{A}/audio/fx"
ENDCARD = f"{A}/promo/endcard.png"
ENDCARD_MOTTO = f"{A}/promo/endcard-motto.png"  # the end card with the motto as its sign-off line (made from ENDCARD by motto_endcard())
DOG = f"{A}/promo/stills/dog-original.jpg"
V0 = 0.25  # the voice starts here
CAP_Y = 1150  # (12-12, from C34-VIRAL's stats: 1440 sat in the TikTok/Reels UI band; centred-low reads better)

# Footage with people other than the founder in frame (memory footage-library: only the founder may appear).
EXCLUDE_FOOTAGE = {"animal-burmese-python-35dfed", "scan-any-93cc31"}
# Where the wild footage really is wild (CREDITS of c34-promo: Komodo National Park). Zoo footage is never called wild.
WILD = {"animal-komodo-dragon-37c14d", "animal-komodo-dragon-1bf72b", "animal-komodo-dragon-24b4fb", "animal-komodo-dragon-d854d3"}
ZOO_LION = ["animal-african-lion-c12659", "animal-african-lion-9010ad"]

FACTS = """True things about AnimalDex you may say (nothing else about the app):
- Point the camera at any animal, or pick a photo from your camera roll, and it tells you what the animal is.
- Then that animal is alive in the Ark: a 3D world where it lives its own life (it wanders, eats, rests, and can get hunted).
- You can talk to your animal in a chat and it answers (it's an AI).
- Your animals send you story messages about their day in the Ark.
- Zoo animals are fed by keepers; you can release one to the wild.
- If an animal dies in the Ark you can revive it, or catch another one.
- AnimalDex is free on iPhone and Android."""

# One angle a day. lead = the feature the proof is about (no lead within 3 days); voice = the angle's narrator (fixed).
ANGLES = {
    "pet_back": {
        "lead": "reveal", "voice": "45Ax8wdajmGTaLOJAJwK", "seed": 11, "music": [("Heartwarming.mp3", 0.42)], "grade": "old",
        "dramatised": True, "opener": "dog", "payoff": "dog",
        "clips": ["roll-pick", "use-photo", "dog-discovered", "dog-alive", "my-animals", "ark-flyin", "chat-send", "chat-reply", "chat-missed"],
        "footage": "a real photo of a golden retriever (a stock photo; in the story it is the narrator's late dog)",
        "brief": "A DRAMATISED first-person story (say so nowhere in the lines; the video labels it). The narrator lost their dog. "
                 "They found an old photo in the camera roll, gave it to the app, and the dog is alive in the Ark and talks back in a chat. "
                 "The payoff is honest and warm: it's an AI in the Ark, not really the dog, and it still means something. "
                 "Give the dog a plain made-up name (not Bruno). Never say the dog came back to life for real.",
        "example": "I brought my dog back. [sighs] Okay... not really. But hear me out. Bruno died in the spring, and all I had left was my camera roll. "
                   "So I opened this app, tapped capture, and uploaded my favourite photo of him. And it said he's alive in the Ark. He has a home in there. "
                   "He wanders around. He has a whole little life. So I said hi... [softly] and he talked back. I know it's not really him. I still cried.",
    },
    "wild_zoo": {
        "lead": "release", "voice": "ouFAjcjtdrVBT9bRFhFQ", "seed": 11, "music": [("Interloper.mp3", 0.45), ("Bathed_in_the_Light.mp3", 0.42)], "grade": "moody",
        "dramatised": False, "opener": "wild", "payoff": "wild",
        "clips": ["lion-review", "lion-new", "lion-onway", "lion-alive", "lion-card", "town-card", "release-sheet", "release-wild", "wild-above", "island-fly"],
        "footage": "the hook and turn play over Komodo dragons filmed in the wild (Komodo National Park), then a lion filmed at a zoo",
        "brief": "A moody first-person monologue: wild animals earn every day; then the narrator met a lion born in a zoo and caught it with "
                 "their phone (use 2 turn lines: the first about the wild ones, the second about meeting the zoo lion: it plays over the lion); "
                 "in the Ark it is safe and fed, like before; then the small print: release it to the wild. End on a question "
                 "to the viewer (would you let it go?). Never say the release happened.",
        "example": "Out here, nobody feeds them. Nobody fences them in. Every single day, they earn it. Then I met this one. Born behind glass. "
                   "So I caught him. Not with a net. With my phone. In the Ark, he's safe. Fed. Kept. Just like before. Then I read the small print. "
                   "[quietly] Release it to the wild. Out there, nobody feeds him. Nobody keeps him safe. [softly] So... would you let him go?",
    },
    "five_things": {
        "lead": "list", "voice": "q0IMILNRPxOgtBTS4taI", "seed": 11, "music": [("Wallpaper.mp3", 0.40)], "grade": "",
        "dramatised": False, "opener": "reaction", "payoff": "ark", "labels": True,
        "clips": ["dog-discovered", "lion-new", "lion-alive", "dog-alive", "ark-flyin", "island-fly", "ark-heron-strike", "ark-otter-play",
                  "chat-reply", "chat-missed", "story-message", "live-feed", "release-wild"],
        "footage": "the narrator (the app's founder, on camera) reacting at a zoo, then a phone photographing an animal with the app",
        "brief": "Casual and quick: 'this animal app does N things it shouldn't' (3 to 5 things), numbered 'One.' 'Two.' ... Each thing is "
                 "one proof line with its own short label (2–4 words) and the clips that show it. End with: it's called AnimalDex, and it's free.",
        "example": "This animal app does five things it honestly shouldn't. One. Point it at any animal, and it tells you exactly what it is. "
                   "Two. That animal moves into a living 3D world. It eats, it sleeps... it can get hunted. Three. You can talk to it, and it talks back. "
                   "Four. It texts you about its day. Five. If it dies... you can bring it back. It's called AnimalDex, and it's free.",
    },
    "talk": {
        "lead": "talk", "voice": "cgSgspJ2msm6clMCkdW9", "seed": 11, "music": [("Pixelland.mp3", 0.36)], "grade": "",
        "dramatised": False, "opener": "reaction", "payoff": "reaction",
        "clips": ["dog-alive", "ark-flyin", "chat-send", "chat-reply", "chat-missed", "story-message", "my-animals"],
        "footage": "the narrator (the app's founder, on camera) at a zoo, surprised, then an animal there",
        "brief": "Playful first person: 'I didn't expect an animal to text me back.' The animal you photograph lives in the Ark, you can "
                 "chat with it and it answers (it's an AI), and it sends you messages about its day. Light, funny, a little touching.",
        "example": "",
    },
    "catch": {
        "lead": "identify", "voice": "TX3LPaxmHKxFdv7VOQHJ", "seed": 11, "music": [("Dreamer.mp3", 0.40)], "grade": "",
        "dramatised": False, "opener": "scan", "payoff": "reaction",
        "clips": ["roll-pick", "use-photo", "lion-review", "lion-new", "dog-discovered", "lion-onway", "lion-alive", "dog-alive", "wild-above", "lion-card"],
        "footage": "real phone footage at a zoo: the narrator photographing an animal with the app, then the result card on the phone",
        "brief": "Energetic first person, a zoo day: 'I point my phone at an animal and it tells me what it is, then it moves into the Ark.' "
                 "Collecting, new species, the moment it comes alive in the Ark. Speak to the viewer: what would you catch first?",
        "example": "",
    },
    "ark_life": {
        "lead": "ark", "voice": "iP95p4xoKVk53GoZ742B", "seed": 11, "music": [("Healing.mp3", 0.40)], "grade": "",
        "dramatised": False, "opener": "animal", "payoff": "ark",
        "clips": ["ark-flyin", "island-fly", "wild-above", "ark-heron-wade", "ark-heron-tall", "ark-otter-play", "ark-otter-rest", "ark-peacock-fan",
                  "ark-thrush-stone", "live-feed", "story-message", "town-card"],
        "footage": "real animals filmed at a zoo or aquarium",
        "brief": "Calm and curious first person: every animal I photograph keeps living after I put my phone down, in the Ark, a 3D world. "
                 "What they do there (hunt, play, rest, show off), the live feed of what happens, the messages they send. "
                 "Only describe what the chosen Ark clips show.",
        "example": "",
    },
}
ORDER = ["five_things", "pet_back", "catch", "wild_zoo", "talk", "ark_life"]


# ---------------- state ----------------

def jload(p, d=None):
    try:
        with open(p) as f:
            return json.load(f)
    except (OSError, ValueError):
        return d


def jdump(o, p):
    os.makedirs(os.path.dirname(p), exist_ok=True)
    tmp = p + ".tmp"
    with open(tmp, "w") as f:
        json.dump(o, f, indent=1, ensure_ascii=False)
    os.replace(tmp, p)


def history():
    return jload(f"{STATE}/promo-history.json", [])


def pick_angle(force=None):
    h = history()
    if force:
        return force
    last = h[-1]["angle"] if h else None
    recent_leads = {x["lead"] for x in h[-3:]}
    last_used = {x["angle"]: i for i, x in enumerate(h)}
    ok = [a for a in ORDER if a != last and ANGLES[a]["lead"] not in recent_leads] or [a for a in ORDER if a != last]
    return min(ok, key=lambda a: (last_used.get(a, -1), ORDER.index(a)))


# ---------------- footage ----------------

def library():
    lib = jload(f"{FOOT}/library.json")["clips"]
    return [c for c in lib if c["id"] not in EXCLUDE_FOOTAGE and os.path.exists(f"{FOOT}/{os.path.basename(c['path'])}")]


def used_footage():
    u = {}
    for i, x in enumerate(history()):
        for f in x.get("footage", []):
            u[f] = i
    return u


def footage_plan(angle, rnd):
    """Ordered real-footage sources: (hook+turn list, payoff list). Least-recently-used first."""
    lib, used = library(), used_footage()
    lru = lambda cs: sorted(cs, key=lambda c: (used.get(c["id"], -1), rnd.random()))
    kind = lambda k: [c for c in lib if c["kind"] == k]
    ang = ANGLES[angle]
    if ang["opener"] == "dog":
        head = [{"photo": DOG, "zoom": [1.0, 1.08], "focus": [0.5, 0.3]}, {"photo": DOG, "zoom": [1.22, 1.32], "focus": [0.55, 0.35]}]
        return head, [{"photo": DOG, "zoom": [1.08, 1.16], "focus": [0.5, 0.3]}]
    if ang["opener"] == "wild":
        wild = lru([c for c in lib if c["id"] in WILD])
        lions = [c for c in lib if c["id"] in ZOO_LION]
        return wild[:3] + [{"late": lions}], wild[3:] + wild[:1]
    if ang["opener"] == "reaction":
        r = lru(kind("reaction") + kind("intro"))
        follow = lru(kind("scan"))[:1] if angle == "five_things" else lru(kind("animal"))[:2]
        return r[:1] + follow, r[1:2]
    if ang["opener"] == "scan":
        pairs = {}
        for c in kind("scan") + kind("result"):
            if c.get("species"):
                pairs.setdefault(c["species"], {})[c["kind"]] = c
        full = [v for v in pairs.values() if len(v) == 2]
        pr = lru([v["scan"] for v in full])[0]
        res = pairs[pr["species"]]["result"]
        return [pr, res] + lru(kind("scan"))[:1], lru(kind("reaction"))[:1]
    if ang["opener"] == "animal":
        a = lru([c for c in kind("animal") if c.get("species") and (c.get("seconds") or 0) >= 4])
        return a[:3], a[3:4]
    raise ValueError(angle)


def footage_desc(srcs):
    out = []
    for s in srcs:
        if "late" in s:
            out.append("then, under the last turn line: " + footage_desc(s["late"]))
            continue
        if "photo" in s:
            out.append("a photo of a golden retriever")
        else:
            where = "in the wild (Komodo National Park)" if s["id"] in WILD else ("at a zoo or aquarium" if s["kind"] == "animal" else "")
            what = {"reaction": "the founder on camera, reacting", "intro": "the founder talking to camera", "scan": "a phone photographing an animal with the app",
                    "result": "the app's result card on the phone", "animal": ("an " if (s.get('label') or 'animal')[0] in "aeiou" else "a ") + (s.get('label') or 'animal')}[s["kind"]]
            out.append(f"{what} {where}".strip())
    return "; ".join(out)


# ---------------- clips ----------------

def clips():
    cs = jload(CLIPS)["clips"]
    for c in cs:
        c["path"] = c["src"] if c["src"].startswith("/") else f"{A}/{c['src']}"
    return {c["id"]: c for c in cs if not c.get("demo") and os.path.exists(c["path"])}


# ---------------- script ----------------

class Line(BaseModel):
    part: Literal["hook", "turn", "proof", "payoff"]
    text: str = Field(description="the spoken words; at most 2 audio tags like [softly] in the whole script")
    clips: List[str] = Field(description="proof lines: 1–3 clip ids from the list, in play order; other parts: []")
    label: str = Field(description="numbered angles: 2–4 word on-screen label for this proof item; else ''")


class Script(BaseModel):
    title: str = Field(description="the post title, ≤ 60 characters, no hashtags")
    hook_text: str = Field(description="on-screen text on frame 0, ≤ 40 characters, one word wrapped in *stars* for the accent colour")
    lines: List[Line]
    caption_hook: str = Field(description="first line of the TikTok caption, ≤ 120 characters, lowercase is fine")
    caption_question: str = Field(description="a question for the comments, ≤ 90 characters")
    hashtags: List[str] = Field(description="4–6 hashtags with #, include #animaldex")


SYSTEM = """You write the voiceover for a 30-second vertical app video for AnimalDex (TikTok, Reels, Shorts).

Voice and style:
- First person ("I"), spoken, casual, short sentences; a real person sharing what it felt like. Never an announcer or an ad voice.
- The first line must grab in 2 seconds (≤ 10 words).
- 60–90 words in total, at most 480 characters including tags. eleven_v3 audio tags like [softly], [sighs], [laughs], [whispers] are allowed, at most 2.
- Original words only: never quote or paraphrase song lyrics, poems, films, ads or slogans.
- Words for children: no swearing, no gore, nothing scary or sexual.
- Never "true story", "this really happened", "100%" or other claims of truth; no prices other than "free".

Structure (in this order): 1 hook line, 1–2 turn lines, 3–6 proof lines, 1 payoff line.
- hook and turn lines play over the real-life footage described below, so they must fit it. Together they should take about 5 seconds to say (12–16 words).
- each proof line names 1–3 clip ids (from the list) that play while it is spoken, in order. Use each clip at most once. A line must only say what its clips show or what is in the facts list.
- the payoff line plays over the closing footage and then the end card (logo, "Free on iPhone & Android", and the brand's motto as the sign-off line).

The pull (owner 12-11: every line must leave the viewer curious to find out more):
- Build a chain of open loops. Each line raises a question in the viewer's head (what happened, how is that possible, then what) or answers the last one only in part while opening the next. No line merely restates the one before or reads a feature out flat; no filler, no stock phrases ("did you know", "game changer", "trust me"), no slogan.
- The hook sets a stake, a strange claim or a feeling the viewer cannot place yet, and the video only fully answers it at the payoff. The turn sharpens it; it does not explain it.
- Specific beats general: the one concrete thing the clip shows (what the animal did, what it wrote back, what you tapped) pulls harder than any adjective. Show it as it happened to you.
- Proof lines escalate: each one tops the last, and the most surprising thing comes last, not first.
- The payoff closes the loop and leaves one reason to try it yourself (what would you find, which animal would you bring in, what would yours say), in your own words. Do not speak the motto or the app's tagline: the end card carries them.

""" + FACTS


def write_script(angle, rnd, foot_head, foot_tail, cl, model, hook=None):
    ang = ANGLES[angle]
    clip_list = "\n".join(f"- {cid}: {cl[cid]['shows']} ({cl[cid]['max']:.1f} s)" for cid in ang["clips"] if cid in cl)
    user = (f"Angle: {angle}\n{ang['brief']}\n\nReal-life footage under the hook and turn: {footage_desc(foot_head)}.\n"
            f"Closing footage under the payoff: {footage_desc(foot_tail) if ang['payoff'] != 'ark' else 'a shot of the 3D Ark'}.\n\n"
            f"App clips you may use in proof lines (id: what it shows, its longest usable length):\n{clip_list}\n\n"
            + (f"An approved earlier script for this angle (tone only; write new words, a new story):\n{ang['example']}\n\n" if ang["example"] else "")
            + ("Numbered angle: every proof line starts with its number word ('One.' 'Two.' ...) and has a label.\n" if ang.get("labels") else "Labels: leave ''.\n")
            + f"Variation seed {rnd.randint(1, 9999)}: pick a fresh hook; don't reuse the example's first line."
            + (f"\n\n{H.payoff_brief(hook)} Your hook line is the first thing said AFTER that opening: it carries the viewer on from it "
               "(react to it, or turn it toward the app), and the payoff line closes the loop the opening opened." if hook else ""))
    s = C.llm_parse(f"promo script {angle}", SYSTEM, user, Script, model=model, max_tokens=6000)  # (thinking + JSON: 3000 cut long answers off mid-JSON)
    return s.model_dump()


BANNED = re.compile(r"\b(true story|really happened|100 ?%|guarantee|damn|hell|kill(ed|s)?|blood|dead body|sexy)\b", re.I)


def spoken(text):
    return re.sub(r"\s+", " ", re.sub(r"\[[^\]]*\]", "", text)).strip()


def check_script(s, angle, cl):
    ang, probs = ANGLES[angle], []
    parts = [l["part"] for l in s["lines"]]
    order = {"hook": 0, "turn": 1, "proof": 2, "payoff": 3}
    if parts != sorted(parts, key=lambda p: order[p]):
        probs.append(f"parts out of order: {parts}")
    n = {p: parts.count(p) for p in order}
    if n["hook"] != 1 or not 1 <= n["turn"] <= 2 or not 3 <= n["proof"] <= 6 or n["payoff"] != 1:
        probs.append(f"part counts {n}")
    words = sum(len(spoken(l["text"]).split()) for l in s["lines"])
    chars = len(" ".join(l["text"] for l in s["lines"]))
    if not 55 <= words <= 95:
        probs.append(f"{words} words (55–95)")
    if chars > 520:
        probs.append(f"{chars} characters (≤ 520)")
    if s["lines"] and len(spoken(s["lines"][0]["text"]).split()) > 11:
        probs.append("hook line over 10 words")
    head = sum(len(spoken(l["text"]).split()) for l in s["lines"] if l["part"] in ("hook", "turn"))
    if head < 9:
        probs.append(f"hook+turn only {head} words (need ~12–16 to cover 5 s of real footage)")
    if len(s["hook_text"]) > 44 or s["hook_text"].count("*") != 2:
        probs.append("hook_text: ≤ 40 characters with one *accent* word")
    seen = set()
    for l in s["lines"]:
        if l["part"] == "proof":
            if not l["clips"]:
                probs.append(f"proof line without clips: {l['text'][:40]}")
            for c in l["clips"]:
                if c not in ang["clips"] or c not in cl:
                    probs.append(f"unknown clip {c}")
                if c in seen:
                    probs.append(f"clip used twice {c}")
                seen.add(c)
            if ang.get("labels") and not (0 < len(l["label"]) <= 24):
                probs.append(f"label missing or long: '{l['label']}'")
        if BANNED.search(spoken(l["text"])):
            probs.append(f"banned word: {l['text'][:50]}")
    tags = sum(len(re.findall(r"\[[^\]]*\]", l["text"])) for l in s["lines"])
    if tags > 2:
        probs.append(f"{tags} audio tags (≤ 2)")
    # claims the screen must show (the clip features in the video)
    feats = {cl[c]["feature"] for l in s["lines"] for c in l["clips"] if c in cl}
    allt = " ".join(spoken(l["text"]).lower() for l in s["lines"])
    for pat, need in ((r"\b(talks?|chat|answer|repl(y|ied|ies)|said hi)\b", {"talk"}), (r"\balive\b", {"reveal"}), (r"\brelease", {"release"}),
                      (r"\breviv", {"revive"}), (r"\b(texts?|messages?)\b", {"story", "talk"}), (r"\b(hunt|hunted|hunting)\b", {"ark"})):
        if re.search(pat, allt) and not need & feats:
            probs.append(f"says '{pat}' but no {'/'.join(sorted(need))} clip is shown")
    if ang["dramatised"] and not re.search(r"\b(ai|not really|not him|not her|isn't really)\b", spoken(s["lines"][-1]["text"]).lower()):
        probs.append("dramatised: the payoff must say plainly it's an AI / not really the pet")
    if len(s["title"]) > 60:
        probs.append("title over 60")
    if "#animaldex" not in [h.lower() for h in s["hashtags"]]:
        probs.append("hashtags lack #animaldex")
    return probs


# ---------------- hook (lane C34-HOOKS) ----------------

def hook_sources(angle, head, tail, cl):
    """The video's own animal material for the 0–5 s hook: its real footage (head and tail), the zoo lions for the lion
    angles, and the Ark films among its clips. App screens are not hook material (no animal at frame 1)."""
    out, seen = [], set()
    lib = {c["id"]: c for c in library()}
    def add_footage(c):
        if "late" in c:
            for x in c["late"]:
                add_footage(x)
            return
        if "photo" in c:
            if "photo" not in seen:
                seen.add("photo")
                out.append(H.Source(id="photo", path=c["photo"], desc="a real photo of a golden retriever (the story's dog)", kind="photo", generate_ok=True))
            return
        if c["id"] in seen or c.get("kind") in ("result",):
            return
        seen.add(c["id"])
        f = f"{FOOT}/{os.path.basename(c['path'])}"
        where = "in the wild, Komodo National Park" if c["id"] in WILD else "at a zoo or aquarium"
        what = {"scan": "a phone photographing a " + (c.get("label") or "animal") + " with the app", "reaction": "the founder on camera reacting",
                "intro": "the founder talking to camera"}.get(c["kind"], (c.get("label") or "an animal") + f" filmed {where}")
        out.append(H.Source(id=c["id"], path=f, desc=what, kind="footage", generate_ok=c["kind"] == "animal"))
    for c in list(head) + list(tail):
        add_footage(c)
    if ANGLES[angle]["lead"] in ("release", "identify"):
        for lid in ZOO_LION:
            if lid in lib:
                add_footage(lib[lid])
    for cid in ANGLES[angle]["clips"]:
        c = cl.get(cid)
        if c and cid.startswith("ark-") and not c["path"].endswith((".png", ".jpg")) and cid not in seen:
            seen.add(cid)
            out.append(H.Source(id=cid, path=c["path"], desc=c["shows"], kind="ark", t0=c.get("in", 0.0), t1=c.get("in", 0.0) + c["max"], generate_ok=True))
    return out


def hook_context(run, angle, srcs, script=None):
    names = []
    for s in srcs:
        m = re.search(r"(?:animal|scan|reaction)-(.+)-[0-9a-f]{6}$", s.id)
        nm = (m.group(1).replace("-", " ") if m and m.group(1) != "any" else None) or {"photo": "golden retriever"}.get(s.id)
        if s.kind == "ark":
            nm = {"heron": "grey heron", "otter": "smooth-coated otter", "peacock": "indian peafowl", "thrush": "song thrush"}.get(s.id.split("-")[1], None)
        if nm and nm not in names:
            names.append(nm)
    facts = []
    for nm in names[:4]:
        try:
            f = HF.species_facts(name=nm)
            facts += [f"{f['name']}: {x}" for x in f["facts"][:5]]
        except Exception as e:  # (facts are a help, never a blocker: the judge then marks unsupported claims false)
            C.log("hook facts", nm, "failed", str(e)[:80])
    facts += ["AnimalDex (the app): " + x.strip("- ") for x in FACTS.splitlines()[1:]]
    ang = ANGLES[angle]
    story = f"An app promo ({angle}): {ang['brief']}"
    if script:
        story += "\nThe voiceover after the hook: " + " / ".join(l["text"] for l in script["lines"])
    else:
        story += f"\nApp clips the video shows: " + "; ".join(f"{c}" for c in ang["clips"])
    note = ("The narrator is a person sharing what the app did for them; the hook is the scroll-stopper before their first line. "
            "Any animal in these sources may be the hook subject, as long as the rest of the video pays it off (the footage reappears, "
            "or the app/Ark shows that kind of moment). The founder may appear; nobody else.")
    if ang["dramatised"]:
        note += " This angle is a dramatised story (labelled on screen); the hook must not claim the story is real."
    return H.HookContext(flow="promo", video_id=os.path.basename(run), species=", ".join(names) or "animals", facts=facts, story=story,
                         surface="social", note=note, speak=lambda text, out: C.el_speak(ang["voice"], text, out, f"promo hook {angle}", seed=ang["seed"], stability=0.5,
                                                                                         fallback_voice_id="JBFqnCBsd6RMkjVDRZzb"))


def promo_hook(run, angle, head, tail, cl, script=None):
    """The run's hook (cached in run/hook/hook.json). None when hooks are off or every attempt failed hard."""
    if not HOOKS_ON:
        return None
    hj = f"{run}/hook/hook.json"
    if os.path.exists(hj):
        return H.accept(jload(hj))
    srcs = hook_sources(angle, head, tail, cl)
    if not srcs:
        return None
    try:
        return H.accept(H.make_hook(hook_context(run, angle, srcs, script), srcs, f"{run}/hook"))
    except Exception as e:  # a hook failure (or a cap) never loses the day's video: the plain opening is used
        C.log("hook", "FAILED, old opening used:", str(e)[:300])
        return None


def apply_hook(edit, meta_shots, info, hook):
    """Put the hook's 0–D s in front: its picture is the first shot, its sound stem plays at 0, and the rest of the
    video (voice, captions, texts, music, sfx) starts D later. The hook's caption replaces the old frame-0 hook text."""
    D = round(hook["dur"], 3)
    edit["texts"] = [dict(t, start=round(t["start"] + D, 3), end=round(t["end"] + D, 3)) for t in edit["texts"] if t.get("style") != "hook"]
    for t in edit["texts"]:
        if t["text"] == "Dramatised story":  # from frame 1, clear of the hook's caption box (it sat on the caption)
            t["start"] = 0.0
            box = hook.get("cap_box") or [0, 370, 1080, 380]
            t["y"] = max(t.get("y", 540), int(box[1] + box[3] + 50))
    edit["captions"]["mute"] = [[0, D]]
    a = edit["audio"]
    for v in a["voice"]:
        v["at"] = round(v["at"] + D, 3)
    for m in a["music"]:
        m["at"] = round(m["at"] + D, 3)
    for x in a["sfx"]:
        x["at"] = round(x["at"] + D, 3)
    a["sfx"].insert(0, {"file": hook["audio"], "at": 0.0, "len": D, "vol": 1.0})
    edit["shots"][0].pop("fade_in", None)
    edit["shots"].insert(0, {"src": hook["picture"], "dur": D, "in": 0.0, "zoom": [1.0, 1.0], "focus": [0.5, 0.5]})
    edit["dur"] = round(edit["dur"] + D, 3)
    for s in meta_shots:
        s["at"] = round(s["at"] + D, 2)
    meta_shots.insert(0, {"at": 0.0, "dur": D, "kind": "hook-" + hook["kind"], "id": "hook"})
    for k in ("card_at", "total", "first_proof_at"):
        info[k] = round(info[k] + D, 2)
    info["hook"] = {"dur": D, "kind": hook["kind"], "caption": hook["cand"]["caption"], "ok": hook["ok"], "usable": hook.get("usable", hook["ok"]), "score": hook["score"],
                    "qc": hook["qc"], "idea": hook["cand"]["idea"]}
    return edit


# ---------------- voice ----------------

def word_times(al, lines):
    """[(word, start, end, line_index)] in voice-file seconds, matched on letters (tags make no sound)."""
    chars, st, en = al["chars"], al["starts"], al["ends"]
    letters = [(i, ch.lower()) for i, ch in enumerate(chars) if ch.isalnum()]
    flat = "".join(ch for _, ch in letters)
    out, pos = [], 0
    for li, l in enumerate(lines):
        for w in spoken(l["text"]).split():
            want = "".join(ch.lower() for ch in w if ch.isalnum())
            j = flat.find(want, pos) if want else -1
            if j < 0 or j - pos > 40:
                out.append([w, None, None, li])
                continue
            out.append([w, st[letters[j][0]], en[letters[j + len(want) - 1][0]], li])
            pos = j + len(want)
    # fill gaps by interpolation
    known = [i for i, w in enumerate(out) if w[1] is not None]
    for i, w in enumerate(out):
        if w[1] is None and known:
            a = max([k for k in known if k < i], default=None)
            b = min([k for k in known if k > i], default=None)
            t0 = out[a][2] if a is not None else 0.0
            t1 = out[b][1] if b is not None else t0 + 0.4
            w[1], w[2] = t0 + 0.01, max(t0 + 0.02, t1 - 0.01)
    return out, len(known) / max(1, len(out))


# ---------------- edit ----------------

def footage_shot(src, dur, grade):
    if "photo" in src:
        return {"src": src["photo"], "zoom": src["zoom"], "focus": src["focus"], "grade": "old", "dur": dur, "kind": "photo"}
    f = f"{FOOT}/{os.path.basename(src['path'])}"
    return {"src": f, "in": 0.3, "zoom": [1.0, 1.07], "focus": [0.5, 0.45], "grade": grade, "dur": dur, "kind": "footage", "id": src["id"],
            "loop": (src.get("seconds") or 3) - 0.4 < dur}


def clip_shot(c, dur):
    s = {"src": c["path"], "dur": dur, "kind": "ark" if c.get("ark_film") or c["feature"] == "ark" and "ark-" in c["id"] else "app", "id": c["id"],
         "zoom": c.get("zoom", [1.0, 1.05]), "focus": c.get("focus", [0.5, 0.5])}
    if not c["path"].endswith((".png", ".jpg")):
        s["in"] = c.get("in", 0.0)
        if dur > c["max"]:
            s["speed"] = round(max(0.6, c["max"] / dur), 3)
            if dur * s["speed"] > c["max"] + 0.05:
                s["freeze_after"] = True
    for k_src, k_dst in (("crop", "src_crop"), ("fit", "fit"), ("box", "box"), ("fit_y", "fit_y")):
        if k_src in c:
            s[k_dst] = c[k_src]
    return s


def fill_footage(srcs, t0, t1, grade, start_i=0):
    """Real footage shots covering [t0, t1): each source ≤ its length (≥ 1.2 s each)."""
    shots, t, i = [], t0, start_i
    while t1 - t > 0.05 and srcs:
        s = srcs[i % len(srcs)]
        cap = 3.4 if "photo" not in s else 3.3
        if "photo" not in s:
            cap = min(cap, max(1.2, (s.get("seconds") or 3) - 0.5))
        d = min(cap, t1 - t)
        if t1 - t - d < 1.2:
            d = t1 - t
        shots.append(footage_shot(s, round(d, 3), grade))
        t += d
        i += 1
    return shots, i


ARK_PAYOFF_CLIPS = ("ark-heron-tall", "ark-otter-rest", "island-fly", "wild-above", "ark-peacock-fan")


def pick_ark_payoff(cl, used_clips):
    """The Ark payoff shot: the first of ARK_PAYOFF_CLIPS in the bank that this edit has not used; else one it has used
    (a repeat of a closing shot beats no promo); else None (the caller falls back to the tail footage)."""
    fresh = [c for c in ARK_PAYOFF_CLIPS if c in cl and c not in used_clips]
    return (fresh or [c for c in ARK_PAYOFF_CLIPS if c in cl] or [None])[0]


def build_edit(run, angle, script, words, foot_head, foot_tail, cl, voice_dur):
    ang = ANGLES[angle]
    lines = script["lines"]
    starts = [min(w[1] for w in words if w[3] == i) + V0 for i in range(len(lines))]
    ends = [max(w[2] for w in words if w[3] == i) + V0 for i in range(len(lines))]
    vend = ends[-1]
    cuts = [0.0] + [max(0.0, s - 0.12) for s in starts[1:]]
    first_proof = next(i for i, l in enumerate(lines) if l["part"] == "proof")
    pay = len(lines) - 1
    # real footage for at least the first 5 s
    if cuts[first_proof] < 5.0:
        cuts[first_proof] = min(5.0, cuts[first_proof + 1] - 1.0 if first_proof + 1 < len(cuts) else 5.0)
    card_at = round(vend + 0.7, 2)
    total = round(card_at + 2.5, 2)  # (12-12: a 3.2 s card was a swipe-away; the motto still reads in 2.5 s)
    bounds = cuts + [card_at]
    shots, fi = [], 0
    head_end = bounds[first_proof]
    late = next((h["late"] for h in foot_head if "late" in h), None)
    early = [h for h in foot_head if "late" not in h]
    if late and first_proof >= 2:  # the last turn line plays over its own footage (the zoo lion after the wild dragons)
        sh, _ = fill_footage(early, 0.0, bounds[first_proof - 1], ang["grade"])
        sh2, _ = fill_footage(late, bounds[first_proof - 1], head_end, ang["grade"])
        sh += sh2
    else:
        sh, _ = fill_footage(early + (late or []), 0.0, head_end, ang["grade"])
    shots += sh
    used_clips = []
    rows = []
    for i in range(first_proof, pay):
        t0, t1 = bounds[i], bounds[i + 1]
        ids = [c for c in lines[i]["clips"] if c in cl]
        span = t1 - t0
        # each clip ≥ 0.9 s; drop extras
        while len(ids) > 1 and span / len(ids) < 0.9:
            ids.pop()
        still = lambda c: cl[c]["path"].endswith((".png", ".jpg"))
        mx = [span if still(c) else min(cl[c]["max"], 6.0) for c in ids]
        # too little picture for the words: add unused clips of the SAME feature (a filler must show what the line says);
        # otherwise the clip is slowed (≥ 0.6×) and then holds its last frame
        feats = {cl[c]["feature"] for c in ids}
        spare = [c for c in ang["clips"] if c in cl and c not in ids and c not in used_clips and cl[c]["feature"] in feats
                 and all(c not in l["clips"] for l in lines)]
        while span > sum(mx) / 0.75 and spare:
            c = spare.pop(0)
            ids.append(c); mx.append(min(cl[c]["max"], 6.0))
        tot = sum(mx)
        durs = [span * m / tot for m in mx]
        for c, d in zip(ids, durs):
            shots.append(clip_shot(cl[c], round(d, 3)))
            used_clips.append(c)
        rows.append({"line": i, "at": round(t0, 2), "to": round(t1, 2), "clips": ids, "text": lines[i]["text"]})
    # payoff
    t0 = bounds[pay]
    if ang["payoff"] == "ark":
        pick = pick_ark_payoff(cl, used_clips)
        if pick:
            shots.append(clip_shot(cl[pick], round(card_at - t0, 3)))
            used_clips.append(pick)
        elif foot_tail:
            # (12-18: with every payoff shot gone from the clip bank the next line was `spare[0]` on an empty list, an IndexError
            # that ended every promo run since 12-17; the tail footage the other payoffs use is the honest fallback)
            sh, _ = fill_footage(foot_tail, t0, card_at, ang["grade"])
            shots += sh
        else:
            raise RuntimeError("no payoff shot: none of the Ark payoff clips is in the clip bank and there is no tail footage")
    else:
        sh, _ = fill_footage(foot_tail, t0, card_at, ang["grade"])
        shots += sh
    shots[-1]["fade_out"] = 0.25
    # (no fade-in: frame 1 must already be the picture, lane C34-HOOKS audit 12-12: 6 of 7 promos opened on black)
    shots.append({"src": motto_endcard(), "dur": round(total - card_at, 3), "fade_in": 0.25, "kind": "card"})
    # fix rounding so the shots sum to the total
    shots[-1]["dur"] = round(total - sum(s["dur"] for s in shots[:-1]), 3)

    texts = [{"text": script["hook_text"], "start": 0.0, "end": round(min(max(ends[0], 2.6), 3.6), 2), "style": "hook", "y": 330}]
    if ang["dramatised"]:
        texts.append({"text": "Dramatised story", "start": 0.0, "end": 6.5, "style": "small", "y": 540, "size": 36, "color": [225, 225, 225]})
    if ang.get("labels"):
        k = 0
        for i in range(first_proof, pay):
            k += 1
            texts.append({"text": f"*{k}*", "start": round(bounds[i], 2), "end": round(bounds[i + 1], 2), "style": "num", "y": 300})
            texts.append({"text": lines[i]["label"], "start": round(bounds[i] + 0.05, 2), "end": round(bounds[i + 1], 2), "style": "label", "y": 470})
    wfile = f"{run}/voice/words.json"
    jdump([[w[0], round(w[1], 3), round(w[2], 3)] for w in words], wfile)
    hook_text_end = texts[0]["end"]
    music = []
    if len(ang["music"]) == 1:
        f, v = ang["music"][0]
        music.append({"file": f"{MUSIC}/{f}", "from": 0, "dur": total, "at": 0, "vol": v, "fadein": 0.5, "fadeout": 1.2})
    else:
        (f1, v1), (f2, v2) = ang["music"]
        sw = round(bounds[pay] - 1.0, 2)
        music.append({"file": f"{MUSIC}/{f1}", "from": 0, "dur": sw + 1.0, "at": 0, "vol": v1, "fadein": 0.6, "fadeout": 1.2})
        music.append({"file": f"{MUSIC}/{f2}", "from": 0, "dur": round(total - sw, 2), "at": sw, "vol": v2, "fadein": 1.2, "fadeout": 1.0})
    sfx = [{"file": f"{FX}/whoosh.wav", "at": round(max(0, bounds[first_proof] - 0.3), 2), "len": 1.0, "vol": 0.3},
           {"file": f"{FX}/plunk.wav", "at": card_at, "len": 1.5, "vol": 0.45}]
    t = 0.0
    for s in shots:
        if s.get("kind") == "app" and s["id"] in ("use-photo", "chat-send", "lion-review", "roll-pick"):
            sfx.append({"file": "synth:tap", "at": round(t + min(0.6, s["dur"] / 2), 2), "vol": 0.5})
        t += s["dur"]
    if ang.get("labels"):
        for i in range(first_proof, pay):
            sfx.append({"file": "synth:pop", "at": round(bounds[i], 2), "vol": 0.45})
    edit = {"name": "promo", "out": f"{run}/out/promo.mp4", "dur": total, "shots": [{k: v for k, v in s.items() if k not in ("kind", "id")} for s in shots],
            "texts": texts,
            "captions": {"words": wfile, "y": CAP_Y, "mute": [[0, hook_text_end]]},
            "audio": {"voice_file": f"{run}/voice/promo.mp3", "voice": [{"from": 0, "to": round(voice_dur, 3), "at": V0}], "music": music, "sfx": sfx}}
    meta_shots = [{"at": round(sum(x["dur"] for x in shots[:i]), 2), "dur": s["dur"], "kind": s.get("kind"), "id": s.get("id") or os.path.basename(s["src"])} for i, s in enumerate(shots)]
    return edit, meta_shots, rows, {"card_at": card_at, "total": total, "first_proof_at": bounds[first_proof], "footage": [s["id"] for s in shots if s.get("kind") == "footage"]}


# ---------------- QC ----------------

def qc(out, edit, meta_shots, words_ok, script, angle, info):
    ch = []
    def add(name, ok, detail):
        ch.append({"check": name, "ok": bool(ok), "detail": detail})
    pr = json.loads(subprocess.check_output([C.FFPROBE, "-v", "error", "-show_entries", "stream=codec_type,codec_name,width,height,r_frame_rate:format=duration:format_tags",
                                             "-of", "json", out]).decode())
    v = next(s for s in pr["streams"] if s["codec_type"] == "video")
    a = [s for s in pr["streams"] if s["codec_type"] == "audio"]
    dur = float(pr["format"]["duration"])
    add("format 1080×1920, 30 fps, H.264 + AAC", v["width"] == 1080 and v["height"] == 1920 and v["r_frame_rate"] == "30/1" and v["codec_name"] == "h264" and a and a[0]["codec_name"] == "aac",
        f'{v["width"]}×{v["height"]} {v["r_frame_rate"]} {v["codec_name"]}/{a[0]["codec_name"] if a else "-"}')
    add("length 20–40 s", 20 <= dur <= 40.5, f"{dur:.1f} s")
    tags = {k.lower(): x for k, x in (pr["format"].get("tags") or {}).items()}
    add("no creation/location metadata", not any(k in tags for k in ("creation_time", "location", "com.apple.quicktime.location.iso6709")), ", ".join(tags) or "none")
    i, tp = C.loudness(out)
    add("loudness −14 LUFS ±1", abs(i + 14) <= 1.0, f"{i:.1f} LUFS")
    add("true peak ≤ −1 dBTP", tp <= -1.0, f"{tp:.1f} dBTP")
    add("voice present (one take, ≥ 90 % of words timed)", words_ok >= 0.9, f"{words_ok:.0%} of words matched in the alignment")
    hk = info.get("hook")
    if hk:  # (lane C34-HOOKS: the 0–5 s hook's own QC; a generated opener is allowed and disclosed in the captions)
        add("hook QC (frame 1, motion, text size, sound at 0, vision, true claim)", hk.get("usable", hk["ok"]), f'"{hk["caption"]}" ({hk["kind"]}, {hk["dur"]:.1f} s, score {hk["score"].get("avg")}); '
            + "; ".join(c["check"] for c in hk["qc"] if not c["ok"]) or "all passed")
        real = sum(max(0.0, min(5.0, s["at"] + s["dur"]) - s["at"]) for s in meta_shots if s["kind"] in ("footage", "photo", "hook-real", "hook-generated") and s["at"] < 5.0)
        add("first 5 s: hook + real footage", real / 5.0 >= 0.8, f"{real / 5.0:.0%}")
    else:
        real = sum(max(0.0, min(5.0, s["at"] + s["dur"]) - s["at"]) for s in meta_shots if s["kind"] in ("footage", "photo") and s["at"] < 5.0)
        add("first 5 s ≥ 80 % real footage", real / 5.0 >= 0.8, f"{real / 5.0:.0%}")
        add("frame 0: hook text over real footage", edit["texts"][0]["start"] == 0 and meta_shots[0]["kind"] in ("footage", "photo"), f'"{edit["texts"][0]["text"]}" over {meta_shots[0]["id"]}')
    bad = [t["text"] for t in edit["texts"] if t.get("y", 0) > 1920 - 300]
    add("no text in the bottom 300 px (platform UI)", not bad and CAP_Y < 1920 - 300, ", ".join(bad) or f"captions at y {CAP_Y}")
    probs = check_script(script, angle, clips())
    add("script rules (structure, budget, claims vs clips, words for children)", not probs, "; ".join(probs) or "ok")
    if ANGLES[angle]["dramatised"]:
        add("'Dramatised story' on screen", any(t["text"] == "Dramatised story" for t in edit["texts"]), "0–6.5 s")
    dark = []
    for s in meta_shots:
        if s["kind"] == "card":
            continue
        t = s["at"] + s["dur"] / 2
        y = subprocess.run([C.FFMPEG, "-hide_banner", "-nostats", "-ss", f"{t:.2f}", "-i", out, "-frames:v", "1", "-vf", "signalstats,metadata=print", "-f", "null", "-"],
                           capture_output=True, text=True).stderr
        lo, hi = re.search(r"YMIN=([\d.]+)", y), re.search(r"YMAX=([\d.]+)", y)
        # (the app is dark-themed: a dark frame is fine as long as something in it is bright; black or blown-out is not)
        if lo and hi and (float(hi.group(1)) < 60 or float(lo.group(1)) > 200):
            dark.append(f"{s['id']} Y{float(lo.group(1)):.0f}–{float(hi.group(1)):.0f}")
    add("picture exposure (each shot's middle frame not black or blown out)", not dark, ", ".join(dark) or "ok")
    return all(x["ok"] for x in ch), ch


# ---------------- deliver ----------------

def kebab(s):
    return re.sub(r"[^a-z0-9]+", "-", s.lower()).strip("-")


def credit_line(angle):
    ang = ANGLES[angle]
    tracks = " and ".join(f'"{f[:-4].replace("_", " ")}"' for f, _ in ang["music"])
    extra = ' Photo: "Ludo the golden retriever" by Kabletoen (Wikimedia Commons, CC0).' if ang["opener"] == "dog" else ""
    return f"Music: {tracks} by Kevin MacLeod (incompetech.com), CC BY 4.0. Voice: ElevenLabs (AI voice). Footage: our own; app screens from AnimalDex.{extra}"


def motto_endcard():
    """The end card with the motto under the store badges (owner 12-10: the motto is the sign-off, nothing else is a tagline).
    Built once from the base card and reused; rebuilt whenever the base card is newer. Falls back to the plain card."""
    try:
        if os.path.exists(ENDCARD_MOTTO) and os.path.getmtime(ENDCARD_MOTTO) >= os.path.getmtime(ENDCARD):
            return ENDCARD_MOTTO
        from PIL import Image, ImageDraw, ImageFont
        img = Image.open(ENDCARD).convert("RGB")
        d = ImageDraw.Draw(img)
        font = ImageFont.truetype(f"{C.REPO}/public/video-fonts/BarlowCondensed-ExtraBold.ttf", 76)
        w = d.textlength(C.MOTTO.upper(), font=font)
        d.text(((img.width - w) / 2, 1490), C.MOTTO.upper(), font=font, fill=(255, 255, 255))
        img.save(ENDCARD_MOTTO)
        return ENDCARD_MOTTO
    except Exception as e:  # never lose a post over a sign-off line
        print("motto end card not made, plain card used:", e)
        return ENDCARD


def captions_md(angle, script, slug, hook_kind=None):
    ang = ANGLES[angle]
    credit = credit_line(angle)
    dram = "\nDramatised story." if ang["dramatised"] else ""
    if hook_kind == "generated":  # platform rules: realistic AI-generated footage is disclosed (and the post's AI label set)
        dram += "\nOpening shot AI-generated from our own footage."
    tags = " ".join(script["hashtags"])
    tiktok = f'{script["caption_hook"]}{dram}\n\n{script["caption_question"]}\nFree on iPhone & Android: animaldex.app/get/tiktok\n{C.MOTTO}\n\n{credit}\n\n{tags}'
    insta = f'{script["caption_hook"]}{dram}\n\n{script["caption_question"]}\nFree on iPhone & Android: AnimalDex. Link in bio.\n{C.MOTTO}\n\n{credit}\n\n{tags}'
    yt_title = script["title"][:60] + " #shorts"
    yt = f'{script["caption_hook"]}{dram}\nAnimalDex is free on iPhone & Android: https://animaldex.app/get/youtube\n{C.MOTTO}\n\n{credit}\n\n{tags} #shorts'
    return (f'# Post captions: "{script["title"]}" (AnimalDex app)\n\nMade automatically (lane C34-AUTOCONTENT), angle `{angle}`.'
            + (" A dramatised story: the narrator is an AI voice and the story is made up; the app screens are real." if ang["dramatised"] else " The app screens are real recordings; the narrator is an AI voice.")
            + f'\n\n## TikTok\n```\n{tiktok}\n```\n\n## Instagram (Reels)\n```\n{insta}\n```\n\n## YouTube Shorts\nTitle ({len(yt_title)}/100):\n```\n{yt_title}\n```\nDescription:\n```\n{yt}\n```\n')


def script_md(angle, script, rows, meta_shots, checks, info, voice_name):
    out = [f'# "{script["title"]}": app promo, angle `{angle}` · {info["total"]:.1f} s (made automatically)', "",
           f'- **Voice:** ElevenLabs eleven_v3, "{voice_name}" (`{ANGLES[angle]["voice"]}`), the narrator of this angle.',
           f'- **Hook text:** {script["hook_text"]}', f'- **Credit:** {credit_line(angle)}', "",
           "## Lines", "", "| Part | Line | Clips |", "|---|---|---|"]
    for l in script["lines"]:
        out.append(f'| {l["part"]} | {l["text"]} | {", ".join(l["clips"])}{" · " + l["label"] if l["label"] else ""} |')
    out += ["", "## Shots", "", "| Time (s) | Kind | Source |", "|---|---|---|"]
    for s in meta_shots:
        out.append(f'| {s["at"]:.1f}–{s["at"] + s["dur"]:.1f} | {s["kind"]} | {s["id"]} |')
    out += ["", "## QC", "", "| Check | OK | Detail |", "|---|---|---|"] + [f'| {c["check"]} | {"yes" if c["ok"] else "**NO**"} | {c["detail"]} |' for c in checks]
    return "\n".join(out) + "\n"


# ---------------- make ----------------

def make(angle=None, dest=None, enqueue=False):
    day = C.wib_day()
    if C.videos_made_today() >= C.VIDEOS_DAY_CAP:
        raise C.CapHit(f"{C.VIDEOS_DAY_CAP} videos already made today")
    left, _ = C.el_budget_left()
    if left < 560:
        raise C.CapHit(f"ElevenLabs: {left} characters left today (a promo needs ≤ 520)")
    angle = pick_angle(angle)
    ang = ANGLES[angle]
    run = f"{C.HOME}/runs/promo-{day}-{angle}"
    os.makedirs(f"{run}/voice", exist_ok=True)
    rnd = random.Random(f"{day}-{angle}")
    cl = clips()
    plan = jload(f"{run}/plan.json")
    if not plan:
        head, tail = footage_plan(angle, rnd)
        plan = {"angle": angle, "head": head, "tail": tail}
        jdump(plan, f"{run}/plan.json")
    head, tail = plan["head"], plan["tail"]
    C.log("promo", angle, "footage", [h.get("id", "photo") for h in head])
    script = jload(f"{run}/script.json")
    hook = promo_hook(run, angle, head, tail, cl, script)
    if not script:
        last = None
        for model in ("claude-haiku-5-5", "claude-haiku-5-5", "claude-sonnet-5-5"):
            s = write_script(angle, rnd, head, tail, cl, model, hook=hook)
            probs = check_script(s, angle, cl)
            C.log("script", model, "problems:", probs or "none")
            if not probs:
                script = s
                break
            last = s
        if not script:
            raise RuntimeError(f"no usable promo script: {check_script(last, angle, cl)}")
        jdump(script, f"{run}/script.json")
    mp3 = f"{run}/voice/promo.mp3"
    if not os.path.exists(mp3 + ".align.json"):
        text = " ".join(l["text"].strip() for l in script["lines"])
        C.el_speak(ang["voice"], text, mp3, f"promo {angle}", seed=ang["seed"], stability=0.5, fallback_voice_id="JBFqnCBsd6RMkjVDRZzb")
    al = jload(mp3 + ".align.json")
    words, ok_frac = word_times(al, script["lines"])
    vdur = C.probe_duration(mp3)
    edit, meta_shots, rows, info = build_edit(run, angle, script, words, head, tail, cl, vdur)
    if hook:
        apply_hook(edit, meta_shots, info, hook)
    jdump(edit, f"{run}/edit.json")
    os.makedirs(f"{run}/out", exist_ok=True)
    with open(f"{run}/render.log", "w") as f:
        subprocess.run(["bash", C.HEAVY, "nice", "-n", "10", sys.executable, f"{C.TOOLS}/promo_edit.py", f"{run}/edit.json"], check=True, env={**os.environ, "PROMO_ROOT": run}, stdout=f, stderr=subprocess.STDOUT)
    out = edit["out"]
    ok, checks = qc(out, edit, meta_shots, ok_frac, script, angle, info)
    title = script["title"].strip().rstrip(".")
    slug = f"app-{kebab(title)}"[:60].strip("-")
    dest = dest or f"{C.HOME}/out"
    d = f"{dest}/{slug}"
    os.makedirs(d, exist_ok=True)
    shutil.copy(out, f"{d}/{slug}_9x16.mp4")
    poster_t = max(0.5, info["first_proof_at"] + 1.0)
    subprocess.run([C.FFMPEG, "-hide_banner", "-loglevel", "error", "-y", "-ss", "0.6", "-i", out, "-frames:v", "1", "-q:v", "2", f"{d}/{slug}_9x16_poster.jpg"], check=True)
    open(f"{d}/captions.md", "w").write(captions_md(angle, script, slug, hook and hook["kind"]))
    voice_name = C.PROMO_VOICES.get(ang["voice"], ang["voice"])
    open(f"{d}/script.md", "w").write(script_md(angle, script, rows, meta_shots, checks, info, voice_name))
    jdump({"angle": angle, "script": script, "checks": checks, "shots": meta_shots, "info": info, "poster_alt_at": poster_t,
           "ai_generated_opener": bool(hook and hook["kind"] == "generated")}, f"{d}/qc.json")
    C.ledger({"kind": "video", "what": f"app promo {slug}", "ok": ok, "path": d})
    h = [x for x in history() if not (x["day"] == day and x["angle"] == angle)]  # (a re-render replaces its own entry)
    h.append({"day": day, "angle": angle, "lead": ang["lead"], "slug": slug, "qc": ok, "footage": info["footage"],
              "hook": hook and {"caption": hook["cand"]["caption"], "kind": hook["kind"], "ok": hook["ok"]}})
    jdump(h, f"{STATE}/promo-history.json")
    C.log("QC", "PASS" if ok else "FAIL", json.dumps([x for x in checks if not x["ok"]]))
    if ok and enqueue:
        C.run(["node", f"{C.TOOLS}/queue/enqueue-q.mjs", "--queue", "app-promo", dest, slug])
    return {"ok": ok, "dir": d, "slug": slug, "checks": checks}


def rehook(src_run, out_dir):
    """Proof tool (lane C34-HOOKS): the same promo (its plan, script and voice, no new script or voiceover) with the
    new 0–5 s hook in front, rendered to out_dir. No history, no queue, no video count; the hook's own spend is logged."""
    import shutil as _sh
    angle = jload(f"{src_run}/plan.json")["angle"]
    ang = ANGLES[angle]
    run = os.path.abspath(out_dir)
    os.makedirs(f"{run}/voice", exist_ok=True)
    for f in ("plan.json", "script.json"):
        _sh.copy(f"{src_run}/{f}", f"{run}/{f}")
    for f in os.listdir(f"{src_run}/voice"):
        _sh.copy(f"{src_run}/voice/{f}", f"{run}/voice/{f}")
    plan, script, cl = jload(f"{run}/plan.json"), jload(f"{run}/script.json"), clips()
    head, tail = plan["head"], plan["tail"]
    hook = promo_hook(run, angle, head, tail, cl, script)
    mp3 = f"{run}/voice/promo.mp3"
    words, ok_frac = word_times(jload(mp3 + ".align.json"), script["lines"])
    edit, meta_shots, rows, info = build_edit(run, angle, script, words, head, tail, cl, C.probe_duration(mp3))
    if hook:
        apply_hook(edit, meta_shots, info, hook)
    edit["out"] = f"{run}/out/promo.mp4"
    edit["name"] = "promo-" + os.path.basename(run)
    jdump(edit, f"{run}/edit.json")
    os.makedirs(f"{run}/out", exist_ok=True)
    with open(f"{run}/render.log", "w") as f:
        subprocess.run(["bash", C.HEAVY, "nice", "-n", "10", sys.executable, f"{C.TOOLS}/promo_edit.py", f"{run}/edit.json"], check=True, env={**os.environ, "PROMO_ROOT": run}, stdout=f, stderr=subprocess.STDOUT)
    ok, checks = qc(edit["out"], edit, meta_shots, ok_frac, script, angle, info)
    open(f"{run}/captions.md", "w").write(captions_md(angle, script, "proof", hook and hook["kind"]))
    open(f"{run}/script.md", "w").write(script_md(angle, script, rows, meta_shots, checks, info, C.PROMO_VOICES.get(ang["voice"], ang["voice"])))
    jdump({"angle": angle, "checks": checks, "shots": meta_shots, "info": info, "ai_generated_opener": bool(hook and hook["kind"] == "generated")}, f"{run}/qc.json")
    C.log("rehook", run, "QC", "PASS" if ok else "FAIL", [c["check"] for c in checks if not c["ok"]])
    return {"ok": ok, "out": edit["out"], "hook": hook and hook["cand"]["caption"]}


if __name__ == "__main__":
    C.set_backend_from_argv()  # --llm api|session (owner 12-12): daily.sh runs api, hand runs default to session tokens
    cmd = sys.argv[1] if len(sys.argv) > 1 else "pick"
    arg = lambda n, d=None: sys.argv[sys.argv.index(n) + 1] if n in sys.argv else d
    if cmd == "pick":
        a = pick_angle(arg("--angle"))
        head, tail = footage_plan(a, random.Random(f"{C.wib_day()}-{a}"))
        print(a, ANGLES[a]["lead"], [h.get("id", "photo") for h in head], [t.get("id", "photo") for t in tail])
    elif cmd == "rehook":
        print(json.dumps(rehook(arg("--run"), arg("--out"))))
    elif cmd == "make":
        try:
            r = make(angle=arg("--angle"), dest=arg("--out"), enqueue="--enqueue" in sys.argv)
            print(json.dumps({k: r[k] for k in ("ok", "dir", "slug")}))
        except C.CapHit as e:
            C.log("CAP", e)
            sys.exit(0)
