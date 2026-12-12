"""Encounter films from the Ark's own record (lane C34-VIRAL, owner 12-12): a real logged hunt, escape or contest,
replayed by the scene exactly as it happened and filmed by scripts/ark-replay-film.mjs (several takes on one clock), cut
into a 20–32 s two-voice film: hook on the decisive moment, jump back, both characters in character, the chase or the
contest, a speed-ramped strike, a brief outcome, the lesson over the last action, a 2.4 s card.

  python battle.py make --takes <dir from ark-replay-film.mjs> --out <dir> [--voyage voyage.json] [--no-hook] [--llm session]

Graphic content (owner 12-12, socials only): the takedown is shown at nature-documentary level, fast, with a flash on
impact; the outcome shot is short and wide (no lingering on wounds, no feeding). In-app surfaces never get this cut.
"""
import ast, json, math, os, re, shutil, subprocess, sys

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


# (the close, low, long-lens coverage first (coordinator 12-12: "animals tiny in frame"); the old wide rigs last)
TAKE_ORDER = ("tightP", "tightQ", "otsQ", "otsP", "contact", "two", "track", "faceP", "faceQ", "wide")
A_FACES, B_FACES = ("faceP", "tightP", "otsQ"), ("faceQ", "tightQ", "otsP")


def seen_rows(takes_dir, take, t0, t1, need):
    """(samples where every cast member in `need` is on screen and drawn, samples) in a take's window, from its acts log."""
    ok = n = 0
    if not os.path.exists(f"{takes_dir}/{take}-acts.txt"):
        return 0, 0  # (a take that wasn't filmed, e.g. faceQ, is never chosen, rather than a crash)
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
            # (12-12 long lens: the tight/OTS/contact rigs stand metres back, and NDC depth there says nothing of closeness
            # (the wolf 4.6 m off at −0.80): the depth floor only for the old wide-lens face rigs)
            zmin = -0.7 if take in ("faceP", "faceQ") else -1.0
            seen.append(bool(sc and "shown true" in p and "occ 1" not in p and abs(float(sc.group(1))) <= 0.8 and abs(float(sc.group(2))) <= 0.85 and zmin <= float(sc.group(3)) < 1))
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
    order = [prefer] + [t for t in TAKE_ORDER if t != prefer and t not in avoid]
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


AUDIO_KINDS = {"contact", "blow", "catch", "death", "strike", "rear", "lunge"}


def _interp(xs, ys, x):
    """Piecewise-linear y(x) on ascending xs (held at the ends)."""
    if not xs:
        return None
    if x <= xs[0]:
        return ys[0] + (x - xs[0]) if len(xs) < 2 else ys[0] + (x - xs[0]) * (ys[1] - ys[0]) / max(1e-9, xs[1] - xs[0])
    for k in range(1, len(xs)):
        if x <= xs[k]:
            f = (x - xs[k - 1]) / max(1e-9, xs[k] - xs[k - 1])
            return ys[k - 1] + f * (ys[k] - ys[k - 1])
    return ys[-1] + (x - xs[-1]) * ((ys[-1] - ys[-2]) / max(1e-9, xs[-1] - xs[-2]) if len(xs) > 1 else 1)


