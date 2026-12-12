"""Ark story v2 (lane C34-VIRAL, owner 12-12: "more action, more character, more suspense, simpler storytelling, hook after
hook"). Used by arkstory.py when AC_STORY_V=2 (the default once verified). Same census, picking, harness and voices as v1;
new beats, camera takes, script principles, edit and QC.

Shape (principles, not a template: the model writes every word, the picture decides the beats):
  cold     0–~1.6 s  the decisive moment itself (slow motion, low hero angle) under the hook: a question or true claim,
                     at most 6 huge words, an impact sound on frame 1
  back     ~1.2 s    the jump back (the model's own words, like "Ten minutes earlier…"), over a wide establishing shot
  setup → try → react → turn → build → act → payoff → lesson
                     each shot at most 3 s, each beat ending on a new question, obstacle or reversal; the act is a speed
                     ramp (real time → slow → real time) with a flash and a jolt on the strike; the lesson is said over
                     the last action and the card is a 2.4 s button.
Cast: a second character (a rival, the prey, a partner) gets its own voice and lines when the episode has one on screen.
"""
import collections, json, math, os, re, subprocess, sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import common as C

CARD_S = 2.4          # the lesson card's time on screen (owner: at most 3 s)
SHOT_MAX = 3.0        # longest shot (the decisive ramp may run to 4.5)
TARGET = (20, 32)

# Camera takes (steady camera, relative to the animal's heading at the start; distances in body lengths). Shot grammar:
#   W  wide establishing (where we are), slightly high          M  medium, eye level
#   C  close-up on the face for spoken lines (low, near)        L  low-angle hero, long lens (the threat, the chase)
#   S1 the try in slow motion (0.25), low                       S2 the decisive moment in slow motion (0.25), low, long lens
#   H  the closing wide, rising
TAKES2 = {
    "W": {"lengths": 15, "lengths1": 12.5, "polar0": 1.30, "polar1": 1.36, "azimuth0": 1.10, "azimuth1": 1.40, "steady": 1.0, "fov": 50},
    "M": {"lengths": 6.0, "lengths1": 5.2, "polar0": 1.42, "polar1": 1.43, "azimuth0": -1.20, "azimuth1": -1.00, "steady": 0.8},
    "C": {"lengths": 2.6, "lengths1": 2.2, "polar0": 1.50, "polar1": 1.50, "azimuth0": 0.55, "azimuth1": 0.70, "steady": 0.6, "lift_len": 0.15, "fov": 30},
    "L": {"lengths": 7.0, "lengths1": 6.0, "polar0": 1.56, "polar1": 1.55, "azimuth0": -0.45, "azimuth1": -0.25, "steady": 0.5, "fov": 24},
    "S": {"lengths": 5.0, "lengths1": 4.2, "polar0": 1.53, "polar1": 1.53, "azimuth0": 1.30, "azimuth1": 1.45, "steady": 0.5, "fov": 28},
    "H": {"lengths": 10, "lengths1": 14, "polar0": 1.22, "polar1": 1.10, "azimuth0": 2.40, "azimuth1": 2.70, "steady": 1.2},
}


# ---------------- beats ----------------

