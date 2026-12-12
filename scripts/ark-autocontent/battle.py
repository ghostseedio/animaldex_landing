"""Encounter films from the Ark's own record (lane C34-VIRAL, owner 12-12): a real logged hunt, escape or contest,
replayed by the scene exactly as it happened and filmed by scripts/ark-replay-film.mjs (several takes on one clock), cut
into a 20–32 s two-voice film: hook on the decisive moment, jump back, both characters in character, the chase or the
contest, a speed-ramped strike, a brief outcome, the lesson over the last action, a 2.4 s card.

  python battle.py make --takes <dir from ark-replay-film.mjs> --out <dir> [--voyage voyage.json] [--no-hook] [--llm session]

Graphic content (owner 12-12, socials only): the takedown is shown at nature-documentary level, fast, with a flash on
impact; the outcome shot is short and wide (no lingering on wounds, no feeding). In-app surfaces never get this cut.
"""
import ast, json, math, os, re, subprocess, sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import common as C
import story2 as S2
import viral_qc as Q

CARD_S = S2.CARD_S


def jload(p, d=None):
    try:
        return json.load(open(p))
    except (OSError, ValueError):
        return d


def kebab(s):
    return re.sub(r"[^a-z0-9]+", "-", s.lower()).strip("-")


def speeds(scout, i, fps=30):
    """Ground speed (m/s) of cast member i per scout frame (a 5-frame window)."""
    fr = scout["scout"]
    out = []
    for k in range(len(fr)):
        a, b = fr[max(0, k - 2)]["cast"], fr[min(len(fr) - 1, k + 2)]["cast"]
        if i >= len(a) or a[i][0] is None or b[i][0] is None:
            out.append(0.0)
            continue
        dt = (min(len(fr) - 1, k + 2) - max(0, k - 2)) / fps
        out.append(math.hypot(b[i][0] - a[i][0], b[i][2] - a[i][2]) / max(dt, 1e-3))
    return out


def phases(scout, fps=30):
    """Film seconds (real time) of the encounter's parts: the chase's start (the lead's speed passes 40 % of its top), the
    moment (catch / miss), the end."""
    n = scout["frames"]
    m = scout["moment"]
    v = speeds(scout, 0, fps)
    top = max(v[: m + 1] or [0])
    start = next((k for k in range(m) if v[k] > 0.4 * top and top > 1.0), max(0, m - 90))
    fr = scout["scout"]
    kill = scout.get("catchFrame") is not None and scout.get("kind") != "contest"
    down = next((k for k in range(m, n) if re.search(r"lie|dead|die|fall|limp|still", str(fr[k]["cast"][1][5] or ""))), None) if kill else None
    if scout.get("kind") == "contest":
        # (a contest's outcome: the rival breaks off and runs (live-courts.ts's flee); the film stops looking once it is gone)
        run = next((k for k in range(m, n) if re.search(r"run|flee", str(fr[k]["cast"][1][5] or ""))), None)
        down = min(n - 1, run + 75) if run is not None else None
    return {"chase": start / fps, "moment": m / fps, "end": n / fps, "top": top, "down": down / fps if down is not None else None}


def acts_text(takes_dir, take, t0, t1):
    """What each cast member is doing in a take's window (its acts log), for the script and the judge."""
    rows = []
    for line in open(f"{takes_dir}/{take}-acts.txt"):
        m = re.match(r"^([\d.]+) s: w [\d.]+ (.*)$", line.strip())
        if m and t0 - 0.3 <= float(m.group(1)) <= t1 + 0.3:
            rows.append(m.group(2))
    seen = []
    for r in rows:
        for part in r.split(" | "):
            role_act = " ".join(part.split()[:2])
            if role_act not in seen:
                seen.append(role_act)
    return ", ".join(seen) or "both on screen"


def seen_rows(takes_dir, take, t0, t1, need):
    """(samples where every cast member in `need` is on screen and drawn, samples) in a take's window, from its acts log."""
    ok = n = 0
    for line in open(f"{takes_dir}/{take}-acts.txt"):
        m = re.match(r"^([\d.]+) s:", line)
        if not (m and t0 - 0.01 <= float(m.group(1)) <= t1 + 0.01):
            continue
        n += 1
        seen = []
        for p in line.split(" | "):
            sc = re.search(r"screen ([-\d.]+),([-\d.]+),([-\d.]+)", p)
            # (framed, not only on screen: the 12-12 wolf cut's QC saw a wolf at the frame's edge behind a trunk (x 0.93) and
            # one a metre from the lens, clipped and warped (NDC z −0.74 … −0.94; good face shots sit at −0.3 … −0.6))
            seen.append(bool(sc and "shown true" in p and "occ 1" not in p and abs(float(sc.group(1))) <= 0.8 and abs(float(sc.group(2))) <= 0.85 and -0.7 <= float(sc.group(3)) < 1))
        if all(seen[i] for i in need if i < len(seen)):
            ok += 1
    return ok, n