def film_sound(run, takes_dir, scout, shots, end, surface="dirt", name="ark-stem.wav"):
    """The owner 12-12 ("fights need real animal sounds + SFX"): C34-ANIM's shared ark_audio stem on the FILM's clock.
    Each shot's slice of its take (acts rows → footfalls, calls, panting; the body layer's contact/blow/catch/death
    events → whoosh, bite, impact, squeal, bodyfall) is mapped through the cut, the ramps and the freeze; slow shots
    keep their hits but no footsteps (a gait at normal tempo over slow motion reads wrong). Returns
    {"file": <under audio/dl>, "credits": CREDITS.md} or None (no events, the tool missing)."""
    cast = scout.get("cast") or []
    role = {m["id"]: m["role"] for m in cast}
    slugs = {m["role"]: m.get("slug") for m in cast if m.get("slug")}
    if len(slugs) < len(cast) or not cast:
        return None
    sc = scout.get("scout") or []
    cf = scout.get("catchFrame")
    t_catch = sc[cf]["t"] if cf is not None and cf < len(sc) else None
    cache = {}

    def take(src):
        if src not in cache:
            ev = jload(f"{takes_dir}/{src}-events.json") if os.path.exists(f"{takes_dir}/{src}-events.json") else {"tmap": [], "events": []}
            tm = ev.get("tmap") or []
            evs = [e for e in (ev.get("events") or []) if isinstance(e, dict)]
            # (world epoch → replay seconds: the clock column when the filmer wrote it, else the catch as the anchor)
            if tm and len(tm[0]) > 2 and tm[0][2] is not None:
                w2r = lambda w, tm=tm: _interp([r[2] for r in tm], [r[1] for r in tm], w)
            else:
                c = next((e for e in evs if e.get("kind") == "catch"), None)
                off = (c["t"] - t_catch) if (c and t_catch is not None) else None
                w2r = (lambda w, off=off: w - off) if off is not None else (lambda w: None)
            r2k = lambda r, tm=tm: _interp([x[1] for x in tm], [x[0] for x in tm], r)
            if ev.get("slow") and tm and not (len(tm[0]) > 2 and tm[0][2] is not None):
                # (a slow take filmed before the clock column: its frame count ran at film speed, the world at a quarter)
                r2k = lambda r, r0=tm[0][1]: (r - r0) / 0.25
            rows = []
            if os.path.exists(f"{takes_dir}/{src}-acts.txt"):
                for line in open(f"{takes_dir}/{src}-acts.txt"):
                    m_ = re.match(r"^([\d.]+) s: w [-\d.]+ (.*)$", line.strip())
                    if m_:
                        acts = {}
                        for part in m_.group(2).split(" | "):
                            w_ = part.split()
                            if len(w_) >= 2:
                                acts[w_[0]] = w_[1]
                        rows.append((float(m_.group(1)), acts))
            cache[src] = (evs, w2r, r2k, rows)
        return cache[src]

    t0, events, acts_out, seen = 0.0, [], [], set()
    for s in shots:
        spd = s.get("speed", 1) or 1
        dur = (s["out"] - s["in"]) / spd
        evs, w2r, r2k, rows = take(s["src"])
        realtime = spd * (0.25 if s["src"] == "slow" else 1.0)
        for kt, acts in rows:
            if s["in"] - 1e-6 <= kt < s["out"]:
                ft = t0 + (kt - s["in"]) / spd
                acts_out.append((ft, {r: (a if realtime >= 0.8 else "rest") for r, a in acts.items()}))
        if not any(a == t0 for a, _ in acts_out):  # (the shot's first instant carries its acts: no footfalls run on from the last shot)
            near = min(rows, key=lambda r: abs(r[0] - s["in"]), default=None)
            if near:
                acts_out.append((t0, {r: (a if realtime >= 0.8 else "rest") for r, a in near[1].items()}))
        for e in evs:
            if e.get("kind") not in AUDIO_KINDS:
                continue
            r = w2r(e["t"])
            kt = r2k(r) if r is not None else None
            if kt is None or not (s["in"] - 1e-6 <= kt < s["out"] + 1e-6):
                continue
            ft = round(t0 + (kt - s["in"]) / spd, 3)
            key = (e["kind"], e.get("a"), round(ft, 1))
            if key in seen:
                continue
            seen.add(key)
            events.append({"t": ft, "kind": e["kind"], "a": role.get(e.get("a"), e.get("a")), "b": role.get(e.get("b"), e.get("b")), "strength": e.get("strength", 1)})
        if s.get("desc") == "act: contact (freeze)":
            events.append({"t": round(t0, 3), "kind": "strike", "a": cast[0]["role"], "b": cast[1]["role"] if len(cast) > 1 else None, "strength": 1})
        t0 += dur
    if not events and not acts_out:
        return None
    d = f"{run}/edit/sound/{name.rsplit('.', 1)[0]}"
    os.makedirs(d, exist_ok=True)
    acts_out.sort(key=lambda r: r[0])
    with open(f"{d}/acts.txt", "w") as f:
        for ft, acts in acts_out:
            f.write(f"{ft:.3f} s: w 0 " + " | ".join(f"{r} {a}" for r, a in acts.items()) + "\n")
    json.dump(sorted(events, key=lambda e: e["t"]), open(f"{d}/events.json", "w"), indent=1)
    json.dump(slugs, open(f"{d}/cast.json", "w"))
    tool = f"{C.REPO}/scripts/lib/ark-audio"
    if not os.path.exists(tool):
        C.log("film sound: no scripts/lib/ark-audio (C34-ANIM) on this checkout")
        return None
    subprocess.run(["bash", tool, "from-events", "--events", f"{d}/events.json", "--acts", f"{d}/acts.txt", "--cast", f"{d}/cast.json", "--out", f"{d}/timeline.json", "--surface", surface, "--duration", f"{end:.2f}", "--seed", "7"], check=True)
    subprocess.run(["bash", tool, "render", "--timeline", f"{d}/timeline.json", "--out", f"{d}/stem.wav", "--credits", f"{d}/credits.json", "--lufs", "-14"], check=True)
    subprocess.run(["bash", tool, "credits", "--credits", f"{d}/credits.json", "--md", f"{d}/CREDITS.md"], check=True)
    os.makedirs(f"{run}/audio/dl", exist_ok=True)
    shutil.copy(f"{d}/stem.wav", f"{run}/audio/dl/{name}")
    return {"file": name, "credits": f"{d}/CREDITS.md", "events": len(events)}


def blood_check(mp4, tl, a_name, b_name, model="claude-haiku-5-5"):
    """QC (owner 12-12, "where is the blood??"): a kill master shows blood clearly at the strike's after-hit, and on the
    prey or the predator's muzzle in at least one more of: the contact freeze, the payoff."""
    from pydantic import BaseModel
    from typing import List

    class Frame(BaseModel):
        index: int
        blood: bool
        what: str

    class Verdict(BaseModel):
        frames: List[Frame]

    t, want = 0.0, {}
    for s in tl["shots"]:
        dur = (s["out"] - s["in"]) / s.get("speed", 1)
        for key in ("act: contact (freeze)", "act: after (slow)"):
            if s.get("desc") == key:
                want[key] = t + dur * 0.6
        if str(s.get("desc", "")).startswith("payoff") and "payoff" not in want:
            want["payoff"] = t + dur / 2
        t += dur
    paths = []
    for i, (k, at) in enumerate(want.items()):
        p = f"{os.path.dirname(mp4)}/qc-blood-{i}.jpg"
        subprocess.run([C.FFMPEG, "-hide_banner", "-loglevel", "error", "-y", "-ss", f"{at:.2f}", "-i", mp4, "-frames:v", "1", "-vf", "scale=540:-2", "-q:v", "3", p], check=True)
        paths.append((i, k, p))
    v = C.llm_parse("qc blood", "You check frames of a nature-documentary style animal fight film. For each numbered frame: is blood clearly visible (dark red, wet, on fur, a muzzle, the ground, or a spray)? Not a red-brown coat colour, not shadows.",
                    f"Predator {a_name}, prey {b_name}. Frames: " + ", ".join(f"#{i} ({k})" for i, k, _ in paths), Verdict, model=model, max_tokens=800, images=[p for _, _, p in paths])
    got = {paths[f.index][1]: f.blood for f in v.frames if 0 <= f.index < len(paths)}
    ok = got.get("act: after (slow)", False) and sum(1 for x in got.values() if x) >= 2
    return {"check": "blood: clearly visible at the after-hit and one more (kill masters)", "ok": ok, "detail": ", ".join(f"{k}: {'yes' if x else 'no'}" for k, x in got.items())}