def beats_v2(c, pick, all_keys, describe, EAT):
    """The beats in film order with their source windows (absolute world seconds), the takes to cut each from (best
    first) and word budgets. `pick` = arkstory.choose_story's {try, act, eps, kind}."""
    try_k, act_k, eps = pick["try"], pick["act"], pick["eps"]
    keys = [k for e in eps for k in all_keys(e)]
    eats = [(k["a0"], k["a1"]) for k in keys if k["b"] in EAT]
    def clear_end(t):
        nxt = [e0 for e0, e1 in eats if e0 >= t - 0.05]
        return min(nxt) if nxt else 1e18
    def after_eat(t):
        for e0, e1 in eats:
            if e0 - 0.05 <= t < e1:
                return e1 + 0.25
        return t
    hunt = pick.get("kind") == "hunt"
    strike = act_k["a0"] + min(0.6, max(0.2, (act_k["a1"] - act_k["a0"]) / 2))
    B = []
    # the cold open: the decisive moment (ending on the strike; the catch itself is left for the act's beat)
    B.append({"id": "cold", "takes": ["S2", "L"], "a0": strike - 0.45, "a1": strike + 0.0, "voice": False, "slow": True})
    B.append({"id": "back", "takes": ["W", "M"], "a0": try_k["a0"] - 4.0, "a1": try_k["a0"] - 2.6, "voice": False})
    B.append({"id": "setup", "takes": ["M", "C", "W"], "a0": try_k["a0"] - 2.8, "a1": try_k["a0"] + 0.1, "voice": True, "words": (4, 8)})
    t1 = min(try_k["a0"] + 0.9, try_k["a1"] + 0.2, clear_end(try_k["a0"]) - 0.1)
    B.append({"id": "try", "takes": ["S1", "L"], "a0": try_k["a0"] - 0.15, "a1": t1, "voice": True, "words": (1, 5), "slow": True})
    r0 = after_eat(t1)
    r1 = min(r0 + 2.4, clear_end(r0) - 0.1)
    if r1 - r0 < 1.2:
        r0, r1 = try_k["a0"] - 2.2, try_k["a0"] - 0.2
    B.append({"id": "react", "takes": ["C", "M"], "a0": r0, "a1": r1, "voice": True, "words": (3, 6)})
    lead1 = act_k["a0"] - 2.4
    lead0 = max(after_eat(max(r1 + 0.4, lead1 - 3.0)), lead1 - 3.0)
    if lead1 - lead0 < 2.0:
        lead0, lead1 = act_k["a0"] - 5.4, act_k["a0"] - 2.4
    B.append({"id": "turn", "takes": ["L", "M", "W"], "a0": lead0, "a1": lead1, "voice": True, "words": (5, 9), "power": True})
    B.append({"id": "build", "takes": ["C", "L"], "a0": act_k["a0"] - 2.3, "a1": act_k["a0"] - 0.35, "voice": True, "words": (1, 4), "whisper": True})
    e1 = min(act_k["a0"] + 1.4, act_k["a1"] + 0.3, clear_end(act_k["a0"]) - 0.15) if not hunt else min(act_k["a1"] + 0.4, strike + 1.0)
    B.append({"id": "act", "takes": ["S2", "L"], "a0": act_k["a0"] - 0.5, "a1": max(e1, strike + 0.3), "voice": True, "words": (1, 2), "slow": True, "now": True, "decisive": True, "strike": strike})
    p0 = after_eat(e1 + 0.1)
    p1 = min(p0 + 2.6, clear_end(p0) - 0.1, eps[-1]["t1"] + 2.5)
    if p1 - p0 < 1.6:
        p0, p1 = act_k["a0"] - 2.0, e1
    B.append({"id": "payoff", "takes": ["M", "W", "C"], "a0": p0, "a1": p1, "voice": True, "words": (3, 7)})
    B.append({"id": "lesson", "takes": ["H", "W"], "a0": p0, "a1": p0 + 2.5 + CARD_S / 0.5, "voice": True, "words": (6, 10), "lesson": True})
    for b in B:
        b["shows"] = describe(keys, b["a0"], b["a1"])
    return {"try": try_k, "act": act_k, "eps": eps, "beats": B, "kind": pick.get("kind", "hunt"), "strike": strike}