def best_spot(takes_dir, prefer, t0, t1, need, avoid=(), lo=0.0, hi=1e9, slide=1.5, prev=None):
    """best_take, also sliding the window up to `slide` s either way (inside lo..hi) when no take frames the subject
    where the layout put it: (take, t0, t1)."""
    def share(t, a):
        if not os.path.exists(f"{takes_dir}/{t}-acts.txt"):
            return -1.0
        ok, n = seen_rows(takes_dir, t, a, a + (t1 - t0), need)
        return ok / n if n else -1.0
    order = [prefer] + [t for t in ("two", "track", "wide", "faceP", "faceQ") if t != prefer and t not in avoid]
    offs = sorted({round(k * 0.3, 2) for k in range(-int(slide / 0.3), int(slide / 0.3) + 1)}, key=abs)
    best = None
    for o in offs:
        a = t0 + o
        if a < lo - 1e-6 or a + (t1 - t0) > hi + 1e-6:
            continue
        for t in order:
            sc = share(t, a)
            if sc >= 0.8 and t == prefer and t != prev:
                return t, a, a + (t1 - t0)
            # (framed first; then not the previous beat's take (two beats running on one camera play as one long shot))
            key = (round(sc, 1), t != prev, -abs(o), -order.index(t))
            if best is None or key > best[0]:
                best = (key, t, a)
    return (best[1], best[2], best[2] + (t1 - t0)) if best else (prefer, t0, t1)


def best_take(takes_dir, prefer, t0, t1, need, avoid=()):
    """The preferred take when it shows the beat's subject(s) in this window (≥ 80 % of samples), else the take that
    shows them most (the takes are one clock filmed from several cameras: any of them can stand in)."""
    def share(t):
        if not os.path.exists(f"{takes_dir}/{t}-acts.txt"):
            return -1.0
        ok, n = seen_rows(takes_dir, t, t0, t1, need)
        return ok / n if n else -1.0
    if share(prefer) >= 0.8:
        return prefer
    order = [prefer] + [t for t in ("two", "track", "wide", "faceP", "faceQ") if t != prefer and t not in avoid]
    return max(order, key=lambda t: (round(share(t), 2), -order.index(t)))


def visibility(takes_dir, shots, cast_n):
    """Share of half-second samples in the cut where the shot's subject (or, for two-shots, both) is on screen."""
    good = total = 0
    per = []
    for s in shots:
        ok, n = seen_rows(takes_dir, s["src"], s["in"], s["out"], s.get("need", [0]))
        per.append((s.get("desc", s["src"])[:22], ok / n if n else 0.0))
        good += ok
        total += n
    share = good / total if total else 0
    return {"check": "visibility: the shot's subject(s) on screen and drawn ≥ 90 % of samples, every shot ≥ 70 %",
            "ok": share >= 0.9 and min(p[1] for p in per) >= 0.7, "detail": f"{share:.0%}; " + ", ".join(f"{d} {v:.0%}" for d, v in per)}