def turns(voice, gap=0.12):
    """QC (story rules 12-12): one speaker at a time: no voice line starts before the last one ended (+ a breath)."""
    spans = sorted((v["at"], v["at"] + v["to"] - v["from"], v["line"]) for v in voice)
    bad = [f"{a[2]} / {b[2]} ({b[0] - a[1]:+.2f} s)" for a, b in zip(spans, spans[1:]) if b[0] < a[1] + gap]
    return {"check": "dialogue: one speaker at a time (no line over another)", "ok": not bad, "detail": "; ".join(bad) or f"{len(spans)} lines, clean turns"}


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
    order = [prefer] + [t for t in TAKE_ORDER if t != prefer and t not in avoid]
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


STORY_CRAFT = """Story craft (owner's story rules, 12-12), principles not templates:
- Fables (Aesop: The Tortoise and the Hare, The Lion and the Mouse, The Fox and the Crow; Kipling's Jungle Book and Just
  So Stories): the moral comes from the hero's own choice, shown, never preached.
- The Pixar story spine: Once upon a time … / Every day … / One day … / Because of that … / Because of that … / Until
  finally … / Ever since …
- Three acts, want vs obstacle: one hero, one clear want, one obstacle in the way.
- Setup and payoff (Chekhov's gun): the thing that wins at the end is shown or said early.
Every panel is CAUSED by the one before ("because of that"), never "and then". Nothing random. The ending is the result
of the hero's choice, and that choice IS the hero's lesson. A five-year-old must be able to retell it.
Dialogue: one speaker per panel at most, short complete lines, the listener visibly reacting; fewer words, let the
action tell it; with the sound off the pictures alone still tell the story."""