def make_plans_v2(run, c, story, cast=()):
    """Harness plans for the v2 takes (W/M/C/L per episode over its beats ±1.5 s; S1/S2 slow motion; H). Returns
    {take: {src, a0, a1, speed}}. `cast`: id prefixes of other characters logged on screen each half second."""
    os.makedirs(f"{run}/plans", exist_ok=True)
    eps = story["eps"]
    length = max(0.15, eps[0]["length"] or 0.5)
    def plan(name, take, a0, a1, speed=1.0):
        t = dict(TAKES2[take])
        lift = t.pop("lift_len", 0) * length
        cam = {"follow": True, "distance": round(t["lengths"] * length, 3), "ease": 0.12, "lift": round(lift, 3), **t}
        near = None
        for ep in eps:
            for k in ep["keys"]:
                if k.get("from") and near is None and ep["t0"] + k["t1"] >= a0:
                    near = k["from"]
        p = {"name": f"{c['slug']}-{name}", "hours": 10, "island": c["island"], "id": c["id"][:8], "start": round(a0, 2),
             "seconds": round((a1 - a0) / speed, 2), "speed": speed, "preroll": 2, "headingAt": 0.5, "cast": list(cast), "camera": cam}
        if near:
            p["near"] = near
        json.dump(p, open(f"{run}/plans/{p['name']}.json", "w"), indent=1)
        return p["name"]
    groups = collections.defaultdict(list)
    for bt in story["beats"]:
        mid = (bt["a0"] + bt["a1"]) / 2
        i = min(range(len(eps)), key=lambda i: 0 if eps[i]["t0"] - 15 <= mid <= eps[i]["t1"] + 10 else min(abs(mid - eps[i]["t0"]), abs(mid - eps[i]["t1"])))
        bt["ep"] = i
        groups[i].append(bt)
    shots = {}
    for i, bts in groups.items():
        bts = [b for b in bts if b["id"] not in ("lesson", "cold")]
        if not bts:
            continue
        a0 = min(x["a0"] for x in bts) - 1.5
        a1 = max(x["a1"] for x in bts) + 1.5
        for take in ("W", "M", "C", "L"):
            shots[f"{take}{i}"] = {"src": plan(f"{take.lower()}{i}", take, a0, a1), "a0": a0, "a1": a1, "speed": 1.0}
    les = next(b for b in story["beats"] if b["id"] == "lesson")
    shots["H"] = {"src": plan("h", "H", les["a0"] - 0.5, les["a1"] + 0.5), "a0": les["a0"] - 0.5, "a1": les["a1"] + 0.5, "speed": 1.0}
    for bt in story["beats"]:
        if bt["id"] in ("try", "act"):
            key = "S1" if bt["id"] == "try" else "S2"
            s0, s1 = bt["a0"] - 1.0, bt["a1"] + 0.6
            shots[key] = {"src": plan(key.lower(), "S", s0, s1, 0.25), "a0": s0, "a1": s1, "speed": 0.25}
    for bt in story["beats"]:
        bt["takes"] = [t if t in ("S1", "S2", "H") else f"{t}{bt['ep']}" for t in bt["takes"]]
    return shots


# ---------------- script ----------------

HOOKS = ("HOOK AFTER HOOK (owner 12-12). The film is 20–32 seconds and must be impossible to swipe away.\n"
         "- First decide the PREMISE: one simple sentence a child could repeat: what the animal wants, what stands in its way, "
         "the twist, how it ends. Every line serves that one premise. No side plots, no scene-setting for its own sake.\n"
         "- The HOOK (on screen over the cold open, which shows the decisive moment itself): at most 6 words, a question or a "
         "provocative but TRUE claim about this animal that makes people argue in the comments. Never generic ('Watch this!', "
         "'You won't believe…'), never the lesson, never a claim the picture or the species facts don't support.\n"
         "- The JUMP BACK: at most 4 words that take the viewer back to before the moment (your own words for this film).\n"
         "- RE-HOOK every beat: each line ends on a new question, obstacle or reversal, or answers the last question only in "
         "part. The viewer should always be waiting for something.\n"
         "- CHARACTER: the animal has a clear, consistent personality drawn from its species (its lesson, how it really lives, "
         "its size and its habits) and from this moment. Let it show in word choice and attitude (cocky, anxious, proud, "
         "patient, grumpy, playful…). If a second character is on screen, it has its own contrasting personality and talks "
         "back: short, sharp exchanges beat narration. Rivalry may tease (family-friendly trash talk), never cruel.\n"
         "- PLAIN WORDS: short sentences, words a 7-year-old knows, one idea per line. Spoken, not written.\n"
         "- Lines must match the picture of their beat (the acts listed): never describe an action the beat does not show.")