def write_script(info, beats, model="claude-sonnet-5-5", backend=None):
    from pydantic import BaseModel, Field
    from typing import List, Optional

    class Line(BaseModel):
        beat: str
        speaker: str = Field(description="'A' or 'B'")
        text: str

    class Script(BaseModel):
        premise: str
        personality_a: str
        personality_b: str
        hook_text: str
        jump_back: str
        title: str
        hook: str
        lines: List[Line]
        card_lesson: List[str]
        post_lesson: str
        hashtags: List[str]

    a, b = info["A"], info["B"]
    rows = "\n".join(f"- beat `{x['id']}` (about {x['dur']:.1f} s{', slow motion' if x.get('slow') else ''}): on screen: {x['shows']}. Speaker(s): {x['who']}. Words: {x['words'][0]}–{x['words'][1]}.{(' ' + x['note']) if x.get('note') else ''}" for x in beats if x.get("words"))
    system = ("You write the voice lines for a short vertical AnimalDex Ark film: two Ark animals (AI characters) in a real 3D "
              "simulation; what happens on screen is a REAL encounter from the Ark's record (the engine decided it), replayed. "
              "Nature-documentary honesty with character comedy and tension. Speaker A and speaker B talk (to themselves, to "
              "each other, to the viewer). The lesson belongs to speaker A. Original words only. ElevenLabs v3 tags in square "
              "brackets, sparingly; tags are never spoken. Each line inside its word budget. The outcome is real: if A catches "
              "B, the film shows it (documentary level); B's last line comes before the strike, and nobody gloats over a body. "
              "The words match the picture: each animal is called by its kind or a word true of either sex unless its sex is "
              "given; no antlers, horns, manes, roars, harems or other one-sex traits unless given (12-12: a hind on screen "
              "was scripted a roaring stag). Sizes and facts as the record and the species give them.\n\n" + S2.HOOKS)
    sex = lambda x: {"m": "male", "f": "female"}.get(str(x.get("sex") or "").lower()[:1], "sex not recorded")
    user = (f"Speaker A: {a['name']} ({sex(a)}), {a.get('kg', '?')} kg. Its lesson: {a['power']}: \"{a['lesson']}\". {a.get('expression') or ''}\n"
            f"Speaker B: {b['name']} ({sex(b)}), {b.get('kg', '?')} kg. Its lesson: {b['power']}: \"{b['lesson']}\". {b.get('expression') or ''}\n"
            f"What the record says happened: {info['what']}.\n"
            f"The film opens on the decisive moment (the `act` beat's picture) under your hook, then jumps back.\n\n"
            f"Beats in order:\n{rows}\n\n"
            "Also write: `premise` (one sentence); `personality_a` and `personality_b` (three or four words each, contrasting); "
            "`hook_text` (at most 6 words, on screen); `jump_back` (at most 4 words); `title` (2–4 words); `hook` (post caption's "
            "first line, under 90 characters, a question the video answers); `card_lesson` (2–3 lines, each at most 22 "
            "characters: A's lesson in plain words); `post_lesson` (one sentence); `hashtags` (3–4, lower case, A's animal "
            "first, ending with #AnimalDex).")
    s = C.llm_parse(f"battle script {kebab(a['name'])}-{kebab(b['name'])}", system, user, Script, model=model, max_tokens=4000, backend=backend)
    return s.model_dump()


def species(slug_or_name, live):
    cards = jload(f"{C.REPO}/src/data/ark-species-cards.json")["bySlug"]
    powers = jload(f"{C.REPO}/src/data/published-species-powers.json", {}).get("powers", {})
    mass = jload(f"{C.REPO}/src/ark-scene/real-mass.json")["kinds"]
    slug = slug_or_name
    card = cards.get(slug) or [0, "", ""]
    p = powers.get(slug) or {}
    return {"slug": slug, "power": card[1] or p.get("name", ""), "lesson": card[2] or p.get("lesson", ""), "expression": p.get("expression"), "kg": (mass.get(slug) or [None])[0]}


COLD_S = S2.COLD_S  # (this editor's own cold open: the strike in slow motion under the hook words, then the jump back)


def apply_hook(run, films, script, info, takes_dir, cold=COLD_S):
    """The shared 0–5 s hook from this encounter's own takes (story2.hook_films)."""
    A, B = info["A"], info["B"]
    sources = [(t, f"{takes_dir}/{t}.mp4", d) for t, d in
               (("slow", f"the decisive moment at 1/4 speed: the {A['name']} strikes the {B['name']}"), ("two", "both animals side on, the whole encounter in real time"),
                ("track", f"low tracking on the {A['name']}, telephoto"), ("faceP", f"the {A['name']}'s face, close"), ("faceQ", f"the {B['name']}'s face, close"))]
    return S2.hook_films(run, films, flow="battle", species=A["name"], story=f"{script['premise']} The film shows it as it happened in the Ark: {info['what']}.",
                         lesson=f"{A['power']}: {A['lesson']}", sources=sources, cold=cold,
                         note="two-character predator/prey film from the Ark's own record; after the hook the film jumps back in time (a 'jump back' title); no spoken line in the hook (the characters speak after)")


def records(voyage_json, ids):
    """The cast's own records (sex and the like) from a voyage snapshot, where they are aboard in it: {id: record}."""
    out = {}
    if not voyage_json or not os.path.exists(voyage_json):
        return out
    def walk(o):
        if isinstance(o, dict):
            if o.get("id") in ids:
                out[o["id"]] = o
                return
            for x in o.values():
                walk(x)
        elif isinstance(o, list):
            for x in o:
                walk(x)
    walk(jload(voyage_json, {}))
    return out