def story_script(info, beats, backend=None, model="claude-sonnet-5-5", tries=5, log=None):
    """The storyboard first, then the words (owner's story rules 12-12): numbered panels on the film's beats, judged by a
    'five-year-old' who sees only the panels and must retell hero, want, obstacle, action, ending and lesson; a grader
    compares. A failing board is rewritten with the grader's notes (at most `tries`); only a passing board becomes the
    script. Returns (script, record) — record has every board, retelling and verdict for SCRIPT.md."""
    from pydantic import BaseModel, Field
    from typing import List

    class Panel(BaseModel):
        n: int
        beat: str = Field(description="the beat id this panel plays over")
        sees: str = Field(description="what we see, plainly, matching the beat's footage; the animals called by call_a / call_b")
        speaker: str = Field(description="'A', 'B' or 'none'")
        line: str = Field(description="the spoken line ('' when none); within the beat's word budget")
        because: str = Field(description="why this panel follows from the one before")

    class Board(BaseModel):
        sources: List[str] = Field(description="which real stories / structures this draws on, and what from each")
        call_a: str = Field(description="what the pages call speaker A: short and plain, never the same as call_b (two of one kind: a name, e.g. 'Flint the iguana')")
        call_b: str = Field(description="what the pages call speaker B, told apart from A at a glance")
        hero: str
        want: str
        obstacle: str
        choice: str = Field(description="what the hero chooses to do: its lesson in action")
        ending: str
        lesson: str
        spine: List[str] = Field(description="the 7 Pixar spine lines for this story")
        panels: List[Panel]
        premise: str
        personality_a: str
        personality_b: str
        hook_text: str
        jump_back: str
        title: str
        hook: str
        card_lesson: List[str]
        post_lesson: str
        hashtags: List[str]

    class Retell(BaseModel):
        retelling: str
        confused: List[str] = Field(description="every 'but why did…?' or 'I don't get…' — empty if none")

    class Grade(BaseModel):
        hero_ok: bool
        want_ok: bool
        obstacle_ok: bool
        action_ok: bool
        ending_ok: bool
        lesson_ok: bool
        gaps: List[str] = Field(description="ONLY breaks in the story chain: the child got one of the six items wrong, or a step in the chain (want → obstacle → choice → action → ending) happens with NO cause on the page, or a contradiction, a random event, a misread of who did what. NOT a gap: 'how exactly' questions about a step whose cause IS on the page (the child's own answer counts), what the film leaves off screen on purpose (death, eating, what happens next), feelings, the future, biology trivia, wording the child read right in the end")
        notes: List[str] = Field(description="what to fix in the board for each miss and each real gap")

    a, b = info["A"], info["B"]
    sex = lambda x: {"m": "male", "f": "female"}.get(str(x.get("sex") or "").lower()[:1], "sex not recorded")
    rows = "\n".join(f"- beat `{x['id']}` (about {x['dur']:.1f} s{', slow motion' if x.get('slow') else ''}): on screen: {x['shows']}. Words: {x['words'][0]}–{x['words'][1]} if anyone speaks.{(' ' + x['note']) if x.get('note') else ''}" for x in beats if x.get("words"))
    system = ("You storyboard a short vertical AnimalDex Ark film: two Ark animals (AI characters) in a real 3D simulation; "
              "what happens on screen is a REAL encounter from the Ark's record, replayed, so the pictures are fixed: the board "
              "must tell a story those pictures show. Nature-documentary honesty, character, tension. The words match the "
              "picture: each animal is its kind or a word true of either sex unless its sex is given; no one-sex traits "
              "(antlers, roars, harems) unless given. ElevenLabs v3 tags in square brackets, sparingly.\n\n" + STORY_CRAFT + "\n\n" + S2.HOOKS)
    user0 = (f"Speaker A: {a['name']} ({sex(a)}), {a.get('kg', '?')} kg. Its lesson: \"{a['lesson']}\". {a.get('expression') or ''}\n"
             f"Speaker B: {b['name']} ({sex(b)}), {b.get('kg', '?')} kg. Its lesson: \"{b['lesson']}\". {b.get('expression') or ''}\n"
             f"What the record says happened: {info['what']}.\n"
             f"The hero is A; A's choice is A's lesson. The film opens on the decisive moment (the `act` beat's picture) under "
             f"`hook_text`, then `jump_back` takes us to the start; the panels then run in the beats' order.\n\n"
             f"Beats in order:\n{rows}\n\n"
             "Show only what the beats' footage shows (no extra animals, no herd unless it is on screen); after a catch the "
             "film shows the takedown and the prey going down, never feeding. The lesson line speaks to the viewer about the "
             "hero's choice in THIS film: no new events (mates, young, the future). "
             "Five-year-old simple: the want is concrete (food, a place, to win) and said in the hero's FIRST line; any "
             "backstory is one plain clause a child already understands; every worry or move the other animal shows is "
             "answered on the page (it looks, sees nothing, settles back); the obstacle is beaten by an action we SEE; the "
             "lesson is said in plain child words tied to that action (the species lesson in spirit, not its grown-up wording). "
             "One panel per beat above, in order (the `act` beat's line is one or two words at most). Also: `hook_text` (at most 6 "
             "words, on screen, a true claim), `jump_back` (at most 4 words), `title` (2–4 words), `hook` (post caption's first "
             "line, under 90 characters), `card_lesson` (2–3 lines, each at most 22 characters), `post_lesson` (one sentence), "
             "`hashtags` (3–4, lower case, A's animal first, ending with #AnimalDex).")
    record, notes = [], []
    for k in range(tries):
        user = user0 + ("\n\nThe last board FAILED the five-year-old test. Fix these:\n- " + "\n- ".join(notes) if notes else "")
        board = C.llm_parse(f"battle board {kebab(a['name'])}-{kebab(b['name'])} try {k}", system, user, Board, model=model, max_tokens=5000, backend=backend).model_dump()
        pages = "\n".join(f"Page {p['n']}: {p['sees']}" + (f" {board.get('call_a') or 'The ' + a['name'] if p['speaker'] == 'A' else board.get('call_b') or 'The ' + b['name']} says: \"{p['line']}\"" if p['speaker'] in ('A', 'B') and p['line'] else "") for p in board["panels"])
        pages = f"(First, a flash of the big moment with the words: \"{board['hook_text']}\"; then \"{board['jump_back']}\".)\n" + pages + "\nLast page: " + " / ".join(board["card_lesson"])
        kid = C.llm_parse(f"battle board judge {k}", "You are five years old. A grown-up reads you a picture book, page by page. Then you tell the story back in your own simple words: who it is about, what they wanted, what went wrong, what they did, how it ended, and what they learned. If anything did not make sense, say what (\"but why did…?\").", pages, Retell, model=model, max_tokens=1500, backend=backend).model_dump()
        g = C.llm_parse(f"battle board grade {k}", "You check a child's retelling of a storyboard against what the board means. Strict: each item is right only if the child got it in substance. Notes say exactly what in the board caused each miss or confusion.",
                        f"The board means:\nhero: {board['hero']}\nwant: {board['want']}\nobstacle: {board['obstacle']}\naction (the choice): {board['choice']}\nending: {board['ending']}\nlesson: {board['lesson']}\n\nThe child heard only these pages:\n{pages}\n\nThe child's retelling:\n{kid['retelling']}\nThe child was confused by: {kid['confused'] or 'nothing'}",
                        Grade, model=model, max_tokens=1500, backend=backend).model_dump()
        # (owner: "any retelling error, 'why did that happen?' gap or random event fails the board"; a child's idle curiosity
        # about feelings or what happens next is not a gap)
        ok = all(g[x] for x in ("hero_ok", "want_ok", "obstacle_ok", "action_ok", "ending_ok", "lesson_ok")) and not g["gaps"]
        record.append({"try": k, "board": board, "pages": pages, "retelling": kid, "grade": g, "pass": ok})
        if log:
            log(f"storyboard try {k}: {'PASS' if ok else 'FAIL'} gaps={g['gaps']} notes={g['notes']}")
        if ok:
            lines = [{"beat": p["beat"], "speaker": p["speaker"], "text": p["line"]} for p in board["panels"] if p["speaker"] in ("A", "B") and p["line"].strip()]
            script = {k2: board[k2] for k2 in ("premise", "personality_a", "personality_b", "hook_text", "jump_back", "title", "hook", "card_lesson", "post_lesson", "hashtags")}
            script.update({"lines": lines, "board_pass": True})
            return script, record
        notes = notes + [f"(try {k + 1}) {x}" for x in g["notes"] + [f"a real gap: {c}" for c in g["gaps"]]]  # (all of them: a rewrite must not reopen an old gap)
    return None, record