def write_script_v2(run, c, story, voice_pool, cast_info=None, model="claude-haiku-5-5", backend=None):
    from pydantic import BaseModel, Field
    from typing import List, Optional

    class Line(BaseModel):
        beat: str
        speaker: str = Field(description="'A' for the main animal, 'B' for the second character (only if there is one)")
        text: str = Field(description="what is said, first person, with ElevenLabs v3 performance tags in [brackets]")

    class Script(BaseModel):
        premise: str
        personality_a: str
        personality_b: Optional[str] = None
        hook_text: str
        jump_back: str
        title: str
        hook: str
        lines: List[Line]
        card_lesson: List[str]
        post_lesson: str
        hashtags: List[str]
        voice_id: Optional[str] = None
        voice_why: Optional[str] = None

    beats = [b for b in story["beats"] if b["voice"]]
    hunt = story.get("kind", "hunt") == "hunt"
    rows = []
    for b in beats:
        extra = ""
        if b.get("power"):
            extra = " The turn: the lesson's idea comes in as the new way to try; hint, keep the proof for the act."
        if b.get("whisper"):
            extra = " Near silence before the moment: a whisper, one to four words, in this animal's own way of waiting."
        if b.get("now"):
            extra = (" The decisive moment, shown in slow motion: one or two words, a release (for a strike, a single sharp word)." if hunt else
                     " The moment it does it: one or two happy, fitting words (not a strike).")
        if b.get("lesson"):
            extra = " Said over the last action, right before the lesson card: the moral as advice to the viewer, in its own voice, in character."
        rows.append(f"- beat `{b['id']}` ({'slow motion, ' if b.get('slow') else ''}about {min(SHOT_MAX, b['a1'] - b['a0']):.1f} s): on screen: {b['shows']}. Words: {b['words'][0]}–{b['words'][1]}.{extra}")
    cast_txt = ""
    if cast_info:
        cast_txt = (f"\nSecond character on screen: {cast_info['name']} ({cast_info.get('role', 'rival')}). It may speak as speaker 'B' in any beat "
                    f"where it is seen ({cast_info.get('seen', 'most beats')}); give it 1–3 short lines in all. Its lesson: {cast_info.get('power', '')}.\n")
    system = ("You write the voice lines for short vertical AnimalDex Ark films: Ark animals (AI characters) in a real 3D "
              "simulation act out a tiny made-up story; the lesson is the animal's own. Warm, funny, tense, never preachy. "
              "Original words only (no lyrics, quotes, catchphrases). Never claim the story really happened. ElevenLabs v3 tags "
              "in square brackets, sparingly ([excited], [whispers], [laughs], [frustrated], [proud], [softly], [intense], "
              "[short pause]); tags are never spoken. Keep each line inside its word budget.\n\n" + HOOKS)
    user = (f"Main animal (speaker A): {c['name']} ({c.get('scientific') or ''}), {c.get('kg') or '?'} kg, in the Ark's {c.get('zone') or ''} zone.\n"
            f"Its lesson: {c['power']}: \"{c['lesson']}\"" + (f" How it lives this lesson: {c['expression']}." if c.get("expression") else "") + "\n"
            + (f"How the Ark shows it: it {c['power_how']}.\n" if c.get("power_how") else "")
            + f"The Ark behaviour filmed: `{c['recipe']}`.{cast_txt}\n"
            f"The film opens on the decisive moment (the `act` beat's picture) under your hook, then jumps back.\n\n"
            f"Beats in order (one line each unless the second character answers; `beat` = the beat id):\n" + "\n".join(rows) + "\n\n"
            "Also write: `premise` (one sentence), `personality_a` (and `personality_b` if there is a second character): three or "
            "four words each; `hook_text` (at most 6 words, for the screen); `jump_back` (at most 4 words); `title` (2–4 words, no "
            "animal name); `hook` (the post caption's first line, first person, under 90 characters, a question the video answers); "
            "`card_lesson` (2–3 lines of at most 22 characters, the lesson in plain words); `post_lesson` (one plain sentence); "
            "`hashtags` (3–4, lower case, the animal first, ending with #AnimalDex)."
            + (f"\n\nThe main animal has no voice yet: choose `voice_id` from this list to fit its personality (say why in `voice_why`):\n{voice_pool}" if voice_pool else ""))
    s = C.llm_parse(f"script2 {c['slug']}", system, user, Script, model=model, max_tokens=4000, backend=backend)
    return s.model_dump()