def hook_sources(takes_dir):
    """`<takes>/hook-sources.json` for C34-HOOKS (hooks/sources.py viral_sources): each take with its decisive instant
    (the real-time moment, or 8.0 s into the quarter-speed slow take), the event, the camera."""
    s = jload(f"{takes_dir}/scout.json")
    A, B = s["cast"][0], s["cast"][1]
    m, slow_m = s["moment"] / 30, min(60, s["moment"]) * 4 / 30
    event = {"meal": "kill", "escaped": "chase", "contest": "battle"}.get(s["kind"], s["kind"])
    verb = {"kill": "catches", "chase": "lunges at", "battle": "fights"}.get(event, "meets")
    cams = {"slow": ("slow motion 1/4, side-on long lens", slow_m), "track": ("side-on long lens tracking", m), "two": ("two-shot, both in frame", m),
            "wide": ("wide, both small in their place", m), "faceP": (f"close low on the {A['name']}'s face", m), "faceQ": (f"close low on the {B['name']}'s face", m)}
    out = [{"id": f"{os.path.basename(os.path.dirname(os.path.abspath(takes_dir)))}-{t}", "path": os.path.abspath(f"{takes_dir}/{t}.mp4"), "kind": "ark",
            "species": [A["slug"], B["slug"]], "event": event, "instant_s": round(at, 2), "camera": cam, "acts": os.path.abspath(f"{takes_dir}/{t}-acts.txt"),
            "desc": f"{A['name'].lower()} {verb} {B['name'].lower()} at {at:.1f} s, {cam}"} for t, (cam, at) in cams.items() if os.path.exists(f"{takes_dir}/{t}.mp4")]
    json.dump(out, open(f"{takes_dir}/hook-sources.json", "w"), indent=1)
    return out