def script_md(path, record, info, event_note):
    """SCRIPT.md: the real stories drawn on, the spine, the board's panels, the five-year-old's retelling and the verdict."""
    out = [f"# {info['A']['name']} and {info['B']['name']} — story and storyboard", "", f"Event: {event_note}", ""]
    for r in record:
        bd = r["board"]
        out += [f"## Board, try {r['try'] + 1}: {'PASS' if r['pass'] else 'FAIL'}", "", "**Drawn on:**"] + [f"- {x}" for x in bd["sources"]] + ["",
                f"**Hero** {bd['hero']} · **wants** {bd['want']} · **obstacle** {bd['obstacle']} · **choice (the lesson)** {bd['choice']} · **ending** {bd['ending']}", "",
                "**Story spine:**"] + [f"{i + 1}. {x}" for i, x in enumerate(bd["spine"])] + ["", "| # | beat | we see | who speaks | line | because |", "|---|---|---|---|---|---|"]
        out += [f"| {p['n']} | {p['beat']} | {p['sees']} | {p['speaker']} | {p['line']} | {p['because']} |" for p in bd["panels"]]
        out += ["", f"**Hook:** {bd['hook_text']} · **jump back:** {bd['jump_back']} · **card:** {' / '.join(bd['card_lesson'])}", "",
                "**The five-year-old's retelling (judge saw only the pages):**", "", "> " + r["retelling"]["retelling"].replace("\n", "\n> "), "",
                f"Asked: {r['retelling']['confused'] or 'nothing'}", "", f"Real story gaps (fail the board): {r['grade'].get('gaps') or 'none'}", "", "Grade: " + ", ".join(f"{k}: {'yes' if v else 'NO'}" for k, v in r["grade"].items() if k.endswith("_ok")) + (f" · notes: {r['grade']['notes']}" if r["grade"]["notes"] else ""), ""]
    open(path, "w").write("\n".join(out))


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