def check_script_v2(s, story):
    probs = []
    got = collections.defaultdict(list)
    for l in s["lines"]:
        got[l["beat"]].append(l)
    for b in [b for b in story["beats"] if b["voice"]]:
        ls = [l for l in got.get(b["id"], []) if l.get("speaker", "A") == "A"] or got.get(b["id"], [])
        if not ls:
            probs.append(f"no line for {b['id']}")
            continue
        words = sum(len(re.sub(r"\[[^\]]*\]", " ", l["text"]).split()) for l in ls)
        lo, hi = b["words"]
        if words > hi + 3 or words < max(1, lo - 2):
            probs.append(f"{b['id']}: {words} words (want {lo}–{hi})")
    if len(s["hook_text"].split()) > 6:
        probs.append(f"hook_text over 6 words: {s['hook_text']}")
    if len(s["jump_back"].split()) > 4:
        probs.append(f"jump_back over 4 words: {s['jump_back']}")
    if any(len(x) > 24 for x in s["card_lesson"]) or not (2 <= len(s["card_lesson"]) <= 3):
        probs.append(f"card lines {s['card_lesson']}")
    if len(s["hook"]) > 100:
        probs.append("hook too long")
    for l in s["lines"]:
        t = re.sub(r"\[[^\]]*\]", "", l["text"])
        if re.search(r"\bpowers?\b", t, re.I) or re.search(r"\blyrics?\b", t, re.I):
            probs.append(f"banned word: {t}")
    return probs


# ---------------- words: timings from the voice ----------------

def word_times(align, t_from=0.0, t_to=1e9):
    """Words of a take (tags dropped) with their start/end in the take, from ElevenLabs' character alignment."""
    chars, st, en = align.get("chars", []), align.get("starts", []), align.get("ends", [])
    out, cur, a, b, tag = [], "", None, None, 0
    for ch, s0, e0 in zip(chars, st, en):
        if ch == "[":
            tag += 1
            continue
        if ch == "]":
            tag = max(0, tag - 1)
            continue
        if tag:
            continue
        if ch.isspace():
            if cur.strip():
                out.append({"w": cur.strip(), "t0": a, "t1": b})
            cur, a, b = "", None, None
            continue
        if a is None:
            a = s0
        cur += ch
        b = e0
    if cur.strip():
        out.append({"w": cur.strip(), "t0": a, "t1": b})
    return [w for w in out if w["t0"] is not None and t_from - 0.05 <= w["t0"] <= t_to + 0.05 and re.search(r"\w", w["w"])]


# ---------------- timeline ----------------