def make(takes_dir, out_root, backend=None, music_i=None, voices_file=None, hook=True, voyage=None):
    scout = jload(f"{takes_dir}/scout.json")
    ph = phases(scout)
    cast = scout["cast"]
    A, B = cast[0], cast[1]
    voices_all = jload(f"{C.HOME}/voices.json", {})
    rec = records(voyage, {A["id"], B["id"]})
    info = {"A": {**species(A["slug"], None), "name": A["name"], "sex": rec.get(A["id"], {}).get("sex")}, "B": {**species(B["slug"], None), "name": B["name"], "sex": rec.get(B["id"], {}).get("sex")},
            "what": f"{scout['kind']}: {A['name']} ({A['role']}) and {B['name']} ({B['role']}); " + (
                f"two rivals of one kind: they size each other up (their acts on screen), close in and fight; the rival breaks off and runs: {A['name']} (A) wins, nobody is hurt" if scout.get("kind") == "contest"
                else "the hunter catches it" if scout.get("catchFrame") is not None else "it gets away")}
    m, chase = ph["moment"], ph["chase"]
    slow_m = min(60, scout["moment"]) * 4 / 30  # (the slow take starts 60 scout frames (2 s) before the moment, at 1/4 speed)
    cold = {"id": "cold", "take": "slow", "in": slow_m - 1.6, "out": slow_m, "dur": 1.6}
    ambush = m - chase < 2.0  # (a short burst after a long approach: a stalk, not a chase)
    # The beats before the moment, laid back from it on the one clock (each take is the same event from another camera):
    # nominal lengths squeezed into the time there is (never under 1.1 s; the first ones start at 0 and may overlap).
    pre = [("back", "wide", 1.2, "-", None, None),
           ("setup", "faceP", 2.6, "A", (4, 9), "What A wants, in character."),
           ("other", "faceQ", 2.4, "B", (3, 8), "B in character, unaware or defiant: the viewer knows more than B."),
           ("turn", "two", 2.8, "A", (5, 11), "A's lesson comes in as how it will win."),
           ("close", "track", 2.4, "B then A", (2, 8), ("The face-off's last seconds: B's dare, A's answer. Short, sharp." if scout.get("kind") == "contest" else "The stalk's last steps: B senses something (a short uneasy line), A answers under its breath." if ambush else "The chase: B's panic or dare, A's answer. Short, sharp.")),
           ("build", "faceP", 1.0, "A", (1, 3), "A whisper, a breath before.")]
    avail = max(1.0, m - 0.3)
    k = min(1.0, avail / sum(x[2] for x in pre))
    t1 = m - 0.3
    B_ = []
    for bid, take, nom, who, words, note in reversed(pre):
        d = max(1.1, nom * k)
        B_.insert(0, {"id": bid, "take": take, "in": max(0.0, t1 - d), "out": max(d, t1), "who": who, **({"words": words} if words else {}), **({"note": note} if note else {})})
        t1 -= d
    # after: the outcome while it is still a struggle or an escape; the lesson ends before any feeding (owner: no carcass
    # feeding shots): a catch's prey down (lies / dies) is where the film stops looking.
    down = ph.get("down") or ph["end"]
    B_.append({"id": "act", "take": "slow", "in": slow_m - 3.0, "out": slow_m + 1.6, "who": "A", "words": (1, 2), "slow": True, "note": "The decisive moment: one sharp word."})
    B_.append({"id": "payoff", "take": "wide", "in": m + 0.6, "out": min(down, m + 3.2), "who": "A", "words": (3, 8), "note": "The outcome, said in character; no gloating."})
    lesson_need = 2.8 + CARD_S + 0.6
    B_.append({"id": "lesson", "take": "two", "in": max(m + 1.0, min(m + 3.2, down + 0.3 - lesson_need)), "out": min(ph["end"], down + 0.3), "who": "A", "words": (6, 12), "lesson": True, "note": "Over the last action, before the card: A's lesson as advice to the viewer, in character."})
    # (before the moment a stalker is often far from its prey, never in one frame with it: the turn is A's line, A shown)
    prev = None
    NEED = {"back": (0,), "setup": (0,), "other": (1,), "turn": (0,), "close": (0,), "build": (0,), "payoff": (0, 1), "lesson": (0,)}
    for b in B_:
        b["dur"] = b["out"] - b["in"]
        if b["id"] == "back":
            continue  # (placed after the others, below: it must not replay a window another beat uses)
        if b["take"] != "slow":
            b["need"] = NEED.get(b["id"], (0,))
            # (the face takes stand in for each other only as the other animal's face: faceQ never for a line about A)
            pre_beat = b["id"] in ("setup", "other", "turn", "close", "build")
            b["take"], b["in"], b["out"] = best_spot(takes_dir, b["take"], b["in"], b["out"], b["need"], avoid=("faceQ",) if b["need"] == (0,) else ("faceP",) if b["need"] == (1,) else (),
                                                     lo=0.0, hi=(m - 0.2) if pre_beat else 1e9, slide=3.0 if pre_beat else 0.0, prev=prev)
            prev = b["take"]
        b["shows"] = acts_text(takes_dir, b["take"], b["in"], b["out"]) if b["take"] != "slow" else "the decisive moment in slow motion"
    # The jump back ("Minutes earlier..."): an establishing 1.2 s before the moment — the hunter on a wide camera (wide,
    # track, two), else the prey unaware on its face camera — the earliest one framed that no other beat already plays.
    back = next(b for b in B_ if b["id"] == "back")
    used = [(b["take"], b["in"], b["out"]) for b in B_ if b["id"] != "back"]
    spots = [(t, nd, round(x * 0.3, 2)) for t, nd in (("wide", (0,)), ("track", (0,)), ("two", (0,)), ("faceQ", (1,))) for x in range(int(max(0.0, m - 1.5) / 0.3) + 1)]
    for t, nd, a in spots:
        if any(u[0] == t and a < u[2] and a + 1.2 > u[1] for u in used):
            continue
        ok, n_ = seen_rows(takes_dir, t, a, a + 1.2, nd)
        if n_ and ok / n_ >= 0.99:
            back.update({"take": t, "in": a, "out": a + 1.2, "dur": 1.2, "need": nd})
            break
    back["dur"] = back["out"] - back["in"]
    back["shows"] = acts_text(takes_dir, back["take"], back["in"], back["out"])
    run = f"{out_root}/{kebab(A['name'])}-vs-{kebab(B['name'])}"
    os.makedirs(f"{run}/edit", exist_ok=True)
    script = jload(f"{run}/script.json")
    if not script:
        script = write_script(info, B_, backend=backend)
        json.dump(script, open(f"{run}/script.json", "w"), indent=1)
    # voices: each species' own (the same voice in every film), else the fallback narrator
    def vfor(slug):
        v = voices_all.get(slug)
        return v or {"voice_id": "JBFqnCBsd6RMkjVDRZzb", "name": "George (premade)", "seed": 7}
    voices = {"A": vfor(A["slug"]), "B": vfor(B["slug"])}
    if voices["A"]["voice_id"] == voices["B"]["voice_id"]:
        voices["B"] = {"voice_id": "XrExE9yKIg1WjnnlVkGX", "name": "Matilda (premade)", "seed": 7}
    os.makedirs(f"{run}/voice/s", exist_ok=True)
    takes = {}
    for l in script["lines"]:
        b = next((x for x in B_ if x["id"] == l["beat"]), None)
        if not b:
            continue
        key = b["id"] if l["speaker"] == "A" else f"{b['id']}:B"
        if key in takes:
            continue
        mp3 = f"{run}/voice/s/{key.replace(':', '_')}.mp3"
        v = voices["B" if l["speaker"] == "B" else "A"]
        if not os.path.exists(mp3 + ".align.json"):
            C.el_speak(v["voice_id"], l["text"], mp3, f"battle {key}", seed=v.get("seed", 7), stability=0.0 if b["id"] == "build" else 0.5, fallback_voice_id=v.get("fallback_voice_id"))
        ws = S2.word_times(jload(mp3 + ".align.json"))
        dur = C.probe_duration(mp3)
        t0, t1 = max(0.0, ws[0]["t0"] - 0.06), min(dur, ws[-1]["t1"] + 0.14)
        takes[key] = {"from": t0, "to": t1, "span": t1 - t0, "words": ws, "line": l["text"]}
    # ---- timeline ----
    shots, voice, phrases, flashes, rows = [], [], [], [], []
    T = 0.0
    def shot(src, a, b, dur, speed=None, extra=None, need=(0,), desc=""):
        nonlocal T
        s = {"src": src, "in": round(a, 3), "out": round(b, 3), "grade": "neutral", "v": "v", "desc": desc, "need": list(need)}
        if speed:
            s["speed"] = speed
        if extra:
            s.update(extra)
        shots.append(s)
        T += dur
    def say(key, at, style="line", gain=0):
        v = takes.get(key)
        if not v:
            return 0
        voice.append({"line": key.replace(":", "_"), "from": round(v["from"], 3), "to": round(v["to"], 3), "at": round(at, 3), **({"gain_db": gain} if gain else {})})
        phrases.append({"id": key.replace(":", "_"), "words": [{"w": w["w"], "t0": round(at + w["t0"] - v["from"], 3), "t1": round(at + w["t1"] - v["from"], 3)} for w in v["words"]], "style": style})
        return v["span"]
    # cold open
    shot("slow", cold["in"], cold["out"], COLD_S, extra={"decisive": True, "shake": [[1.3, 26, 0.4]]}, desc="cold: the moment", need=(0, 1))
    flashes.append(1.3)
    phrases.append({"id": "hook", "words": [{"w": w, "t0": 0.0, "t1": 1.6} for w in script["hook_text"].split()], "style": "hook", "t0": 0.0, "t1": 1.6})
    marks = {}
    for b in B_:
        vA, vB = takes.get(b["id"]), takes.get(f"{b['id']}:B")
        span = (vA["span"] if vA else 0) + (vB["span"] + 0.2 if vB else 0)
        T0 = T
        need = b.get("need", (0,))
        if b["id"] == "back":
            shot(b["take"], b["in"], b["in"] + 1.2, 1.2, desc=f"back: {b['take']}", need=need)
            phrases.append({"id": "back", "words": [{"w": w, "t0": T0 + 0.02, "t1": T0 + 1.15} for w in script["jump_back"].split()], "style": "hook", "t0": T0 + 0.02, "t1": T0 + 1.15})
            continue
        if b["id"] == "act":
            lead0, strike, slow_end = slow_m - 2.4, slow_m, slow_m + 1.8
            shot("slow", lead0, slow_m - 0.8, (slow_m - 0.8 - lead0) / 4, speed=4, desc="act: in (real time)", need=(0,))
            st = T
            shot("slow", slow_m - 0.8, slow_end, slow_end - (slow_m - 0.8), extra={"decisive": True, "shake": [[0.8, 32, 0.5]]}, desc="act: strike (slow)", need=(0,))
            strike_t = st + 0.8
            flashes.append(round(strike_t, 2))
            marks["strike"] = strike_t
            if vA:
                say(b["id"], max(T0, strike_t - 0.1 - vA["span"]), style="punch")
            marks[b["id"]] = (T0, T - T0)
            continue
        if b["id"] == "lesson":
            need_s = max(2.0, (vA["span"] if vA else 2.5) + 0.4) + CARD_S
            # (no shot over 3 s, the card's included (12-12: one 8.2 s lesson shot): the spoken part in pieces of at most
            # SHOT_MAX on alternating framed takes, then the card on a shot of its own)
            talk = need_s - CARD_S
            k = max(1, math.ceil(talk / S2.SHOT_MAX - 1e-6))
            a0, take_k, used_k = b["in"], b["take"], []
            for j in range(k):
                d = talk / k
                take_k = best_spot(takes_dir, take_k, a0, a0 + d, (0,), avoid=tuple(used_k[-1:]), slide=0.0, prev=used_k[-1] if used_k else None)[0]
                shot(take_k, a0, a0 + d, d, extra={"grade": "warm"}, desc=f"lesson: {take_k}", need=(0,))
                used_k.append(take_k)
                a0 += d
            card_take = best_spot(takes_dir, "wide", a0, a0 + CARD_S, (0,), slide=0.0, prev=used_k[-1])[0]
            shot(card_take, a0, a0 + CARD_S, CARD_S, extra={"under_card": True, "grade": "warm"}, desc=f"lesson card: {card_take}", need=(0,))
            if vA:
                say(b["id"], T0 + 0.15)
            marks[b["id"]] = (T0, need_s)
            continue
        dur = min(max(1.3, span + 0.45), max(1.3, b["dur"]))
        if dur > S2.SHOT_MAX + 0.05:
            half = dur / 2
            alt = best_take(takes_dir, {"faceP": "two", "faceQ": "two", "two": "faceP", "track": "two", "wide": "two"}[b["take"]], b["in"] + half, b["in"] + dur, need, avoid=(b["take"],))
            shot(b["take"], b["in"], b["in"] + half, half, desc=f"{b['id']}: {b['take']}", need=need)
            shot(alt, b["in"] + half, b["in"] + dur, half, desc=f"{b['id']}: {alt}", need=need)
        else:
            shot(b["take"], b["in"], b["in"] + dur, dur, desc=f"{b['id']}: {b['take']}", need=need)
        at = T0 + (0.35 if b["id"] == "build" else 0.08)
        if b["id"] == "chase" and vB:
            at += say(f"{b['id']}:B", at) + 0.15
            if vA:
                say(b["id"], at)
        else:
            if vA:
                at += say(b["id"], at, gain=5 if b["id"] == "build" else 0) + 0.15
            if vB:
                say(f"{b['id']}:B", at)
        marks[b["id"]] = (T0, T - T0)
        for s in shots:
            s["grade"] = s.get("grade") if s.get("grade") != "neutral" else ("cool" if b["id"] in ("setup", "other") else "neutral")
    END = round(T, 2)
    card_at = round(END - CARD_S, 2)
    strike = marks["strike"]
    mus = [{"file": "Long_Note_Four.mp3", "from": 72.0, "at": 1.6, "dur": round(strike - 1.6, 2), "gain_db": 3, "fade_in": 1.0, "fade_out": 1.5},
           {"file": "Five_Armies.mp3", "from": 108.0, "at": round(strike - 0.05, 2), "dur": round(END - strike, 2), "gain_db": -4, "fade_in": 0.1, "fade_out": 2.5}]
    beds = [{"file": "proc/wind_soft.wav", "from": 0.0, "at": 0.0, "dur": END, "gain_db": -1, "fade_in": 0.05, "fade_out": 1.5, "dips": [[round(strike - 0.8, 2), round(strike, 2), -15]]}]
    fx = [{"file": "hit", "at": 0.0, "gain_db": 2}, {"file": "whoosh", "at": 1.0, "gain_db": 2}, {"file": "hit", "at": 1.3, "gain_db": 3}, {"file": "whoosh", "at": 1.55, "gain_db": 0},
          {"file": "whoosh", "at": round(strike - 0.7, 2), "gain_db": 4}, {"file": "hit", "at": round(strike, 2), "gain_db": 4}]
    sys.path.insert(0, f"{C.REPO}/scripts/ark-ministory3")
    import captions2
    pdir = f"{run}/edit/gfx/plates"
    plates = captions2.render({"out": pdir, "phrases": phrases, "flashes": flashes})
    slug = f"{kebab(A['name'].split()[-1])}-{kebab(script['title'])}"[:60].strip("-")
    tl = {"name": slug, "story": "s", "end": END, "shots": shots, "voice": voice, "fx": fx, "music": mus, "beds": beds,
          "card": {"at": card_at, "fade": 0.3}, "cold": True, "plates": plates, "plates_dir": pdir, "poster_at": round(strike + 0.2, 2),
          "ark": {"event": scout["event"], "kind": scout["kind"], "cast": [f"{x['role']}:{x['name']}" for x in cast]}}
    # (build.py reads shots/<v>/<src>.mp4 and audio/ from MS_ROOT: the takes and the shared audio are linked in)
    os.makedirs(f"{run}/shots", exist_ok=True)
    if not os.path.exists(f"{run}/shots/v"):
        os.symlink(takes_dir, f"{run}/shots/v")
    import arkstory
    arkstory.setup_run_audio(run)
    json.dump(tl, open(f"{run}/edit/tl.json", "w"), indent=1)
    spec = {"story": "s", "power": info["A"]["power"], "lesson": script["card_lesson"], "foot": f"{A['name']}  ·  A dramatised story from the AnimalDex Ark", "motto": C.MOTTO, "captions": []}
    json.dump(spec, open(f"{run}/edit/captions.json", "w"))
    env = {**os.environ, "MS_ROOT": run}
    subprocess.run([sys.executable, f"{C.REPO}/scripts/ark-ministory3/gfx.py", f"{run}/edit/captions.json"], check=True, env=env, stdout=subprocess.DEVNULL)
    os.makedirs(f"{run}/logs", exist_ok=True)
    with open(f"{run}/logs/build.log", "w") as f:
        subprocess.run([sys.executable, f"{C.REPO}/scripts/ark-ministory3/build.py", f"{run}/edit/tl.json", "9x16"], check=True, env=env, stdout=f, stderr=subprocess.STDOUT)
    out_mp4 = f"{run}/edit/out/{slug}_9x16.mp4"
    # ---- the platform cut (a catch only): the same clock (voice, music, plates unchanged), but the slow strike stops a
    # beat after contact and the rest of its time is the wide take a moment later: the impact is seen, the kill is not
    # lingered on. The uncut master is for X / Instagram Reels; the platform cut for TikTok / YouTube Shorts (REPORT.md).
    platform_mp4 = None
    if scout.get("catchFrame") is not None and scout.get("kind") != "contest":  # (a contest hurts nobody: one cut for all)
        cut_shots = []
        for s in shots:
            if s.get("desc") == "act: strike (slow)":
                k = slow_m + 0.4 - s["in"]
                cut_shots.append({**s, "out": round(slow_m + 0.4, 3)})
                rest = (s["out"] - s["in"]) - k
                cut_shots.append({"src": "wide", "in": round(m + 1.2, 3), "out": round(m + 1.2 + rest, 3), "grade": "neutral", "v": "v", "desc": "act: after (wide)", "need": [0]})
            else:
                cut_shots.append(s)
        tlp = {**tl, "name": f"{slug}-platform", "shots": cut_shots}
        json.dump(tlp, open(f"{run}/edit/tl-platform.json", "w"), indent=1)
        with open(f"{run}/logs/build-platform.log", "w") as f:
            subprocess.run([sys.executable, f"{C.REPO}/scripts/ark-ministory3/build.py", f"{run}/edit/tl-platform.json", "9x16"], check=True, env=env, stdout=f, stderr=subprocess.STDOUT)
        platform_mp4 = f"{run}/edit/out/{slug}-platform_9x16.mp4"
    # ---- QC ----
    texts = [l["text"] for l in script["lines"]] + script["card_lesson"] + [script["hook_text"], script["jump_back"], script["hook"], script["post_lesson"]]
    checks = [visibility(takes_dir, [s for s in shots if not s.get("under_card")], len(cast)), Q.pacing(tl), Q.words(texts)]
    beats_j = [{"id": b["id"], "shows": b["shows"], "line": " / ".join(t["line"] for k, t in takes.items() if k.split(":")[0] == b["id"])} for b in B_]
    for fn in (lambda: Q.acts_judge(beats_j), lambda: Q.vision(out_mp4, {**tl, "shots": shots}, [A["name"], B["name"]])):
        try:
            checks.append(fn())
        except Exception as e:  # noqa: BLE001
            checks.append({"check": "judge", "ok": False, "detail": f"judge failed: {e}"[:200]})
    i, tp = C.loudness(out_mp4)
    checks += [{"check": "loudness −14 LUFS ±1", "ok": abs(i + 14) <= 1.0, "detail": f"{i:.1f} LUFS"}, {"check": "true peak ≤ −1 dBTP", "ok": tp <= -1.0, "detail": f"{tp:.1f} dBTP"}]
    ok = all(c["ok"] for c in checks)
    hooked, hook_rec = (apply_hook(run, [out_mp4, platform_mp4], script, info, takes_dir) if ok and hook else ({}, None))
    json.dump({"ok": ok, "checks": checks, "script": script, "phases": ph, "voices": voices, "slug": slug, "master": out_mp4, "platform": platform_mp4, "hook": hook_rec, "hooked": hooked}, open(f"{run}/qc.json", "w"), indent=1)
    C.log("battle QC", "PASS" if ok else "FAIL", json.dumps([c for c in checks if not c["ok"]])[:1500])
    return {"ok": ok, "run": run, "mp4": out_mp4, "platform": platform_mp4, "hooked": hooked, "checks": checks}


if __name__ == "__main__":
    C.set_backend_from_argv()
    arg = lambda n, d=None: sys.argv[sys.argv.index(n) + 1] if n in sys.argv else d
    if sys.argv[1:2] == ["sources"]:
        print(len(hook_sources(arg("--takes"))), "sources")
        sys.exit(0)
    if sys.argv[1] == "make":
        hook_sources(arg("--takes"))
        r = make(arg("--takes"), arg("--out"), hook="--no-hook" not in sys.argv, voyage=arg("--voyage"))
        print(json.dumps({k: r[k] for k in ("ok", "run", "mp4", "platform", "hooked")}))