def make(takes_dir, out_root, backend=None, music_i=None, voices_file=None, hook=True, voyage=None, board_only=False, inapp_takes=None, no_touch=False):
    scout = jload(f"{takes_dir}/scout.json")
    if no_touch:
        scout["no_touch"] = True  # (a contest whose rivals never touch on screen: told as a face-off and a break)
    ph = phases(scout)
    cast = scout["cast"]
    A, B = cast[0], cast[1]
    voices_all = jload(f"{C.HOME}/voices.json", {})
    rec = records(voyage, {A["id"], B["id"]})
    info = {"A": {**species(A["slug"], None), "name": A["name"], "sex": rec.get(A["id"], {}).get("sex")}, "B": {**species(B["slug"], None), "name": B["name"], "sex": rec.get(B["id"], {}).get("sex")},
            "what": f"{scout['kind']}: {A['name']} ({A['role']}) and {B['name']} ({B['role']}); " + (
                (f"two rivals of one kind: they size each other up with displays (their acts on screen) and face off at close range, never touching; the rival breaks away and runs: {A['name']} (A) wins without a fight, nobody is hurt" if scout.get("no_touch") else
                 f"two rivals of one kind: they size each other up (their acts on screen), close in and fight; the rival breaks off and runs: {A['name']} (A) wins, nobody is hurt") if scout.get("kind") == "contest"
                else "the hunter catches it" if scout.get("catchFrame") is not None else "it gets away")}
    m, chase = ph["moment"], ph["chase"]
    slow_m = min(60, scout["moment"]) * 4 / 30  # (the slow take starts 60 scout frames (2 s) before the moment, at 1/4 speed)
    # (the brief: frame 1 tight on the lunge, both in it: the charge's last 1.2 s into the contact and 0.4 s past it, the
    # platform cut's own limit)
    cold = {"id": "cold", "take": "slow", "in": slow_m - 0.9, "out": slow_m + 0.4, "dur": 1.6}
    cold_speed = round((cold["out"] - cold["in"]) / cold["dur"], 4)   # (a touch slower still, to fill 1.6 s)
    cold_hit = round(0.9 / cold_speed, 2)                               # (the contact, on screen)
    ambush = m - chase < 2.0  # (a short burst after a long approach: a stalk, not a chase)
    # The beats before the moment, laid back from it on the one clock (each take is the same event from another camera):
    # nominal lengths squeezed into the time there is (never under 1.1 s; the first ones start at 0 and may overlap).
    pre = [("back", "wide", 1.2, "-", None, None),
           ("setup", "tightP", 2.6, "A", (4, 9), "What A wants, in character."),
           ("other", "tightQ", 2.4, "B", (3, 8), "B in character, unaware or defiant: the viewer knows more than B."),
           ("turn", "otsQ", 2.8, "A", (5, 11), "A's lesson comes in as how it will win."),
           ("close", "track", 2.4, "B then A", (2, 8), ("The face-off's last seconds: B's dare, A's answer. Short, sharp." if scout.get("kind") == "contest" else "The stalk's last steps: B senses something (a short uneasy line), A answers under its breath." if ambush else "The chase: B's panic or dare, A's answer. Short, sharp.")),
           ("build", "tightP", 1.0, "A", (1, 3), "A whisper, a breath before.")]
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
    B_.append({"id": "payoff", "take": "contact", "in": m + 0.6, "out": min(down, m + 3.2), "who": "A", "words": (3, 8), "note": "The outcome, said in character; no gloating."})
    lesson_need = 2.8 + CARD_S + 0.6
    B_.append({"id": "lesson", "take": "tightP", "in": max(m + 1.0, min(m + 3.2, down + 0.3 - lesson_need)), "out": min(ph["end"], down + 0.3), "who": "A", "words": (6, 12), "lesson": True, "note": "Over the last action, before the card: A's lesson as advice to the viewer, in character."})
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
            b["take"], b["in"], b["out"] = best_spot(takes_dir, b["take"], b["in"], b["out"], b["need"], avoid=B_FACES if b["need"] == (0,) else A_FACES if b["need"] == (1,) else (),
                                                     lo=0.0, hi=(m - 0.2) if pre_beat else 1e9, slide=3.0 if pre_beat else 0.0, prev=prev)
            prev = b["take"]
        b["shows"] = acts_text(takes_dir, b["take"], b["in"], b["out"]) if b["take"] != "slow" else ("slow motion: the rival breaks away and runs; they never touch" if scout.get("no_touch") else "the decisive moment in slow motion")
        if scout.get("no_touch"):  # (the engine's "fight" act is a face-off on screen: no contact is drawn)
            b["shows"] = re.sub(r"\bfight\b", "face-off (no touching)", b["shows"])
        # (after the moment the engine's act words mislead a writer ("prey run" while held read as a herd running off,
        # "eat" as feeding): what the footage shows, in plain words)
        if b["id"] in ("payoff", "lesson") and scout.get("kind") == "meal":
            dn = ph.get("down")
            b["shows"] = (f"the {A['name']} has caught the {B['name']} and holds on; the {B['name']} struggles to break free" if dn is None or b["out"] <= dn + 0.05
                          else f"the {B['name']} struggles, then goes down; the {A['name']} stands over it (no feeding shown)")
        elif b["id"] in ("payoff", "lesson") and scout.get("kind") == "contest":
            b["shows"] = f"the rival {B['name']} breaks off and runs; the {A['name']} stands its ground"
    # The jump back ("Minutes earlier..."): an establishing 1.2 s before the moment — the hunter on a wide camera (wide,
    # track, two), else the prey unaware on its face camera — the earliest one framed that no other beat already plays.
    back = next(b for b in B_ if b["id"] == "back")
    used = [(b["take"], b["in"], b["out"]) for b in B_ if b["id"] != "back"]
    spots = [(t, nd, round(x * 0.3, 2)) for t, nd in (("wide", (0,)), ("track", (0,)), ("two", (0,)), ("tightQ", (1,)), ("faceQ", (1,))) for x in range(int(max(0.0, m - 1.5) / 0.3) + 1)]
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
    if not script or not script.get("board_pass"):
        # (owner's story rules 12-12: no board that fails the five-year-old test is ever voiced or cut)
        script, record = story_script(info, B_, backend=backend, log=C.log)
        script_md(f"{run}/SCRIPT.md", record, info, f"{scout['kind']} {scout.get('event', '')}: {info['what']}")
        json.dump(record, open(f"{run}/storyboards.json", "w"), indent=1)
        if not script:
            return {"ok": False, "run": run, "mp4": None, "platform": None, "hooked": {}, "checks": [{"check": "storyboard: a five-year-old can retell it", "ok": False, "detail": "no board passed in 5 tries; see SCRIPT.md"}]}
        json.dump(script, open(f"{run}/script.json", "w"), indent=1)
    if board_only:
        return {"ok": True, "run": run, "mp4": None, "platform": None, "hooked": {}, "checks": [], "script": script}
    # voices: each species' own (the same voice in every film), else the fallback narrator
    def vfor(slug):
        v = voices_all.get(slug)
        return v or {"voice_id": "JBFqnCBsd6RMkjVDRZzb", "name": "George (premade)", "seed": 7}
    voices = {"A": vfor(A["slug"]), "B": vfor(B["slug"])}
    if voices["A"]["voice_id"] == voices["B"]["voice_id"]:
        # (two of one kind: the rival another voice, of its recorded sex where known (the board's he/she follows it))
        fem = str(info["B"].get("sex") or "").lower()[:1] == "f"
        voices["B"] = {"voice_id": "XrExE9yKIg1WjnnlVkGX", "name": "Matilda (premade)", "seed": 7} if fem else {"voice_id": "N2lVS1w4EtoT3dr4eOWO", "name": "Callum (premade)", "seed": 11}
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
        said = open(mp3 + ".txt").read() if os.path.exists(mp3 + ".txt") else None
        if not os.path.exists(mp3 + ".align.json") or (said is not None and said != l["text"]):
            C.el_speak(v["voice_id"], l["text"], mp3, f"battle {key}", seed=v.get("seed", 7), stability=0.0 if b["id"] == "build" else 0.5, fallback_voice_id=v.get("fallback_voice_id"))
            open(mp3 + ".txt", "w").write(l["text"])  # (the cache is the line's words, not its beat: a new board re-voices)
        ws = S2.word_times(jload(mp3 + ".align.json"))
        dur = C.probe_duration(mp3)
        t0, t1 = max(0.0, ws[0]["t0"] - 0.06), min(dur, ws[-1]["t1"] + 0.14)
        takes[key] = {"from": t0, "to": t1, "span": t1 - t0, "words": ws, "line": l["text"]}
    # ---- timeline ----
    shots, voice, phrases, flashes, rows = [], [], [], [], []
    T = 0.0
    def shot(src, a, b, dur, speed=None, extra=None, need=(0,), desc=""):
        nonlocal T
        s = {"src": src, "in": round(a, 3), "out": round(b, 3), "grade": "golden", "v": "v", "desc": desc, "need": list(need)}
        if speed:
            s["speed"] = speed
        if extra:
            s.update(extra)
        shots.append(s)
        T += dur
    voice_end = [0.0]
    def say(key, at, style="line", gain=0):
        v = takes.get(key)
        if not v:
            return 0
        # (story rules 12-12: one speaker at a time, never a line over another: a line waits for the last to end)
        at = max(at, voice_end[0] + 0.15)
        voice_end[0] = at + v["span"]
        voice.append({"line": key.replace(":", "_"), "from": round(v["from"], 3), "to": round(v["to"], 3), "at": round(at, 3), **({"gain_db": gain} if gain else {})})
        phrases.append({"id": key.replace(":", "_"), "words": [{"w": w["w"], "t0": round(at + w["t0"] - v["from"], 3), "t1": round(at + w["t1"] - v["from"], 3)} for w in v["words"]], "style": style, "who": "B" if key.endswith(":B") else "A"})
        return v["span"]
    # cold open
    shot("slow", cold["in"], cold["out"], COLD_S, speed=cold_speed, extra={"decisive": True, "shake": [[cold_hit, 26, 0.4]]}, desc="cold: the moment", need=(0, 1))
    flashes.append(cold_hit)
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
            # (coordinator 12-12: a speed ramp you can feel: real time → half → quarter into the contact, a 0.3 s freeze on
            # the contact with a flash, a hard jolt and a punch-in, then the slow motion runs on. The slow take is 1/4 speed.)
            c = slow_m
            shot("slow", c - 4.0, c - 2.0, 0.5, speed=4, desc="act: in (real time)", need=(0,))
            shot("slow", c - 2.0, c - 0.9, 0.55, speed=2, desc="act: in (ramp)", need=(1,))  # (the other bolts as the hunter charges in from the edge)
            shot("slow", c - 0.9, c, 0.9, extra={"decisive": True, "zoom": [1.0, 1.12, 0.5, 0.45]}, desc="act: strike (slow)", need=(0,))
            st = T
            shot("slow", c, c + 0.034, 0.3, speed=round(0.034 / 0.3, 4), extra={"decisive": True, "zoom": [1.12, 1.18, 0.5, 0.45], "shake": [[0.0, 46, 0.45]]}, desc="act: contact (freeze)", need=(0,))
            shot("slow", c + 0.034, c + 1.3, 1.27, extra={"decisive": True, "zoom": [1.18, 1.06, 0.5, 0.45], "shake": [[0.0, 22, 0.5]]}, desc="act: after (slow)", need=(0,))
            strike_t = st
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
                take_k = best_spot(takes_dir, take_k, a0, a0 + d, (0,), avoid=tuple(used_k[-1:]) + B_FACES, slide=0.0, prev=used_k[-1] if used_k else None)[0]
                shot(take_k, a0, a0 + d, d, desc=f"lesson: {take_k}", need=(0,))
                used_k.append(take_k)
                a0 += d
            card_take = best_spot(takes_dir, "two", a0, a0 + CARD_S, (0,), slide=0.0, prev=used_k[-1])[0]
            shot(card_take, a0, a0 + CARD_S, CARD_S, extra={"under_card": True}, desc=f"lesson card: {card_take}", need=(0,))
            if vA:
                say(b["id"], T0 + 0.15)
            marks[b["id"]] = (T0, need_s)
            continue
        # (12-12 QC: a beat capped at its footage while its line ran longer pushed every later line on: "Hm?" over the
        # contact freeze, "Now!" after the kill. A beat lasts until its own line has ended (after any wait for the last
        # speaker); a beat before the moment takes its extra footage from earlier, never past the moment.)
        lead_in = max(0.08, voice_end[0] + 0.15 - T0) if (vA or vB) else 0.08
        dur = max(1.3, lead_in + span + 0.35) if (vA or vB) else min(max(1.3, span + 0.45), max(1.3, b["dur"]))
        if b["id"] in ("setup", "other", "turn", "close", "build") and b["in"] + dur > m - 0.2:
            b["in"] = max(0.0, m - 0.2 - dur)
        if dur > b["dur"] + 0.05 and b["take"] != "slow":
            # (the longer window chosen again: the layout framed only the beat's first `dur` seconds)
            pre = b["id"] in ("setup", "other", "turn", "close", "build")
            b["take"], b["in"], _ = best_spot(takes_dir, b["take"], b["in"], b["in"] + dur, need, avoid=B_FACES if tuple(need) == (0,) else A_FACES if tuple(need) == (1,) else (),
                                              lo=0.0, hi=(m - 0.2) if pre else 1e9, slide=2.0 if pre else 0.6, prev=shots[-1]["src"] if shots else None)
        if dur > S2.SHOT_MAX + 0.05:
            half = dur / 2
            alt = best_take(takes_dir, {"faceP": "two", "faceQ": "two", "two": "faceP", "track": "two", "wide": "two", "tightP": "otsQ", "tightQ": "otsP", "otsQ": "tightP", "otsP": "tightQ", "contact": "tightP"}.get(b["take"], "two"), b["in"] + half, b["in"] + dur, need, avoid=(b["take"],) + (B_FACES if need == (0,) else A_FACES if need == (1,) else ()))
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
    fx = [{"file": "hit", "at": 0.0, "gain_db": 2}, {"file": "whoosh", "at": round(cold_hit - 0.3, 2), "gain_db": 2}, {"file": "hit", "at": cold_hit, "gain_db": 3}, {"file": "whoosh", "at": 1.55, "gain_db": 0},
          {"file": "whoosh", "at": round(strike - 0.7, 2), "gain_db": 4}, {"file": "hit", "at": round(strike, 2), "gain_db": 4}]
    # (the owner 12-12: real animal sounds + SFX: the shared ark_audio stem on the film's clock, a bed under the voice;
    # with it the wind sits lower and the stock strike hit steps back behind the real impact)
    import arkstory
    arkstory.setup_run_audio(run)
    snd = None
    try:
        snd = film_sound(run, takes_dir, scout, shots, END)
    except Exception as e:  # noqa: BLE001
        C.log("film sound failed (the film keeps voice + music):", str(e)[:300])
    def with_sound(beds_, fx_, snd_):
        if not snd_:
            return beds_, fx_
        b2 = [{**b, "gain_db": -7} for b in beds_] + [{"file": snd_["file"], "from": 0.0, "at": 0.0, "dur": END, "gain_db": 0, "fade_in": 0.02, "fade_out": 0.8}]
        f2 = [{**f, "gain_db": f["gain_db"] - 5} if abs(f["at"] - strike) < 0.05 and f["file"] == "hit" else f for f in fx_]
        return b2, f2
    beds, fx = with_sound(beds, fx, snd)
    sys.path.insert(0, f"{C.REPO}/scripts/ark-ministory3")
    import captions2
    pdir = f"{run}/edit/gfx/plates"
    plates = captions2.render({"out": pdir, "phrases": phrases, "flashes": flashes})
    slug = f"{kebab(A['name'].split()[-1])}-{kebab(script['title'])}"[:60].strip("-")
    tl = {"name": slug, "story": "s", "end": END, "shots": shots, "voice": voice, "fx": fx, "music": mus, "beds": beds,
          "card": {"at": card_at, "fade": 0.3}, "cold": True, "glow": 0.16, "plates": plates, "plates_dir": pdir, "poster_at": round(strike + 0.2, 2), "sound_credits": snd["credits"] if snd else None,
          "ark": {"event": scout["event"], "kind": scout["kind"], "cast": [f"{x['role']}:{x['name']}" for x in cast]}}
    # (build.py reads shots/<v>/<src>.mp4 and audio/ from MS_ROOT: the takes and the shared audio are linked in)
    os.makedirs(f"{run}/shots", exist_ok=True)
    if os.path.islink(f"{run}/shots/v") and os.path.realpath(f"{run}/shots/v") != os.path.realpath(takes_dir):
        os.remove(f"{run}/shots/v")  # (a re-film: the link to the old takes would cut the new edit from old footage)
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
        if inapp_takes:  # (the no-blood takes linked first: the platform cut's after-contact shots come from them)
            if os.path.islink(f"{run}/shots/inapp"):
                os.remove(f"{run}/shots/inapp")
            os.symlink(inapp_takes, f"{run}/shots/inapp")
        after_hit = False
        for s in shots:
            if after_hit and inapp_takes:
                # (owner 12-12: the platform cut's blood stops 0.4 s after contact: from the freeze on, the same clock
                # filmed without the blood layer)
                s = {**s, "v": "inapp"}
            if s.get("desc") == "act: contact (freeze)":
                after_hit = True
            if s.get("desc") == "act: after (slow)":
                # (the strike and the 0.3 s contact freeze stay: the impact is seen; the slow aftermath becomes the wide a
                # moment later, the same length)
                rest = (s["out"] - s["in"]) / s.get("speed", 1)
                cut_shots.append({"src": "wide", "in": round(m + 1.2, 3), "out": round(m + 1.2 + rest, 3), "grade": "golden", "v": "inapp" if inapp_takes else "v", "desc": "act: after (wide)", "need": [0]})
            else:
                cut_shots.append(s)
        tlp = {**tl, "name": f"{slug}-platform", "shots": cut_shots}
        if snd:
            try:
                sp = film_sound(run, takes_dir, scout, cut_shots, END, name="ark-stem-platform.wav")
                if sp:
                    tlp["beds"] = [({**b, "file": sp["file"]} if b["file"] == snd["file"] else b) for b in tl["beds"]]
            except Exception as e:  # noqa: BLE001
                C.log("platform film sound failed (keeps the master's stem):", str(e)[:300])
        json.dump(tlp, open(f"{run}/edit/tl-platform.json", "w"), indent=1)
        with open(f"{run}/logs/build-platform.log", "w") as f:
            subprocess.run([sys.executable, f"{C.REPO}/scripts/ark-ministory3/build.py", f"{run}/edit/tl-platform.json", "9x16"], check=True, env=env, stdout=f, stderr=subprocess.STDOUT)
        platform_mp4 = f"{run}/edit/out/{slug}-platform_9x16.mp4"
        # ---- the in-app cut (owner 12-12: "in-app none"): the platform cut's clock from the same replay filmed without
        # the blood layer (`--anim breath,lookat,settle,react,contact,acts`), the app's own copy (720 wide, no words)
        if inapp_takes:
            tli = {**tlp, "name": f"{slug}-inapp", "shots": [{**x, "v": "inapp"} for x in tlp["shots"]]}
            json.dump(tli, open(f"{run}/edit/tl-inapp.json", "w"), indent=1)
            with open(f"{run}/logs/build-inapp.log", "w") as f:
                subprocess.run([sys.executable, f"{C.REPO}/scripts/ark-ministory3/build.py", f"{run}/edit/tl-inapp.json", "9x16", "--inapp"], check=True, env=env, stdout=f, stderr=subprocess.STDOUT)
    # ---- QC ----
    texts = [l["text"] for l in script["lines"]] + script["card_lesson"] + [script["hook_text"], script["jump_back"], script["hook"], script["post_lesson"]]
    checks = [visibility(takes_dir, [s for s in shots if not s.get("under_card")], len(cast)), Q.pacing(tl), Q.words(texts), turns(voice)]
    beats_j = [{"id": b["id"], "shows": b["shows"], "line": " / ".join(t["line"] for k, t in takes.items() if k.split(":")[0] == b["id"])} for b in B_]
    kill = scout.get("catchFrame") is not None and scout.get("kind") != "contest"
    for fn in (lambda: Q.acts_judge(beats_j), lambda: Q.vision(out_mp4, {**tl, "shots": shots}, [A["name"], B["name"]], big=True)) + ((lambda: blood_check(out_mp4, tl, A["name"], B["name"]),) if kill else ()):
        try:
            checks.append(fn())
        except Exception as e:  # noqa: BLE001
            checks.append({"check": "judge", "ok": False, "detail": f"judge failed: {e}"[:200]})
    i, tp = C.loudness(out_mp4)
    checks += [{"check": "loudness −14 LUFS ±1", "ok": abs(i + 14) <= 1.0, "detail": f"{i:.1f} LUFS"}, {"check": "true peak ≤ −1 dBTP", "ok": tp <= -1.0, "detail": f"{tp:.1f} dBTP"}]
    checks.append({"check": "real animal sound + SFX (ark_audio stem)", "ok": bool(snd), "detail": f"{snd['events']} body events on the film clock, credits {snd['credits']}" if snd else "no stem: voice + music only"})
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
        r = make(arg("--takes"), arg("--out"), hook="--no-hook" not in sys.argv, voyage=arg("--voyage"), board_only="--board-only" in sys.argv, inapp_takes=arg("--inapp-takes"), no_touch="--no-touch" in sys.argv)
        print(json.dumps({k: r[k] for k in ("ok", "run", "mp4", "platform", "hooked")}))