def build_timeline_v2(run, c, story, shots, script, takes, pick_window, music, beds_for, call, voices_ok=True):
    """Every beat placed: its shot(s) (≤ 3 s each; a beat that needs more is two shots from two takes), its voice, its
    word plates; the cold open, the jump back, the act's ramp, the lesson over the last action and the 2.4 s card.
    `takes` = {beat or beat:B: {from, to, span, words: [...], line}} (B: the second character's line in that beat).
    Returns (timeline, plates spec, report rows)."""
    tl_shots, voice, rows, phrases, flashes = [], [], [], [], []
    T = 0.0
    marks = {}
    beats = story["beats"]
    island = c["island"]

    def add_shot(b, shot, dur, speed=None, extra=None):
        nonlocal T
        s = {k: shot[k] for k in ("src", "in", "out", "grade", "dir", "x9")}
        s["desc"] = f"{b['id']}: {b['shows']} ({shot['take']})"
        s["speed_src"] = shot.get("speed_src", 1.0)
        if speed:
            s["speed"] = speed
        if extra:
            s.update(extra)
        tl_shots.append(s)
        rows.append({"beat": b["id"], "at": round(T, 2), "dur": round(dur, 2), "take": shot["take"], "score": shot["score"], "eat": shot.get("eat"), "shows": b["shows"]})
        T += dur

    def place_voice(key, at, b, style="line", gain=0):
        v = takes.get(key)
        if not v:
            return
        voice.append({"line": key.replace(":", "_"), "from": round(v["from"], 3), "to": round(v["to"], 3), "at": round(at, 3), **({"gain_db": gain} if gain else {})})
        ws = [{"w": w["w"], "t0": round(at + w["t0"] - v["from"], 3), "t1": round(at + w["t1"] - v["from"], 3)} for w in v["words"]]
        phrases.append({"id": key.replace(":", "_"), "words": ws, "style": style})

    for b in beats:
        g = "warm" if b["id"] in ("payoff", "lesson") else ("cool" if b["id"] in ("back", "setup") else "neutral")
        vA, vB = takes.get(b["id"]), takes.get(f"{b['id']}:B")
        span = (vA["span"] if vA else 0) + (vB["span"] + 0.25 if vB else 0)
        if b["id"] == "cold":
            shot = pick_window(story, shots, b, 1.6, island, run)
            shot["grade"] = "neutral"
            add_shot(b, shot, 1.6, extra={"decisive": True, "shake": [[1.15, 26, 0.45]]})
            phrases.append({"id": "hook", "words": [{"w": w, "t0": 0.0, "t1": 1.6} for w in script["hook_text"].split()], "style": "hook", "t0": 0.0, "t1": 1.6})
            flashes.append(1.15)
            marks["cold"] = (0, 1.6)
            continue
        if b["id"] == "back":
            shot = pick_window(story, shots, b, 1.2, island, run)
            shot["grade"] = g
            add_shot(b, shot, 1.2)
            phrases.append({"id": "back", "words": [{"w": w, "t0": 1.62, "t1": 2.75} for w in script["jump_back"].split()], "style": "hook", "t0": 1.62, "t1": 2.75})
            marks["back"] = (1.6, 1.2)
            continue
        if b["id"] == "act":
            # the ramp: real time into the strike (the slow take played 4x, its frames blended), the strike in slow motion
            # (a flash and a jolt), real time out
            shot = pick_window(story, shots, b, max(2.6, (b["a1"] - b["a0"]) / 0.25), island, run)
            s0 = shot["in"]
            strike_src = (b["strike"] - shot["a0"]) / 0.25 + shot["in"] - (b["a0"] - shot["a0"]) / 0.25 * 0 if False else shot["in"] + (b["strike"] - b["a0"]) / 0.25
            strike_src = min(max(strike_src, s0 + 0.8), shot["out"] - 0.4)
            lead_src = max(s0, strike_src - 1.6)   # 0.4 s of world before the strike, played in real time
            slow_end = min(shot["out"], strike_src + 2.4)
            out_end = min(shot["out"], slow_end + 1.6)
            T0 = T
            if lead_src - s0 > 0.1:
                add_shot(b, {**shot, "in": round(s0, 2), "out": round(lead_src, 2)}, (lead_src - s0) / 4, speed=4)
            st = T
            add_shot(b, {**shot, "in": round(lead_src, 2), "out": round(slow_end, 2)}, slow_end - lead_src,
                     extra={"decisive": True, "shake": [[round(strike_src - lead_src, 2), 30, 0.5]]})
            strike_t = st + (strike_src - lead_src)
            if out_end - slow_end > 0.2:
                add_shot(b, {**shot, "in": round(slow_end, 2), "out": round(out_end, 2)}, (out_end - slow_end) / 4, speed=4)
            marks["act"] = (T0, T - T0)
            marks["strike"] = strike_t
            flashes.append(round(strike_t, 2))
            if vA:
                place_voice(b["id"], max(T0 + 0.05, strike_t - 0.1 - vA["span"]), b, style="punch")
            continue
        if b["id"] == "lesson":
            need = max(2.0, (vA["span"] if vA else 2.5) + 0.4) + CARD_S
            shot = pick_window(story, shots, b, need, island, run)
            shot["grade"] = g
            T0 = T
            add_shot(b, shot, need, extra={"under_card": True})
            if vA:
                place_voice(b["id"], T0 + 0.15, b)
            marks["lesson"] = (T0, need)
            continue
        need = max(1.4, span + {"setup": 0.5, "react": 0.4, "turn": 0.5, "build": 0.6, "payoff": 0.6, "try": 0.3}.get(b["id"], 0.4))
        if b["id"] == "try":
            need = max(need, min(3.0, (b["a1"] - b["a0"]) / 0.25))
        T0 = T
        if need > SHOT_MAX + 0.05 and len(b["takes"]) > 1:
            # as many shots as keep each at most SHOT_MAX, from the beat's takes in turn (camera variety), each from its
            # share of the beat's window
            n = math.ceil(need / SHOT_MAX)
            part = need / n
            for k in range(n):
                a0 = b["a0"] + (b["a1"] - b["a0"]) * k / n
                a1 = b["a0"] + (b["a1"] - b["a0"]) * (k + 1) / n
                sh = pick_window(story, shots, {**b, "a0": a0, "a1": a1, "takes": b["takes"][k % len(b["takes"]):] + b["takes"][:k % len(b["takes"])]}, part, island, run)
                sh["grade"] = g
                add_shot(b, sh, part)
        else:
            shot = pick_window(story, shots, b, min(need, SHOT_MAX), island, run)
            shot["grade"] = g
            add_shot(b, shot, min(need, SHOT_MAX) if need <= SHOT_MAX + 0.05 else need)
        at = T0 + (0.1 if b["id"] != "build" else 0.35)
        if vA:
            place_voice(b["id"], at, b, gain=5 if b.get("whisper") else 0)
            at += vA["span"] + 0.25
        if vB:
            place_voice(f"{b['id']}:B", at, b)
        marks[b["id"]] = (T0, T - T0)
    END = round(T, 2)
    card_at = round(END - CARD_S, 2)
    strike = marks.get("strike", marks["act"][0] + 1.0)
    build_t = marks["build"][0]
    (pad, pfrom, pgain), (pay, yfrom, ygain) = music
    beds_l, bed_credit = beds_for
    mus = [{"file": pad, "from": pfrom, "at": 1.6, "dur": round(build_t + 0.6 - 1.6, 2), "gain_db": pgain, "fade_in": 1.5, "fade_out": 2.0},
           {"file": pay, "from": yfrom, "at": round(strike, 2), "dur": round(END - strike, 2), "gain_db": ygain, "fade_in": 0.2, "fade_out": 2.5}]
    beds = [{"file": f"proc/{f}", "from": 0.0, "at": 0.0, "dur": END, "gain_db": gg, "fade_in": 0.05, "fade_out": 1.5,
             "dips": [[round(build_t, 2), round(strike - 0.8, 2), -8], [round(strike - 0.8, 2), round(strike, 2), -17]]} for f, gg in beds_l]
    fx = [{"file": "hit", "at": 0.0, "gain_db": 2}, {"file": "whoosh", "at": 1.0, "gain_db": 2}, {"file": "hit", "at": 1.15, "gain_db": 3},
          {"file": "whoosh", "at": 1.55, "gain_db": 0},
          {"file": "whoosh", "at": round(strike - 0.8, 2), "gain_db": 3}, {"file": "hit", "at": round(strike, 2), "gain_db": 3},
          {"file": "whoosh", "at": round(marks["try"][0] + 0.3, 2), "gain_db": 0}]
    if call:
        fx += [{"file": "call", "at": round(marks["setup"][0] + 0.1, 2), "gain_db": -6, "pan": True, "l": 0.6, "r": 1.0}, {"file": "call", "at": round(card_at + 0.2, 2), "gain_db": 3}]
    plates = {"phrases": phrases, "flashes": flashes}
    tl = {"name": story["slug"], "story": "s", "end": END, "master": "2560x1920", "shots": tl_shots, "voice": voice, "fx": fx, "music": mus,
          "beds": beds, "card": {"at": card_at, "fade": 0.3}, "cold": True, "poster_at": round(marks["strike"] + 0.3, 2),
          "ark": {"island": island, "animal": c["id"][:8], "recipe": c["recipe"], "snapshot": f"live Ark public snapshot, {C.wib_day()}"}}
    credits = {"music": " and ".join(f'"{m["file"][:-4].replace("_", " ")}"' for m in mus), "nature": bed_credit}
    return tl, plates, rows, credits, marks


# ---------------- the shared 0–5 s hook (lane C34-HOOKS) ----------------

COLD_S = 1.6  # (the v2 films' own cold open: the decisive moment under the hook words, then the jump back)


def hook_films(run, films, *, flow, species, story, lesson, note, sources, cold=COLD_S, surface="social"):
    """The shared hook module (scripts/hooks) made from this film's own takes; when it passes its QC it replaces the film's
    own cold open (each film cut from its jump back, the hook cut in before it). Any failure keeps the films as built.
    sources: [(id, mp4 path, description)]. Returns ({film: hooked mp4}, record)."""
    try:
        sys.path.insert(0, f"{C.REPO}/scripts")
        import hooks as H
        from hooks import facts as HF
        srcs = [H.Source(id=i, path=p, desc=d, kind="ark") for i, p, d in sources if os.path.exists(p)]
        facts = HF.species_facts(name=species)
        ctx = H.HookContext(flow=flow, video_id=os.path.basename(run), species=species, facts=facts.get("facts", []), story=story,
                            surface=surface, lesson=lesson, species_profile_id=facts.get("id"), note=note, speak=None, allow_generated=False)
        hook = H.make_hook(ctx, srcs, f"{run}/hook")
        rec = {k: hook.get(k) for k in ("ok", "dur", "kind", "segment", "notes")}
        rec.update({"caption": (hook.get("cand") or {}).get("caption"), "claim": (hook.get("cand") or {}).get("claim")})
        if not hook.get("ok"):
            return {}, rec
        out = {}
        for f in films:
            if not f:
                continue
            body = f.replace(".mp4", ".body.mp4")
            subprocess.run(["nice", "-n", "10", C.FFMPEG, "-v", "error", "-y", "-ss", f"{cold:.3f}", "-i", f, "-threads", "4", "-c:v", "libx264", "-preset", "medium", "-crf", "18", "-c:a", "aac", "-b:a", "192k", body], check=True)
            hooked = f.replace(".mp4", ".hooked.mp4")
            H.prepend(hook, body, hooked)
            out[f] = hooked
        return out, rec
    except Exception as e:  # noqa: BLE001  (the films keep their own cold open)
        C.log(f"{flow} hook failed", repr(e)[:300])
        return {}, {"ok": False, "error": repr(e)[:300]}
