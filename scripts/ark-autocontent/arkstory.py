"""Daily Ark mini story, fully automatic (lane C34-AUTOCONTENT, owner 12-10): the approved "Still as a Reed" style.

  python arkstory.py census                 the day's episode census (one page load per island; ~2 min)
  python arkstory.py pick [--n 2]           rank candidates, print the top ones (no spend)
  python arkstory.py make [--slug S] [--enqueue] [--out DIR]   one story end to end

One story = pick (species/episodes) → beats → harness plans → film (steady camera) → script (Claude Haiku, logged) →
voice (ElevenLabs, the species' own voice, logged, day cap) → timeline → cards → edit (build.py) → QC → deliver
(+ enqueue into social-queue/ark-story/ when asked). Everything a story uses lands in its run folder
(HOME/runs/<date>-<slug>/), which is MS_ROOT for the shared round-3/4 tools (gfx.py, build.py).
"""
import collections, glob, json, math, os, re, shutil, subprocess, sys, time

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import common as C
import story2 as S2
import viral_qc as Q

# Lane C34-VIRAL (owner 12-12): v2 = the hook-first, 20–32 s film with a camera director, word captions and the new QC.
# AC_STORY_V=1 keeps the 12-10 film (rollback).
STORY_V = os.environ.get("AC_STORY_V", "2")

W = f"{C.HOME}/work"
STATE = f"{C.HOME}/state"
VOICES = f"{C.HOME}/voices.json"
T_FROM = 1795514400  # the harness's day (2026-11-24) at 10:00 UTC: daylight on both islands
LOCO = {"walk", "go", "wade", "swim", "fly", "take_off", "land", "run", "turn", "rest", "climb", "idle", "glide", "hop", "call", "yawn", "stretch", "groom"}
ANTIC = {"hover", "ambush", "scan", "perch"}
EAT = {"eat", "swallow", "kill", "bite", "feed"}
# (how well a recipe tells a story on screen: a try and a payoff, visible from outside, not just standing about)
RECIPE_SCORE = {"wade_spear": 3, "hover_drop": 3, "worm_pull": 3, "snail_extract": 3, "surface_dive": 2, "anvil_smash": 3, "stick_tool": 3,
                "play_bout": 3, "play_slide": 2.5, "play_run~bow": 2.5, "chase_fish": 2.5, "nest_build": 2.5, "strut_display": 2.5,
                "court_display": 2.5, "court_dance": 2.5, "dig_burrow": 2, "dust_bathe": 2, "pushup": 2, "bill_sweep": 2, "pouch_scoop": 2,
                "talon_grab": 3, "air_plunge": 1.5,
                # (C34-VIRAL 12-12: rival battles first: two animals, a real contest the engine draws in its season)
                "antler_clash": 4, "horn_clash": 4, "box_spar": 4, "jaw_spar": 4, "wrestle": 3.5, "lizard_contest": 3.5, "border_spar": 3.5, "claw_spar": 3.5,
                "court_dance": 2.5, "play_box": 3, "play_bout~pounce": 3, "play_bout~bow": 3, "root_dig": 1.5, "roll": 1.5, "sentinel_post": 1.5, "cache_food": 1, "probe_feed": 1}
# (rigs known to be weak: RIG-FIX lane, Dec 2026)
BAD_RIG = re.compile(r"parrot|macaw|cockatoo|amazon|lorikeet|conure|cockatiel|budgerigar|lovebird|marmoset|howler|siamang")
APPROVED = {  # the hand-made round-4 films: posted or queued; counted for the 30-day species rule
    "grey-heron": ("2026-12-10", "wade_spear"), "common-kestrel": ("2026-12-11", "hover_drop"), "song-thrush": ("2026-12-12", "anvil_smash"),
    "smooth-coated-otter": ("2026-12-13", "play_bout"), "indian-peafowl": ("2026-12-14", "court_display")}


def jload(p, default=None):
    try:
        with open(p) as f:
            return json.load(f)
    except (OSError, ValueError):
        return default


def jdump(o, p):
    os.makedirs(os.path.dirname(p), exist_ok=True)
    with open(p + ".tmp", "w") as f:
        json.dump(o, f, indent=1)
    os.replace(p + ".tmp", p)


# ---------------- census ----------------

def fetch_live():
    import urllib.request
    req = urllib.request.Request("https://animaldex.app/api/ark/voyage", headers={"User-Agent": "AnimalDex-autocontent"})
    d = json.load(urllib.request.urlopen(req, timeout=60, context=C._ssl()))
    if not d.get("available") or not d.get("snapshot", {}).get("animals"):
        raise RuntimeError("live snapshot unavailable")
    jdump(d, f"{W}/live.json")
    return d


def census(min_kg=0.4):
    live = fetch_live()
    mass = jload(f"{C.REPO}/src/ark-scene/real-mass.json")["kinds"]
    by = collections.defaultdict(list)
    for a in live["snapshot"]["animals"]:
        if a.get("activity") == "nocturnal" or mass.get(a["model_slug"], [0])[0] < min_kg:
            continue
        by[(a.get("island"), a["model_slug"])].append(a["id"][:8])
    sh = [f"set -e", f"cd {C.REPO}"]
    nb = ""
    for isl in ("town", "wild"):
        slugs = sorted({s for (i, s) in by if i == isl})
        ids = [x for (i, s), v in by.items() if i == isl for x in v[:3]]
        open(f"{W}/ac-{isl}.js", "w").write("window.__AC=" + json.dumps({"slugs": slugs, "ids": ids, "slots": 180, "from": T_FROM}) + ";1\n")
        sh.append(f"node scripts/ark-social-clips.mjs --live {W}/live.json --out {W}/census-{isl} --island {isl} --hours 10 --size 960x720 "
                  f"--eval {W}/ac-{isl}.js,{C.TOOLS}/census.js {nb} > {W}/census-{isl}.log 2>&1")
        nb = "--no-build"
    open(f"{W}/census.sh", "w").write("\n".join(sh) + "\n")
    C.run(["bash", f"{W}/census.sh"], heavy=True)
    for isl in ("town", "wild"):
        txt = open(f"{W}/census-{isl}.log").read()
        m = re.search(r"EVAL \S+census\.js (\{.*\})\s*$", txt, re.M)
        if not m:
            raise RuntimeError(f"census {isl}: no result (see {W}/census-{isl}.log)")
        jdump(json.loads(m.group(1)), f"{W}/census-{isl}.json")
        os.remove(f"{W}/census-{isl}.log")  # (megabytes of page log)
    jdump({"at": time.time(), "day": C.wib_day()}, f"{W}/census-stamp.json")


# ---------------- pick ----------------

def history():
    h = jload(f"{STATE}/history.json", [])
    rows = [{"slug": s, "day": d, "recipe": r, "source": "round 4"} for s, (d, r) in APPROVED.items()]
    return rows + h


def act_keys(ep):
    return [k for k in ep["keys"] if k["b"] not in LOCO and k["b"] not in EAT and k["b"] not in ANTIC]


def episode_ok(ep):
    acts = act_keys(ep)
    return ep["container"] is None and (ep["t1"] - ep["t0"]) >= 6 and acts and sum(k["t1"] - k["t0"] for k in acts) >= 1.0


def miss_then_make(ep):
    flags = [k["caught"] for k in ep["keys"] if k["caught"] is not None]
    return False in flags and True in flags and flags.index(False) < len(flags) - 1 - flags[::-1].index(True)


def candidates():
    """Every (species, island, animal, recipe) the day's census can tell a story with, scored; best first."""
    cards = jload(f"{C.REPO}/src/data/ark-species-cards.json")["bySlug"]
    pb = jload(f"{C.REPO}/src/ark-scene/power-behaviours.json")["species"]
    mass = jload(f"{C.REPO}/src/ark-scene/real-mass.json")["kinds"]
    live = jload(f"{W}/live.json")["snapshot"]["animals"]
    meta = {a["id"]: a for a in live}
    today = C.wib_day()
    hist = history()
    import datetime
    def days_ago(d):
        return (datetime.date.fromisoformat(today) - datetime.date.fromisoformat(d)).days
    recent_species = {h["slug"] for h in hist if -30 <= days_ago(h["day"]) < 30}
    recent_recipes = [h["recipe"] for h in sorted(hist, key=lambda h: h["day"])][-7:]
    if os.environ.get("AC_IGNORE_HISTORY") == "1":  # (a hand-run proof re-film of a species already filmed: C34-VIRAL)
        recent_species, recent_recipes = set(), []
    out = []
    for isl in ("town", "wild"):
        cen = jload(f"{W}/census-{isl}.json", {})
        for slug, v in cen.items():
            card = cards.get(slug)
            if not card or not card[1] or not card[2] or BAD_RIG.search(slug) or slug in recent_species:
                continue
            p = pb.get(slug)
            by = collections.defaultdict(list)
            for ep in v["episodes"]:
                if episode_ok(ep):
                    by[(ep["id"], ep["recipe"])].append(ep)
            for (aid, recipe), eps in by.items():
                base = RECIPE_SCORE.get(recipe, 0)
                if base <= 0 or recipe.split("~")[0] in [r.split("~")[0] for r in recent_recipes]:
                    continue
                hunts = any(k["caught"] is not None for e in eps for k in e["keys"])
                match = bool(p) and (f"recipe:{recipe.split('~')[0]}" in p[1].split(",") or ("hunt" in p[1].split(",") and hunts))
                mtm = [e for e in eps if miss_then_make(e)]
                kg = mass.get(slug, [0])[0]
                # (C34-VIRAL: two characters beat one: an episode with another animal in it (a rival, a partner) +1.5)
                duo = any(e.get("other") or any(k.get("other") for k in e["keys"]) for e in eps)
                score = base + (2.0 if match else 0) + 0.8 * math.log10(1 + kg) + (0.7 if mtm else 0) + min(len(eps), 4) * 0.1 + (1.5 if duo else 0)
                a = meta.get(aid, {})
                out.append({"slug": slug, "name": a.get("name") or slug.replace("-", " ").title(), "scientific": a.get("scientific_name"), "zone": a.get("zone"),
                            "island": isl, "id": aid, "recipe": recipe, "power": card[1], "lesson": card[2], "power_how": p[2] if (p and match) else None,
                            "match": match, "kg": kg, "episodes": sorted(eps, key=lambda e: e["t0"]), "mtm": len(mtm), "score": round(score, 2),
                            "species_profile_id": a.get("species_profile_id")})
    out.sort(key=lambda c: -c["score"])
    # one row per species (its best animal/recipe)
    seen, best = set(), []
    for c in out:
        if c["slug"] in seen:
            continue
        seen.add(c["slug"])
        best.append(c)
    # (the Power must be the story's moral: a species whose Power the Ark shows honestly comes first)
    matched = [c for c in best if c["match"]]
    return matched + [c for c in best if not c["match"] and RECIPE_SCORE.get(c["recipe"], 0) >= 2.5]


# ---------------- beats ----------------

def all_keys(ep):
    return [{**k, "a0": ep["t0"] + k["t0"], "a1": ep["t0"] + k["t1"], "ep": ep["t0"]} for k in ep["keys"]]


def choose_story(c):
    """The story's try and act (absolute keys) and the episodes they come from. A hunt: a miss, then (6 s or more later,
    same or a later episode within 10 min) a catch. Anything else: the first act of one episode, then the longest act
    of the next episode of the same recipe (within 10 min)."""
    eps = c["episodes"]
    best = None
    for i, e in enumerate(eps):
        ks = all_keys(e)
        for t in [k for k in ks if k["caught"] is False]:
            for j in range(i, len(eps)):
                if eps[j]["t0"] - e["t0"] > 600:
                    break
                for m in [k for k in all_keys(eps[j]) if k["caught"] is True and k["a0"] - t["a1"] >= 6]:
                    gap = m["a0"] - t["a1"]
                    if best is None or abs(gap - 14) < abs(best[0] - 14):
                        best = (gap, t, m, eps[i:j + 1])
                    break
    if best:
        _, t, m, chain = best
        return {"try": t, "act": m, "eps": [chain[0]] + ([chain[-1]] if len(chain) > 1 else []), "kind": "hunt"}
    for i, e in enumerate(eps):
        acts = [k for k in all_keys(e) if k["b"] not in LOCO | EAT | ANTIC]
        for j in range(i + 1, len(eps)):
            if eps[j]["t0"] - e["t0"] > 600:
                break
            acts2 = [k for k in all_keys(eps[j]) if k["b"] not in LOCO | EAT | ANTIC]
            if acts and acts2:
                return {"try": acts[0], "act": max(acts2, key=lambda k: min(k["a1"] - k["a0"], 4)), "eps": [e, eps[j]], "kind": "act"}
    e = eps[0]
    acts = [k for k in all_keys(e) if k["b"] not in LOCO | EAT | ANTIC]
    return {"try": acts[0], "act": acts[-1], "eps": [e], "kind": "act"}


def describe(keys, a0, a1):
    seen = []
    for k in keys:
        if k["a1"] > a0 + 0.2 and k["a0"] < a1 - 0.2 and k["b"] not in EAT:
            tag = k["b"] + (" (missed)" if k["caught"] is False else " (caught it)" if k["caught"] else "")
            if not seen or seen[-1] != tag:
                seen.append(tag)
    return " → ".join(seen) or "stands, between acts"


def beats_for(c, pick):
    """The beats in film order: each a source window [a0, a1] (absolute; windows in time order), the takes to cut it
    from (best first), what is on screen and its line's word budget. Nothing is cut from an eating block."""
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
    first, last = eps[0], eps[-1]
    B = []
    B.append({"id": "open", "takes": ["W", "M"], "a0": try_k["a0"] - 5.5, "a1": try_k["a0"] - 2.2, "voice": False})
    B.append({"id": "setup", "takes": ["M", "W"], "a0": try_k["a0"] - 2.4, "a1": try_k["a0"] + 0.2, "voice": True, "words": (6, 13)})
    t1 = min(try_k["a0"] + 2.6, try_k["a1"] + 0.3, clear_end(try_k["a0"]) - 0.1)
    B.append({"id": "try", "takes": ["S1", "M"], "a0": try_k["a0"] - 0.2, "a1": t1, "voice": True, "words": (2, 7), "slow": True})
    r0 = after_eat(t1)
    r1 = min(r0 + 4.5, clear_end(r0) - 0.1)
    if r1 - r0 < 1.5:
        r0, r1 = try_k["a0"] - 2.5, try_k["a0"] - 0.2  # (no clean moment after: its face before the try)
    B.append({"id": "react", "takes": ["C", "M"], "a0": r0, "a1": r1, "voice": True, "words": (3, 9)})
    # the turn: the lead-up to the act (if it is long enough), else the seconds before the act's episode
    lead1 = act_k["a0"] - 3.3
    lead0 = max(after_eat(max(r1 + 0.5, lead1 - 7.0)), lead1 - 7.0)
    if lead1 - lead0 < 3.0:
        lead0, lead1 = act_k["a0"] - 9.0, act_k["a0"] - 3.3
    B.append({"id": "turn", "takes": ["W", "M"], "a0": lead0, "a1": lead1, "voice": True, "words": (10, 20), "power": True})
    B.append({"id": "build", "takes": ["C", "M"], "a0": act_k["a0"] - 3.2, "a1": act_k["a0"] - 0.3, "voice": True, "words": (1, 5), "whisper": True})
    e1 = min(act_k["a0"] + 2.4, act_k["a1"] + 0.3, clear_end(act_k["a0"]) - 0.15)
    B.append({"id": "act", "takes": ["S2", "M"], "a0": act_k["a0"] - 0.6, "a1": e1, "voice": True, "words": (1, 3), "slow": True, "now": True})
    p0 = after_eat(e1 + 0.1)
    p1 = min(p0 + 6.0, clear_end(p0) - 0.1, last["t1"] + 2.5)
    if p1 - p0 < 2.5:
        p0, p1 = act_k["a0"] - 3.0, e1  # (no clean moment after: the act again, from wide)
    B.append({"id": "payoff", "takes": ["W", "M"], "a0": p0, "a1": p1, "voice": True, "words": (6, 15)})
    B.append({"id": "card", "takes": ["H", "W"], "a0": p0, "a1": p0 + 3.0, "voice": True, "words": (6, 14), "lesson": True, "speed": 0.5})
    for b in B:
        b["shows"] = describe(keys, b["a0"], b["a1"])
    return {"try": try_k, "act": act_k, "eps": eps, "beats": B, "kind": pick.get("kind", "hunt")}


# ---------------- plans ----------------

TAKES = {  # steady camera, each relative to the animal's heading at the start (azimuth) and its body length
    "W": {"lengths": 13, "lengths1": 10.5, "polar0": 1.36, "polar1": 1.40, "azimuth0": 1.15, "azimuth1": 1.40, "steady": 1.0},
    "M": {"lengths": 5.8, "lengths1": 5.0, "polar0": 1.42, "polar1": 1.43, "azimuth0": -1.20, "azimuth1": -1.05, "steady": 0.8},
    "C": {"lengths": 3.0, "lengths1": 2.6, "polar0": 1.46, "polar1": 1.46, "azimuth0": 0.70, "azimuth1": 0.82, "steady": 0.7, "lift_len": 0.12},
    "S": {"lengths": 5.0, "lengths1": 4.4, "polar0": 1.44, "polar1": 1.45, "azimuth0": 1.35, "azimuth1": 1.48, "steady": 0.6},
    "H": {"lengths": 11, "lengths1": 13, "polar0": 1.20, "polar1": 1.24, "azimuth0": 2.45, "azimuth1": 2.60, "steady": 1.2},
}


def make_plans(run, c, story):
    """Harness plans: W/M/C (+H for the last) over the beats of each episode (their windows ±1.5 s), S1/S2 slow motion
    over the try and the act. Returns {take: {src, a0, speed}}."""
    os.makedirs(f"{run}/plans", exist_ok=True)
    eps = story["eps"]
    length = max(0.15, eps[0]["length"] or 0.5)
    def plan(name, take, a0, a1, speed=1.0):
        t = dict(TAKES[take])
        lift = t.pop("lift_len", 0) * length
        cam = {"follow": True, "distance": round(t["lengths"] * length, 3), "ease": 0.12, "lift": round(lift, 3), **t}
        near = None
        for ep in eps:
            for k in ep["keys"]:
                if k.get("from") and near is None and ep["t0"] + k["t1"] >= a0:
                    near = k["from"]
        p = {"name": f"{c['slug']}-{name}", "hours": 10, "island": c["island"], "id": c["id"][:8], "start": round(a0, 2),
             "seconds": round((a1 - a0) / speed, 2), "speed": speed, "preroll": 2, "headingAt": 0.5, "cast": [], "camera": cam}
        if near:
            p["near"] = near
        json.dump(p, open(f"{run}/plans/{p['name']}.json", "w"), indent=1)
        return p["name"]
    # (each beat belongs to the episode nearest its window)
    groups = collections.defaultdict(list)
    for bt in story["beats"]:
        mid = (bt["a0"] + bt["a1"]) / 2
        i = min(range(len(eps)), key=lambda i: 0 if eps[i]["t0"] - 15 <= mid <= eps[i]["t1"] + 10 else min(abs(mid - eps[i]["t0"]), abs(mid - eps[i]["t1"])))
        bt["ep"] = i
        groups[i].append(bt)
    shots = {}
    for i, bts in groups.items():
        a0 = min(x["a0"] for x in bts) - 1.5
        a1 = max(x["a1"] for x in bts) + 1.5
        for take in ("W", "M", "C"):
            shots[f"{take}{i}"] = {"src": plan(f"{take.lower()}{i}", take, a0, a1), "a0": a0, "a1": a1, "speed": 1.0}
    card = story["beats"][-1]
    shots["H"] = {"src": plan("h", "H", card["a0"] - 1.0, card["a1"] + 1.0), "a0": card["a0"] - 1.0, "a1": card["a1"] + 1.0, "speed": 1.0}
    for bt in story["beats"]:
        if bt["id"] in ("try", "act"):
            key = "S1" if bt["id"] == "try" else "S2"
            s0, s1 = bt["a0"] - 1.0, bt["a1"] + 0.6
            shots[key] = {"src": plan(key.lower(), "S", s0, s1, 0.5), "a0": s0, "a1": s1, "speed": 0.5}
    for bt in story["beats"]:  # the take names per episode: W → W<ep>
        bt["takes"] = [t if t in ("S1", "S2", "H") else f"{t}{bt['ep']}" for t in bt["takes"]]
    return shots


def film(run, c, shots):
    plans = ",".join(f"{run}/plans/{s['src']}.json" for s in shots.values())
    log = f"{run}/logs/film.log"
    os.makedirs(f"{run}/logs", exist_ok=True)
    cmd = ["node", "scripts/ark-social-clips.mjs", "--live", f"{W}/live.json", "--out", f"{run}/shots/{c['island']}", "--island", c["island"],
           "--hours", "10", "--size", "2560x1920", "--crf", "19", "--plan", plans]
    with open(log, "w") as f:
        C.run(cmd, heavy=True, cwd=C.REPO, stdout=f, stderr=subprocess.STDOUT)
    missing = [s["src"] for s in shots.values() if not os.path.exists(f"{run}/shots/{c['island']}/{s['src']}.mp4")]
    if missing:
        raise RuntimeError(f"not filmed: {missing} (see {log})")


# ---------------- acts logs: what is on screen ----------------

ACT_RE = re.compile(r"^([\d.]+) s: (\S+)(?: \(([-\d.]+), ([-\d.]+), ([-\d.]+)\) shown (\S+))?(?: screen ([-\d.]+),([-\d.]+),([-\d.]+) d ([\d.]+))?(?: occ (\d) hit (\S+))?")


def acts_log(path):
    rows = []
    for line in open(path):
        m = ACT_RE.match(line)
        if not m:
            continue
        g = m.groups()
        rows.append({"t": float(g[0]), "act": g[1], "shown": g[5], "x": float(g[6]) if g[6] else None, "y": float(g[7]) if g[7] else None,
                     "z": float(g[8]) if g[8] else None, "occ": int(g[10]) if g[10] else 0})
    return rows


def judge(rows, t0, t1, cw_frac=1440 / 2560):
    """A window of a shot (film seconds): where the animal sits across the 4:3 master, and how much of the time it is in
    the 9:16 window, unhidden. Returns (score 0..1, x9, eat seen)."""
    rs = [r for r in rows if t0 - 0.01 <= r["t"] <= t1 + 0.01]
    if not rs:
        return 0.0, 0.5, False
    xs = sorted(r["x"] for r in rs if r["x"] is not None and r["z"] is not None and r["z"] < 1)
    if not xs:
        return 0.0, 0.5, any(r["act"].split("/")[-1] in EAT for r in rs)
    mx = xs[len(xs) // 2]
    # the 9:16 window's left edge (0..1) that centres the animal's median place, held for the whole shot
    pix = (mx + 1) / 2
    x9 = min(1.0, max(0.0, (pix - cw_frac / 2) / (1 - cw_frac)))
    lo = (x9 * (1 - cw_frac)) * 2 - 1
    hi = lo + cw_frac * 2
    good = 0
    for r in rs:
        if r["x"] is None or r["z"] is None or r["z"] >= 1 or r["shown"] == "false":
            continue
        inside = lo + 0.08 <= r["x"] <= hi - 0.08 and -0.85 <= r["y"] <= 0.85
        if inside and not r["occ"]:
            good += 1
    eat = any(r["act"].split("/")[-1] in EAT for r in rs)
    return good / len(rs), round(x9, 3), eat


# ---------------- script (Claude) ----------------

# Owner 12-11: every dialogue line must leave the viewer curious to find out more. General guidance only: the model builds
# the chain itself (no fixed lines, no skeletons; memory no-hardcoded-replies).
PULL = ("THE PULL (the most important rule after matching the picture): every line must make the viewer want the next one. "
        "Build a chain of open loops: each line raises a question in the viewer's head (what does it want, why did that fail, what will it "
        "do differently, did it work) or answers the last one only in part while opening the next. No line merely restates what the picture "
        "already shows or what an earlier line said; no filler, no stock phrases, no 'did you know', no motto. "
        "Specific beats general: one concrete, true detail of how this kind of animal really does it (a body part, a sense, a habit of its "
        "kind, from the lesson's description and the beat's acts) pulls harder than any feeling word. "
        "The first spoken line sets a stake or a small puzzle in its first few words, never a scene-setting line that could open any "
        "animal's story. The first try leaves the viewer wondering what it will change; the turn hints at the answer without giving all of it "
        "away; the near-silence holds it back; the act pays it off; the payoff says what changed in a way that surprises a little. "
        "The card line lands the lesson and leaves one reason to look closer at this animal (something about how it does it that "
        "the viewer could go and see). Every story finds its own words: never the example's lines, never a line you would reuse for another animal.")


def write_script(run, c, story, voice_pool, model="claude-haiku-5-5"):
    from pydantic import BaseModel, Field
    from typing import List, Optional

    class Line(BaseModel):
        beat: str
        text: str = Field(description="what the animal says, first person, with ElevenLabs v3 performance tags in [brackets]")

    class Script(BaseModel):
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
    rows = "\n".join(f"- beat `{b['id']}` ({'slow motion, ' if b.get('slow') else ''}about {b['a1'] - b['a0']:.1f} s of source): on screen the animal does: {b['shows']}. "
                     f"Words: {b['words'][0]}–{b['words'][1]}."
                     + (" This line names the lesson's idea, the turn of the story: hint at the new way, keep the proof for the act." if b.get("power") else "")
                     + ((" Near silence before the strike: a whisper of anticipation (one to five words) about what THIS animal is waiting for, in its own way of watching; never words from the example or another story." if hunt else
                         " A quiet line of focus before it does it (not a hunt: no \"wait… not yet\"): what it has picked out, in its own way, one to five words; never words from the example.") if b.get("whisper") else "")
                     + ((" The decisive moment: one or two words, a release of everything held back (for a strike \"Now!\" is fine)." if hunt else
                         " The moment it does it: one to three calm, happy words that fit this act (not a strike: never \"Now!\"); never words from the example.") if b.get("now") else "")
                     + (" Over the lesson card: the moral as advice to the viewer, gentle, in its own voice; it lands the lesson and leaves one reason to look closer at this animal." if b.get("lesson") else "")
                     for b in beats)
    example = open(f"{C.MS4}/voice/kestrel.json").read()
    system = ("You write the voiceover for 40-second AnimalDex Ark mini stories: an Ark animal tells a small made-up story in the first person, "
              "and the lesson is the animal's own. The style is approved by the owner (\"Still as a Reed\", \"The Steady Eye\"): warm, short, "
              "cinematic, a little funny, never preachy; a cold open, a first try, a turn where the lesson comes in, near silence, the act, a payoff, "
              "then the lesson card. Rules: original words only (no song lyrics, quotes or catchphrases); kind to children: no blood, no killing words, "
              "no prey in the mouth, food is 'breakfast' or 'lunch' at most; never claim the story really happened; every line must match what is on "
              "screen in its beat (the acts listed), never describe an act the beat does not show; plain words a 7-year-old knows; use ElevenLabs v3 "
              "tags sparingly in square brackets ([calm], [curious], [excited], [frustrated], [sighs], [deep breath], [softly], [whispers], [intense], "
              "[proud], [warmly], [laughs], [pause], [short pause], [long pause]); tags are never spoken. Keep each line inside its word budget.\n\n"
              + PULL)
    user = (f"Animal: {c['name']} ({c.get('scientific') or ''}), in the Ark's {c['zone'] or ''} zone, {c['island']} island.\n"
            f"Its lesson: {c['power']}. What it teaches (from its card): \"{c['lesson']}\"\n"
            + (f"How the Ark shows this lesson: it {c['power_how']}.\n" if c.get("power_how") else "")
            + f"The Ark behaviour filmed: `{c['recipe']}`.\n\nBeats in order (one line each, `beat` = the beat id):\n{rows}\n\n"
            f"An approved example of the voice lines (another animal; for tone and tags only, never reuse its words or its shape line for line):\n{example}\n\n"
            "Also write: `title` (2–4 words, no animal name, like \"Still as a Reed\"); `hook` (one first-person sentence for the post caption, "
            "under 90 characters, that opens a question the video answers: the problem or the surprise, never the lesson itself); `card_lesson` (the lesson card: 2–3 short lines, each at most 22 characters, "
            "together one or two sentences, the lesson in plain words); `post_lesson` (the same lesson as one plain sentence); `hashtags` "
            "(3 or 4, lower case, starting with #, the animal first, ending with #AnimalDex)."
            + (f"\n\nThis animal has no voice yet: choose `voice_id` from this list (fit the animal's character; say why in `voice_why`):\n{voice_pool}" if voice_pool else ""))
    s = C.llm_parse(f"script {c['slug']}", system, user, Script, model=model)
    return s.model_dump()


def check_script(s, story):
    """Returns a list of problems (empty: usable)."""
    probs = []
    want = [b for b in story["beats"] if b["voice"]]
    got = {l["beat"]: l["text"] for l in s["lines"]}
    for b in want:
        t = got.get(b["id"])
        if not t:
            probs.append(f"no line for {b['id']}")
            continue
        words = len(re.sub(r"\[[^\]]*\]", " ", t).split())
        lo, hi = b["words"]
        if words > hi + 3 or words < max(1, lo - 2):
            probs.append(f"{b['id']}: {words} words (want {lo}–{hi})")
    if any(len(x) > 24 for x in s["card_lesson"]) or not (2 <= len(s["card_lesson"]) <= 3):
        probs.append(f"card lines {s['card_lesson']}")
    bad = re.compile(r"\b(kill|blood|dead|die|bite|eat (it|him|her)|swallow|prey|lyrics)\b", re.I)
    for l in s["lines"]:
        if bad.search(re.sub(r"\[[^\]]*\]", "", l["text"])):
            probs.append(f"word not for children: {l['text']}")
    if len(s["hook"]) > 100:
        probs.append("hook too long")
    return probs


# ---------------- voice ----------------

def voice_for(c, chosen=None, why=None):
    vs = jload(VOICES)
    if vs is None:
        vs = jload(f"{C.MS4}/voices.json")
        jdump(vs, VOICES)
    if c["slug"] in vs:
        return vs[c["slug"]], vs
    if not chosen:
        return None, vs
    names = {v["voice_id"]: v["name"] for v in C.el_voices()}
    vs[c["slug"]] = {"voice_id": chosen, "name": names.get(chosen, chosen), "why": why or "", "seed": 7, "fallback_voice_id": "JBFqnCBsd6RMkjVDRZzb", "fallback_name": "George (premade)", "chosen": C.wib_day()}
    jdump(vs, VOICES)
    return vs[c["slug"]], vs


def voice_pool(vs):
    used = {v["voice_id"] for k, v in vs.items() if k != "about"}
    promo = set(C.PROMO_VOICES) | {"JBFqnCBsd6RMkjVDRZzb"}  # (the promo narrators, and George: every animal's fallback voice)
    rows = [v for v in C.el_voices() if v["voice_id"] not in used | promo and v["labels"].get("language", "en") == "en"]
    return "\n".join(f"- {v['voice_id']}: {v['name']} ({', '.join(f'{k} {x}' for k, x in v['labels'].items() if k in ('gender', 'age', 'accent', 'descriptive'))})" for v in rows)


CHUNK = 26


def caption_chunks(text):
    """Caption plates from a line: the tags dropped, split at sentence ends, pauses and commas, at most 26 characters a row,
    two rows a plate."""
    parts = [p.strip() for p in re.split(r"\[(?:pause|short pause|long pause)\]", text)]
    chunks = []
    for p in parts:
        p = re.sub(r"\[[^\]]*\]", "", p).strip()
        p = re.sub(r"\s+", " ", p)
        if not p:
            continue
        for s in re.findall(r"[^.!?…]+[.!?…]*", p):
            s = s.strip()
            if not s:
                continue
            words, row, rows = s.split(), "", []
            for w in words:
                if len(row) + len(w) + 1 > CHUNK and row:
                    rows.append(row)
                    row = w
                else:
                    row = (row + " " + w).strip()
            rows.append(row)
            for i in range(0, len(rows), 2):
                chunks.append(rows[i:i + 2])
    return chunks


def align_chunks(align, chunks):
    """Each chunk's (start, end) in the take, from the character alignment (tags have no sound: matched on letters)."""
    chars, st, en = align["chars"], align["starts"], align["ends"]
    letters = [(i, ch.lower()) for i, ch in enumerate(chars) if ch.isalnum()]
    flat = "".join(ch for _, ch in letters)
    out, pos = [], 0
    for rows in chunks:
        want = "".join(ch.lower() for ch in " ".join(rows) if ch.isalnum())
        j = flat.find(want, pos)
        if j < 0 or not want:
            out.append(None)
            continue
        a, b = letters[j][0], letters[j + len(want) - 1][0]
        out.append((st[a], en[b]))
        pos = j + len(want)
    return out


# ---------------- sound ----------------

BEDS = {  # zone → beds (file under audio/dl/proc, gain dB) and their credit (CREDITS.md of round 4)
    "wetland": ([("heron_reeds.wav", 0), ("water_lap.wav", -8)], "david m (Meare reedbeds, UK, radio aporee, CC BY 3.0) and Dsw4 (water, Commons, PD)"),
    "river_lake": ([("otter_lake.wav", 0), ("stream_soft.wav", -9)], "gerrit.kalsbeek (Tasik Chini, Malaysia, radio aporee, PD) and the U.S. National Park Service (stream, PD)"),
    "grassland": ([("kestrel_meadow.wav", 0), ("wind_soft.wav", -6)], "Peter Cusack (Kozmice meadows, Czechia, radio aporee, PD) and the U.S. National Park Service (wind, PD)"),
    "woodland": ([("heron_dawn.wav", 0)], "alun (Ock river dawn chorus, UK, radio aporee, CC BY 3.0)"),
    "farm_garden": ([("heron_dawn.wav", -1)], "alun (Ock river dawn chorus, UK, radio aporee, CC BY 3.0)"),
    "rainforest": ([("peafowl_garden.wav", 0)], "Ram Dayal Vaishnav (Asian koel and red-vented bulbul, India, iNaturalist, CC BY)"),
    "desert": ([("wind_soft.wav", 0)], "the U.S. National Park Service (wind, PD)"),
    "mountains": ([("wind_soft.wav", 0), ("kestrel_meadow.wav", -10)], "the U.S. National Park Service (wind, PD) and Peter Cusack (Kozmice meadows, Czechia, radio aporee, PD)"),
    "seashore": ([("water_lap.wav", 0), ("wind_soft.wav", -8)], "Dsw4 (water, Commons, PD) and the U.S. National Park Service (wind, PD)"),
}
BEDS["polar"] = BEDS["mountains"]
BEDS["coral_reef"] = BEDS["open_ocean"] = BEDS["seashore"]
MUSIC = [  # (tension pad, from s, gain), (payoff, from s, gain): the approved round-4 pairs
    (("Long_Note_Four.mp3", 20.0, 4), ("Bathed_in_the_Light.mp3", 36.0, -3)),
    (("Long_Note_Two.mp3", 40.0, 3), ("Echoes_of_Time.mp3", 74.0, -3)),
    (("Long_Note_Four.mp3", 72.0, 3), ("Heartwarming.mp3", 0.0, -3)),
    (("Dreamer.mp3", 44.0, 2), ("Heartwarming.mp3", 24.0, -3)),
    (("Long_Note_Four.mp3", 332.0, 3), ("Five_Armies.mp3", 108.0, -4)),
]


def fetch_call(run, c):
    """The species' real call as the button: a research-grade iNaturalist sound, CC0 or CC BY only (never SA/NC), trimmed
    to its first loud 3 s, high-passed and levelled. Returns (fx name, credit) or (None, None)."""
    import urllib.parse, urllib.request
    name = c.get("scientific")
    if not name:
        return None, None
    q = urllib.parse.urlencode({"taxon_name": name, "sounds": "true", "quality_grade": "research", "per_page": 40, "order_by": "votes"})
    try:
        d = json.load(urllib.request.urlopen(urllib.request.Request(f"https://api.inaturalist.org/v1/observations?{q}", headers={"User-Agent": "animal-sound-credit-check/1.0"}), timeout=40, context=C._ssl()))
    except Exception as e:  # noqa: BLE001
        C.log("call: iNaturalist unavailable", e)
        return None, None
    for o in d.get("results", []):
        for s in o.get("sounds", []):
            lic = (s.get("license_code") or "").lower()
            url = s.get("file_url")
            if lic not in ("cc0", "cc-by") or not url:
                continue
            raw = f"{run}/audio/dl/call-{s['id']}"
            try:
                open(raw, "wb").write(urllib.request.urlopen(urllib.request.Request(url, headers={"User-Agent": "animal-sound-credit-check/1.0"}), timeout=60, context=C._ssl()).read())
                out = f"{run}/audio/fx/call.wav"
                subprocess.run([C.FFMPEG, "-hide_banner", "-loglevel", "error", "-y", "-i", raw, "-af",
                                "silenceremove=start_periods=1:start_threshold=-38dB:start_duration=0.05,atrim=duration=3.2,highpass=f=140,afftdn=nf=-30,"
                                "loudnorm=I=-20:TP=-3,afade=t=in:d=0.04,afade=t=out:st=2.6:d=0.6", "-ac", "1", "-ar", "48000", out], check=True)
                if C.probe_duration(out) < 1.0:
                    continue
                who = o["user"].get("name") or o["user"]["login"]
                credit = f"{c['name']} call: {who} (iNaturalist, {'CC0' if lic == 'cc0' else 'CC BY'}, https://www.inaturalist.org/observations/{o['id']})"
                return "call", credit
            except Exception as e:  # noqa: BLE001
                C.log("call: skipped a sound", s.get("id"), e)
    return None, None


def setup_run_audio(run):
    A = f"{C.HOME}/assets/audio"
    os.makedirs(f"{run}/audio/fx", exist_ok=True)
    os.makedirs(f"{run}/audio/dl", exist_ok=True)
    for f in glob.glob(f"{A}/fx/*.wav"):
        shutil.copy(f, f"{run}/audio/fx/")
    if not os.path.exists(f"{run}/audio/music"):
        os.symlink(f"{A}/music", f"{run}/audio/music")
    if not os.path.exists(f"{run}/audio/dl/proc"):
        os.symlink(f"{A}/dl/proc", f"{run}/audio/dl/proc")


# ---------------- timeline ----------------

PAD = {"setup": 0.7, "try": 0.4, "react": 0.7, "turn": 0.8, "build": 0.5, "payoff": 1.0}


FLEX = {"open", "react", "turn", "payoff", "card", "back", "lesson", "setup"}


def pick_window(story, shots, b, need, island, run):
    """The best take and window for a beat: `need` film seconds, centred on the beat's source window, inside the take;
    scored by the acts log (in the 9:16 window, unhidden). Returns the timeline shot."""
    best = None
    for k in b["takes"]:
        s = shots.get(k)
        if not s:
            continue
        sp = s["speed"]
        mid = (b["a0"] + b["a1"]) / 2
        src_need = need * sp
        a0 = mid - src_need / 2
        if b["id"] in ("act", "try"):
            a0 = b["a0"]  # (the act starts where the beat says: the "Now!" is timed to it)
        a0 = max(s["a0"], min(a0, s["a1"] - src_need))
        a1 = min(s["a1"], a0 + src_need)
        t0, t1 = (a0 - s["a0"]) / sp, (a1 - s["a0"]) / sp
        rows = acts_log(f"{run}/shots/{island}/{s['src']}-acts.txt")
        film_len = max((r["t"] for r in rows), default=0)
        t1 = min(t1, film_len)
        score, x9, eat = judge(rows, t0, t1)
        if eat:
            score = -1
        cand = {"src": s["src"], "in": round(t0, 2), "out": round(t1, 2), "grade": "neutral", "dir": island, "x9": x9, "take": k, "score": round(score, 2),
                "a0": a0, "speed_src": sp, "eat": eat}
        if best is None or cand["score"] > best["score"] + 0.05:
            best = cand
        if score >= 0.8:
            break
    if b["id"] in FLEX and (best is None or best["score"] < 0.6):
        # (the beat's own seconds hide the animal: any clean window of the same episode's wide/medium/close takes, nearest first;
        # these beats name no act, so the picture only has to show the animal, not a given act)
        ep = b["takes"][0][-1]
        keys = [k for k in shots if k[0] in "WMC" and k[-1] == ep] or [k for k in shots if k[0] in "WMC"]
        mid = (b["a0"] + b["a1"]) / 2
        for k in keys:
            s = shots[k]
            sp = s["speed"]
            src_need = need * sp
            rows = acts_log(f"{run}/shots/{island}/{s['src']}-acts.txt")
            film_len = max((r["t"] for r in rows), default=0)
            a0 = s["a0"]
            while a0 + src_need <= s["a1"] + 1e-6:
                t0, t1 = (a0 - s["a0"]) / sp, min(film_len, (a0 + src_need - s["a0"]) / sp)
                if t1 - t0 >= need * 0.9:
                    score, x9, eat = judge(rows, t0, t1)
                    score = -1 if eat else score - 0.01 * abs(a0 + src_need / 2 - mid)
                    if best is None or score > best["score"] + 0.05:
                        best = {"src": s["src"], "in": round(t0, 2), "out": round(t1, 2), "grade": "neutral", "dir": island, "x9": x9, "take": k,
                                "score": round(score, 2), "a0": a0, "speed_src": sp, "eat": eat, "moved": True}
                a0 += 0.5
    return best


def build_timeline(run, c, story, shots, script, voice_takes, music_i, call):
    """Places every beat: its shot (hard cuts), its voice phrases (one caption plate each), the music and beds, the
    effects, the card. Returns (timeline, caption spec, report rows)."""
    lines = {l["beat"]: l["text"] for l in script["lines"]}
    tl_shots, voice, caps, rows = [], [], [], []
    T = 0.0
    beats = story["beats"]
    marks = {}
    for b in beats:
        v = voice_takes.get(b["id"])
        if b["id"] == "open":
            need = 3.2
        elif b["id"] == "act":
            # (S2 is filmed at half speed: the act appears (a0 → act start) 0.6/0.5 = 1.2 s in; "Now!" ends just before)
            need = max(2.6, (b["a1"] - b["a0"]) / 0.5)
        elif b["id"] == "card":
            need = 1.0 + (v["span"] if v else 4) + 3.8
        else:
            need = max(1.6, (v["span"] if v else 0) + PAD.get(b["id"], 0.6))
            if b["id"] == "try":
                need = max(need, (b["a1"] - b["a0"]) / 0.5)
        shot = pick_window(story, shots, b, need, c["island"], run)
        dur = shot["out"] - shot["in"]
        if dur < need - 0.05:
            shot["out"] = round(shot["in"] + need, 2)  # (held on its last frame by build.py's tpad)
            dur = need
        shot["grade"] = "warm" if b["id"] in ("payoff", "card") else ("cool" if b["id"] in ("open", "setup") else "neutral")
        shot["desc"] = f"{b['id']}: {b['shows']} ({shot['take']})"
        tl_shots.append({k: shot[k] for k in ("src", "in", "out", "grade", "dir", "x9", "desc")})
        rows.append({"beat": b["id"], "at": round(T, 2), "dur": round(dur, 2), "take": shot["take"], "score": shot["score"], "eat": shot["eat"], "shows": b["shows"],
                     "line": lines.get(b["id"], "")})
        marks[b["id"]] = (T, dur)
        if v:
            if b["id"] == "setup":
                at = T - 0.6
            elif b["id"] == "act":
                strike = T + 1.2
                at = max(T + 0.05, strike - 0.15 - v["span"])
                marks["strike"] = strike
            elif b["id"] == "card":
                at = T + 1.0
            else:
                at = T + 0.25
            for ch in v["chunks"]:
                cap_id = f"{b['id']}{ch['i']}"
                e = {"line": b["id"], "from": round(ch["from"], 3), "to": round(ch["to"], 3), "at": round(at + ch["from"] - v["from"], 3)}
                if b.get("whisper"):
                    e["gain_db"] = 5
                if b["id"] != "card":
                    e["cap"] = cap_id
                    caps.append({"id": cap_id, "lines": [r.upper() if b.get("now") else r for r in ch["rows"]], **({"accent": True} if b.get("now") else {})})
                    if b.get("now"):
                        e["cap_until"] = round(marks.get("strike", at) + 1.3, 2)
                voice.append(e)
        T += dur
    END = round(T, 2)
    plates = sorted([v for v in voice if v.get("cap")], key=lambda v: v["at"])
    for a, b_ in zip(plates, plates[1:]):  # (build.py holds a plate 0.35 s after its words: never over the next plate)
        end = a.get("cap_until", a["at"] + (a["to"] - a["from"]) + 0.35)
        if end > b_["at"] - 0.03:
            a["cap_until"] = round(b_["at"] - 0.03, 3)
    card_at = marks["card"][0]
    strike = marks.get("strike", marks["act"][0] + 1.2)
    build_t = marks["build"][0]
    (pad, pfrom, pgain), (pay, yfrom, ygain) = MUSIC[music_i % len(MUSIC)]
    beds_l, bed_credit = BEDS.get(c.get("zone") or "", BEDS["woodland"])
    music = [{"file": pad, "from": pfrom, "at": 3.0, "dur": round(build_t + 0.6 - 3.0, 2), "gain_db": pgain, "fade_in": 3.0, "fade_out": 2.5},
             {"file": pay, "from": yfrom, "at": round(strike, 2), "dur": round(END - strike, 2), "gain_db": ygain, "fade_in": 0.3, "fade_out": 3.5}]
    beds = [{"file": f"proc/{f}", "from": 0.0, "at": 0.0, "dur": END, "gain_db": g, "fade_in": 0.8, "fade_out": 2.0,
             "dips": [[round(build_t, 2), round(strike - 1.0, 2), -8], [round(strike - 1.0, 2), round(strike, 2), -17], [round(strike, 2), round(min(END, strike + 8), 2), -3]]}
            for f, g in beds_l]
    fx = [{"file": "whoosh", "at": round(strike - 0.9, 2), "gain_db": 3}, {"file": "hit", "at": round(strike, 2), "gain_db": 2},
          {"file": "whoosh", "at": round(marks["try"][0] + 0.6, 2), "gain_db": 0}]
    if story.get("kind", "hunt") != "hunt":  # (no strike: a soft whoosh into the act, no hit)
        fx = [{"file": "whoosh", "at": round(strike - 0.9, 2), "gain_db": -3}, {"file": "whoosh", "at": round(marks["try"][0] + 0.6, 2), "gain_db": -3}]
    if call:
        fx += [{"file": "call", "at": 0.9, "gain_db": -6, "pan": True, "l": 0.6, "r": 1.0}, {"file": "call", "at": round(END - 3.4, 2), "gain_db": 4}]
    tl = {"name": story["slug"], "story": "s", "end": END, "master": "2560x1920", "shots": tl_shots, "voice": voice, "fx": fx, "music": music,
          "beds": beds, "card": {"at": round(card_at, 2), "fade": 0.8}, "poster_at": round(marks["payoff"][0] + 0.6, 2),
          "ark": {"island": c["island"], "animal": c["id"][:8], "recipe": c["recipe"], "snapshot": f"live Ark public snapshot, {C.wib_day()}"}}
    credit_music = " and ".join(f'"{m["file"][:-4].replace("_", " ")}"' for m in music)
    return tl, caps, rows, {"music": credit_music, "nature": bed_credit}


# ---------------- QC ----------------

def qc(run, tl, rows, voice_takes, script, story, out_mp4):
    """Blocks the queue on any failure. Returns (ok, checks)."""
    ch = []
    def add(name, ok, detail):
        ch.append({"check": name, "ok": bool(ok), "detail": detail})
    dur = C.probe_duration(out_mp4)
    add("length 35–50 s", 35 <= dur <= 50.5, f"{dur:.1f} s")
    i, tp = C.loudness(out_mp4)
    add("loudness −14 LUFS ±1", abs(i + 14) <= 1.0, f"{i:.1f} LUFS")
    add("true peak ≤ −1 dBTP", tp <= -1.0, f"{tp:.1f} dBTP")
    vis = [r for r in rows if r["beat"] != "open"]
    weak = [f"{r['beat']} {r['score']}" for r in vis if r["score"] < 0.5]
    add("subject visible (each beat ≥ 0.5 of samples in the 9:16 window, unhidden)", not weak, ", ".join(weak) or ", ".join(f"{r['beat']} {r['score']}" for r in rows))
    add("subject visible overall (mean ≥ 0.7)", sum(max(0, r["score"]) for r in rows) / len(rows) >= 0.7, f"{sum(max(0, r['score']) for r in rows) / len(rows):.2f}")
    add("no eating / catch on screen", not any(r["eat"] for r in rows), ", ".join(r["beat"] for r in rows if r["eat"]) or "none")
    missing = [b for b, v in voice_takes.items() if v and any(ch_["from"] is None for ch_ in v["chunks"])]
    add("captions match the spoken words (every plate found in the voice's own timing)", not missing, ", ".join(missing) or "all plates aligned")
    add("every voiced beat has its voice", all(voice_takes.get(b["id"]) for b in story["beats"] if b["voice"]), "")
    probs = check_script(script, story)
    add("script rules (word budgets, card lines, words for children)", not probs, "; ".join(probs) or "ok")
    # a frame per beat: not black, not blown out
    dark = []
    for r in rows:
        t = r["at"] + r["dur"] / 2
        y = subprocess.run([C.FFMPEG, "-hide_banner", "-nostats", "-ss", f"{t:.2f}", "-i", out_mp4, "-frames:v", "1", "-vf", "signalstats,metadata=print", "-f", "null", "-"],
                           capture_output=True, text=True).stderr
        lo, hi = re.search(r"YMIN=([\d.]+)", y), re.search(r"YMAX=([\d.]+)", y)
        # (the lesson card darkens its frame on purpose: only black or blown-out frames fail)
        if lo and hi and (float(hi.group(1)) < 60 or float(lo.group(1)) > 200):
            dark.append(f"{r['beat']} Y{float(lo.group(1)):.0f}–{float(hi.group(1)):.0f}")
    add("picture exposure (each beat's middle frame not black or white)", not dark, ", ".join(dark) or "ok")
    return all(x["ok"] for x in ch), ch


# ---------------- voice takes ----------------

def speak_lines(run, c, story, script, voice):
    """One eleven_v3 call per voiced beat (timestamps on); each line cut into caption plates by its own timing."""
    os.makedirs(f"{run}/voice/s", exist_ok=True)
    takes = {}
    for l in script["lines"]:
        b = next((x for x in story["beats"] if x["id"] == l["beat"]), None)
        if not b or not b["voice"]:
            continue
        mp3 = f"{run}/voice/s/{b['id']}.mp3"
        if not os.path.exists(mp3 + ".align.json"):
            C.el_speak(voice["voice_id"], l["text"], mp3, f"{c['slug']} {b['id']}", seed=voice.get("seed", 7),
                       stability=0.0 if b.get("whisper") else 0.5, fallback_voice_id=voice.get("fallback_voice_id"))
        al = jload(mp3 + ".align.json")
        chunks = caption_chunks(l["text"])
        times = align_chunks(al, chunks) if al.get("chars") else [None] * len(chunks)
        dur = C.probe_duration(mp3)
        if any(t is None for t in times):
            # (no usable timing: plates spread over the voiced part by their length)
            tot = sum(len(" ".join(r)) for r in chunks) or 1
            a, out = 0.08, []
            for r in chunks:
                d = (dur - 0.3) * len(" ".join(r)) / tot
                out.append((a, a + d))
                a += d
            times, aligned = out, False
        else:
            aligned = True
        ch = [{"i": i, "rows": r, "from": max(0.0, t0 - 0.06), "to": min(dur, t1 + 0.14)} for i, (r, (t0, t1)) in enumerate(zip(chunks, times))]
        for a_, b_ in zip(ch, ch[1:]):  # (no overlap between plates of one line)
            if a_["to"] > b_["from"]:
                a_["to"] = b_["from"] = (a_["to"] + b_["from"]) / 2
        takes[b["id"]] = {"from": ch[0]["from"], "to": ch[-1]["to"], "span": ch[-1]["to"] - ch[0]["from"], "chunks": ch, "aligned": aligned, "dur": dur}
    return takes


# ---------------- deliver ----------------

def kebab(s):
    return re.sub(r"[^a-z0-9]+", "-", s.lower()).strip("-")


def captions_md(meta):
    f = meta
    credit = f'Music: {f["music"]} by Kevin MacLeod (incompetech.com), CC BY 4.0. ' + (f'{f["call"]}. ' if f.get("call") else "") + f'Nature sound: {f["nature"]}. Voice: ElevenLabs. Footage: the AnimalDex Ark.'
    talk = f'Talk to this {f["animal_lc"]} in AnimalDex 🐾'
    tags = " ".join(f["tags"])
    dram = "A dramatised story, told by an AI animal in the AnimalDex Ark."
    tiktok = f'{f["hook"]}\n\nIts lesson: {f["power"]}. {f["lesson"]}\n\n{talk}: animaldex.app/get/tiktok\n{dram}\n{C.MOTTO}\n\n{credit}\n\n{tags}'
    insta = f'{f["title"]}: a {f["animal"]} story 🎬\n\n{f["hook"]}\n\nIts lesson: {f["power"]}.\n{f["lesson"]}\n\n{talk}. Link in bio.\n{dram}\n{C.MOTTO}\n\n{credit}\n\n{tags} #animals #nature #lifelessons'
    yt_title = f'{f["title"]} | a {f["animal"]} story about {f["power"]} #shorts'
    if len(yt_title) > 100:
        yt_title = f'{f["title"]} | a {f["animal"]} story #shorts'
    yt = f'{f["hook"]} {f["lesson"]}\n\n{talk}: https://animaldex.app/get/youtube\n{dram}\n{C.MOTTO}\n\n{credit}\n\n{tags} #shorts'
    return (f'# Post captions: "{f["title"]}" ({f["animal"]})\n\nMade automatically (lane C34-AUTOCONTENT). A dramatised story: the Ark animal really does the acts on screen; the words are made up.\n\n'
            f'## TikTok\n```\n{tiktok}\n```\n\n## Instagram (Reels)\n```\n{insta}\n```\n\n## YouTube Shorts\nTitle ({len(yt_title)}/100):\n```\n{yt_title}\n```\nDescription:\n```\n{yt}\n```\n')


def script_md(meta, tl, rows, script, voice, checks):
    out = [f'# "{meta["title"]}": {meta["animal"]} · {tl["end"]:.1f} s (made automatically)', "",
           f'- **Lesson:** {meta["power"]}. **Card:** "{" ".join(meta["card"])}"',
           f'- **Voice:** ElevenLabs eleven_v3, "{voice["name"]}" (`{voice["voice_id"]}`), the {meta["animal"]}\'s voice for every film.',
           f'- **Ark:** island `{tl["ark"]["island"]}`, animal `{tl["ark"]["animal"]}`, recipe `{tl["ark"]["recipe"]}` ({tl["ark"]["snapshot"]}). Steady camera (damped look point), one 2560×1920 master per take, the 9:16 a fixed window of it.',
           "", "| Time (s) | Beat | Take | On screen (acts log) | Seen | Line |", "|---|---|---|---|---|---|"]
    for r in rows:
        out.append(f'| {r["at"]:.1f}–{r["at"] + r["dur"]:.1f} | {r["beat"]} | {r["take"]} | {r["shows"]} | {r["score"]} | {r["line"]} |')
    out += ["", "## QC", "", "| Check | OK | Detail |", "|---|---|---|"] + [f'| {c["check"]} | {"yes" if c["ok"] else "**NO**"} | {c["detail"]} |' for c in checks]
    return "\n".join(out) + "\n"


def deliver(run, slug, out_mp4, tl, meta, rows, script, voice, checks, dest):
    d = f"{dest}/{slug}"
    os.makedirs(d, exist_ok=True)
    shutil.copy(out_mp4, f"{d}/{slug}_9x16.mp4")
    subprocess.run([C.FFMPEG, "-hide_banner", "-loglevel", "error", "-y", "-ss", str(tl.get("poster_at", 2.0)), "-i", out_mp4, "-frames:v", "1", "-q:v", "2", f"{d}/{slug}_9x16_poster.jpg"], check=True)
    open(f"{d}/captions.md", "w").write(captions_md(meta))
    open(f"{d}/script.md", "w").write(script_md(meta, tl, rows, script, voice, checks))
    jdump({"meta": meta, "script": script, "checks": checks, "rows": rows}, f"{d}/qc.json")
    return d


# ---------------- make ----------------

def make(slug=None, enqueue=False, dest=None, music_i=None):
    day = C.wib_day()
    if C.videos_made_today() >= C.VIDEOS_DAY_CAP:
        raise C.CapHit(f"{C.VIDEOS_DAY_CAP} videos already made today")
    left, sub = C.el_budget_left()
    if left < 500:
        raise C.CapHit(f"ElevenLabs: {left} characters left today (a story needs ~350-450)")
    stamp = jload(f"{W}/census-stamp.json", {})
    if stamp.get("day") != day or not os.path.exists(f"{W}/census-wild.json"):
        census()
    cands = candidates()
    if slug:
        cands = [c for c in cands if c["slug"] == slug] or [c for c in candidates_all() if c["slug"] == slug]
    if not cands:
        raise RuntimeError("no candidate today")
    tried = []
    for c in cands[:4]:
        pick = choose_story(c)
        v2 = STORY_V == "2"
        story = S2.beats_v2(c, pick, all_keys, describe, EAT) if v2 else beats_for(c, pick)
        run = f"{C.HOME}/runs/{day}-{c['slug']}" + ("-v2" if v2 else "")
        os.makedirs(run, exist_ok=True)
        story["slug"] = c["slug"]
        other = next((k.get("other") for e in story["eps"] for k in e["keys"] if k.get("other")), None) or next((e.get("other") for e in story["eps"] if e.get("other")), None)
        story["other"] = other
        shots = S2.make_plans_v2(run, c, story, cast=[other[:8]] if other else []) if v2 else make_plans(run, c, story)
        jdump({"c": c, "story": story, "shots": shots}, f"{run}/story.json")
        C.log("story", c["slug"], c["recipe"], "episodes", [round(e["t0"]) for e in story["eps"]])
        if not all(os.path.exists(f"{run}/shots/{c['island']}/{s['src']}-acts.txt") for s in shots.values()):
            film(run, c, shots)
        # (a free look before any spend: is the animal seen in its beats?)
        pre = []
        for b in story["beats"]:
            w = pick_window(story, shots, b, max(2.0, (b["a1"] - b["a0"]) / (0.5 if b.get("slow") else 1)), c["island"], run)
            pre.append(w["score"] if w else 0)
        C.log("visibility before voice", [round(x, 2) for x in pre])
        if min(pre[1:]) < 0.4 or sum(pre) / len(pre) < 0.6:
            tried.append((c["slug"], pre))
            C.log("SKIP", c["slug"], "the animal is not seen well enough in its beats; next candidate")
            continue
        if v2:
            r = finish_v2(run, c, story, shots, enqueue, dest, music_i)
            if r["ok"]:
                return r
            tried.append((c["slug"], "QC: " + "; ".join(x["check"][:30] for x in r["checks"] if not x["ok"])))
            C.log("QC FAIL", c["slug"], "next candidate (a failed film is never queued)")
            continue
        return finish(run, c, story, shots, enqueue, dest, music_i)
    raise RuntimeError(f"no candidate filmed well enough: {tried}")


def candidates_all():
    return candidates()


def finish(run, c, story, shots, enqueue, dest, music_i):
    voice, vs = voice_for(c)
    pool = None if voice else voice_pool(vs)
    script = jload(f"{run}/script.json")
    if not script:
        last = None
        for model in ("claude-haiku-5-5", "claude-haiku-5-5", "claude-sonnet-5-5"):
            s = write_script(run, c, story, pool, model=model)
            probs = check_script(s, story)
            if pool and s.get("voice_id") not in pool:
                probs.append("voice_id not from the list")
            C.log("script", model, "problems:", probs or "none")
            if not probs:
                script = s
                break
            last = s
        if not script:
            raise RuntimeError(f"no usable script: {check_script(last, story)}")
        jdump(script, f"{run}/script.json")
    if not voice:
        voice, vs = voice_for(c, script["voice_id"], script.get("voice_why"))
    title = script["title"].strip().rstrip(".")
    short = c["name"].split()[-1].lower()
    slug = f"{kebab(short)}-{kebab(title)}"[:60].strip("-")
    story["slug"] = slug
    setup_run_audio(run)
    call = jload(f"{run}/call.json")
    if call is None:
        name, credit = fetch_call(run, c)
        call = {"fx": name, "credit": credit}
        jdump(call, f"{run}/call.json")
    takes = speak_lines(run, c, story, script, voice)
    mi = music_i if music_i is not None else int(time.time() // 86400)
    tl, caps, rows, credits = build_timeline(run, c, story, shots, script, takes, mi, call["fx"])
    tl["name"] = slug
    jdump(tl, f"{run}/edit/tl.json")
    spec = {"story": "s", "power": c["power"], "lesson": script["card_lesson"], "foot": f"{c['name']}  ·  A dramatised story from the AnimalDex Ark", "motto": C.MOTTO, "captions": caps}
    jdump(spec, f"{run}/edit/captions.json")
    env = {**os.environ, "MS_ROOT": run}
    py = sys.executable
    subprocess.run([py, f"{C.REPO}/scripts/ark-ministory3/gfx.py", f"{run}/edit/captions.json"], check=True, env=env, stdout=subprocess.DEVNULL)
    with open(f"{run}/logs/build.log", "w") as f:
        subprocess.run([py, f"{C.REPO}/scripts/ark-ministory3/build.py", f"{run}/edit/tl.json", "9x16"], check=True, env=env, stdout=f, stderr=subprocess.STDOUT)
    out_mp4 = f"{run}/edit/out/{slug}_9x16.mp4"
    ok, checks = qc(run, tl, rows, takes, script, story, out_mp4)
    meta = {"title": title, "animal": c["name"], "animal_lc": c["name"].lower(), "power": c["power"], "lesson": script["post_lesson"], "card": script["card_lesson"],
            "hook": script["hook"], "music": credits["music"], "nature": credits["nature"], "call": call.get("credit"), "tags": script["hashtags"],
            "species_slug": c["slug"], "species_profile_id": c.get("species_profile_id")}
    dest = dest or f"{C.HOME}/out"
    d = deliver(run, slug, out_mp4, tl, meta, rows, script, voice, checks, dest)
    C.ledger({"kind": "video", "what": f"ark story {slug}", "ok": ok, "path": d})
    hist = [h for h in jload(f"{STATE}/history.json", []) if not (h["slug"] == c["slug"] and h["day"] == C.wib_day())]  # (a re-run replaces its entry)
    hist.append({"slug": c["slug"], "day": C.wib_day(), "recipe": c["recipe"], "film": slug, "qc": ok, "source": "auto"})
    jdump(hist, f"{STATE}/history.json")
    C.log("QC", "PASS" if ok else "FAIL", json.dumps([x for x in checks if not x["ok"]]))
    if ok and enqueue:
        C.run(["node", f"{C.QUEUE_ROOT}/tools/enqueue.mjs", dest, slug])
    return {"ok": ok, "dir": d, "slug": slug, "checks": checks}


def species_facts(slug):
    """Its lesson in full (published species powers: name, expression, lesson, motto) for the script's personality."""
    d = jload(f"{C.REPO}/src/data/published-species-powers.json", {}).get("powers", {})
    return d.get(slug) or {}


def speak_v2(run, c, story, script, voices):
    """One eleven_v3 call per (beat, speaker) line, timestamps on; the words' times in each take. voices: {A: v, B: v}."""
    os.makedirs(f"{run}/voice/s", exist_ok=True)
    takes = {}
    for l in script["lines"]:
        b = next((x for x in story["beats"] if x["id"] == l["beat"]), None)
        if not b or not b["voice"]:
            continue
        spk = "B" if l.get("speaker") == "B" and voices.get("B") else "A"
        key = b["id"] if spk == "A" else f"{b['id']}:B"
        if key in takes:
            continue
        v = voices[spk]
        mp3 = f"{run}/voice/s/{key.replace(':', '_')}.mp3"
        if not os.path.exists(mp3 + ".align.json"):
            C.el_speak(v["voice_id"], l["text"], mp3, f"{c['slug']} {key}", seed=v.get("seed", 7),
                       stability=0.0 if b.get("whisper") else 0.5, fallback_voice_id=v.get("fallback_voice_id"))
        al = jload(mp3 + ".align.json")
        ws = S2.word_times(al)
        dur = C.probe_duration(mp3)
        if not ws:
            raise RuntimeError(f"no word timing for {key}")
        t0, t1 = max(0.0, ws[0]["t0"] - 0.06), min(dur, ws[-1]["t1"] + 0.14)
        takes[key] = {"from": t0, "to": t1, "span": t1 - t0, "words": ws, "line": l["text"], "speaker": spk}
    return takes


def finish_v2(run, c, story, shots, enqueue, dest, music_i, backend=None):
    voice, vs = voice_for(c)
    pool = None if voice else voice_pool(vs)
    fx = species_facts(c["slug"])
    c = {**c, "expression": fx.get("expression"), "motto_species": fx.get("motto")}
    cast_info = None
    if story.get("other"):
        live = {a["id"]: a for a in jload(f"{W}/live.json")["snapshot"]["animals"]}
        o = live.get(story["other"]) or next((a for k, a in live.items() if k.startswith(story["other"][:8])), None)
        if o:
            cards = jload(f"{C.REPO}/src/data/ark-species-cards.json")["bySlug"]
            cast_info = {"name": o.get("name") or o["model_slug"], "slug": o["model_slug"], "role": "the other one in this moment", "power": (cards.get(o["model_slug"]) or [0, ""])[1]}
    script = jload(f"{run}/script.json")
    if not script:
        last = None
        for model in ("claude-haiku-5-5", "claude-sonnet-5-5"):
            s = S2.write_script_v2(run, c, story, pool, cast_info, model=model, backend=backend)
            probs = S2.check_script_v2(s, story)
            if pool and s.get("voice_id") not in pool:
                probs.append("voice_id not from the list")
            C.log("script2", model, "problems:", probs or "none")
            if not probs:
                script = s
                break
            last = s
        if not script:
            raise RuntimeError(f"no usable script: {S2.check_script_v2(last, story)}")
        jdump(script, f"{run}/script.json")
    if not voice:
        voice, vs = voice_for(c, script["voice_id"], script.get("voice_why"))
    voices = {"A": voice}
    if cast_info and any(l.get("speaker") == "B" for l in script["lines"]):
        vb, _ = voice_for({"slug": cast_info["slug"]})
        voices["B"] = vb or {"voice_id": "JBFqnCBsd6RMkjVDRZzb", "name": "George (premade)", "seed": 7}
    title = script["title"].strip().rstrip(".")
    slug = f"{kebab(c['name'].split()[-1].lower())}-{kebab(title)}"[:60].strip("-")
    story["slug"] = slug
    setup_run_audio(run)
    call = jload(f"{run}/call.json")
    if call is None:
        name, credit = fetch_call(run, c)
        call = {"fx": name, "credit": credit}
        jdump(call, f"{run}/call.json")
    takes = speak_v2(run, c, story, script, voices)
    # (build.py reads voice/<story>/<line>.mp3: the v2 takes are named by beat, B lines with _B)
    os.makedirs(f"{run}/voice/s", exist_ok=True)
    mi = music_i if music_i is not None else int(time.time() // 86400)
    tl, plates, rows, credits, marks = S2.build_timeline_v2(run, c, story, shots, script, takes, pick_window, MUSIC[mi % len(MUSIC)],
                                                             BEDS.get(c.get("zone") or "", BEDS["woodland"]), call["fx"])
    tl["name"] = slug
    pdir = f"{run}/edit/gfx/plates"
    sys.path.insert(0, f"{C.REPO}/scripts/ark-ministory3")
    import captions2
    tl["plates"] = captions2.render({"out": pdir, "phrases": plates["phrases"], "flashes": plates["flashes"]})
    tl["plates_dir"] = pdir
    jdump(tl, f"{run}/edit/tl.json")
    spec = {"story": "s", "power": c["power"], "lesson": script["card_lesson"], "foot": f"{c['name']}  ·  A dramatised story from the AnimalDex Ark", "motto": C.MOTTO, "captions": []}
    jdump(spec, f"{run}/edit/captions.json")
    env = {**os.environ, "MS_ROOT": run}
    py = sys.executable
    subprocess.run([py, f"{C.REPO}/scripts/ark-ministory3/gfx.py", f"{run}/edit/captions.json"], check=True, env=env, stdout=subprocess.DEVNULL)
    with open(f"{run}/logs/build.log", "w") as f:
        subprocess.run([py, f"{C.REPO}/scripts/ark-ministory3/build.py", f"{run}/edit/tl.json", "9x16"], check=True, env=env, stdout=f, stderr=subprocess.STDOUT)
    out_mp4 = f"{run}/edit/out/{slug}_9x16.mp4"
    beats_judge = [{"id": b["id"], "shows": b["shows"], "line": " / ".join(t["line"] for k, t in takes.items() if k.split(":")[0] == b["id"])} for b in story["beats"]]
    texts = [l["text"] for l in script["lines"]] + script["card_lesson"] + [script["hook_text"], script["jump_back"], script["hook"], script["post_lesson"]]
    animals = [c["name"]] + ([cast_info["name"]] if cast_info else [])
    ok, checks = Q.run_all(out_mp4, tl, f"{run}/shots/{c['island']}", beats_judge, texts, animals, story["eps"][0].get("length") or 0.5)
    i, tp = C.loudness(out_mp4)
    checks += [{"check": "loudness −14 LUFS ±1", "ok": abs(i + 14) <= 1.0, "detail": f"{i:.1f} LUFS"}, {"check": "true peak ≤ −1 dBTP", "ok": tp <= -1.0, "detail": f"{tp:.1f} dBTP"}]
    ok = all(x["ok"] for x in checks)
    meta = {"title": title, "animal": c["name"], "animal_lc": c["name"].lower(), "power": c["power"], "lesson": script["post_lesson"], "card": script["card_lesson"],
            "hook": script["hook"], "music": credits["music"], "nature": credits["nature"], "call": call.get("credit"), "tags": script["hashtags"],
            "species_slug": c["slug"], "species_profile_id": c.get("species_profile_id"), "premise": script["premise"], "hook_text": script["hook_text"]}
    rows = [{**r, "line": " / ".join(t["line"] for k, t in takes.items() if k.split(":")[0] == r["beat"])} for r in rows]
    # (The shared 0–5 s hook from this film's own takes, replacing its own cold open when it passes; AC_HOOKS=off skips it.)
    if ok and os.environ.get("AC_HOOKS", "on") != "off":
        isl = f"{run}/shots/{c['island']}"
        sources = [(os.path.basename(p)[:-4], p, f"Ark take {os.path.basename(p)[:-4]} of the {c['name']}" + (f" and the {cast_info['name']}" if cast_info else "")) for p in sorted(glob.glob(f"{isl}/*.mp4"))]
        hooked, meta["hook_module"] = S2.hook_films(run, [out_mp4], flow="arkstory", species=c["name"], story=script["premise"], lesson=f"{c['power']}: {c['lesson']}", sources=sources,
                                                    note=("two characters; " if cast_info else "") + "after the hook the film jumps back in time (a 'jump back' title); no spoken line in the hook")
        if hooked.get(out_mp4):
            out_mp4 = hooked[out_mp4]
    dest = dest or f"{C.HOME}/out"
    d = deliver(run, slug, out_mp4, tl, meta, rows, script, voice, checks, dest)
    C.ledger({"kind": "video", "what": f"ark story v2 {slug}", "ok": ok, "path": d})
    hist = [h for h in jload(f"{STATE}/history.json", []) if not (h["slug"] == c["slug"] and h["day"] == C.wib_day())]
    hist.append({"slug": c["slug"], "day": C.wib_day(), "recipe": c["recipe"], "film": slug, "qc": ok, "source": "auto v2"})
    jdump(hist, f"{STATE}/history.json")
    C.log("QC", "PASS" if ok else "FAIL", json.dumps([x for x in checks if not x["ok"]])[:1500])
    if ok and enqueue:
        C.run(["node", f"{C.QUEUE_ROOT}/tools/enqueue.mjs", dest, slug])
    return {"ok": ok, "dir": d, "slug": slug, "checks": checks}


if __name__ == "__main__":
    C.set_backend_from_argv()  # (--llm api|session: the scheduled run is api, a hand run session; common.py)
    cmd = sys.argv[1] if len(sys.argv) > 1 else "pick"
    arg = lambda n, d=None: sys.argv[sys.argv.index(n) + 1] if n in sys.argv else d
    if cmd == "census":
        census()
    elif cmd == "pick":
        for c in candidates()[:int(arg("--n", "10"))]:
            print(c["score"], c["slug"], c["island"], c["recipe"], c["power"], "match" if c["match"] else "", f"mtm {c['mtm']}")
    elif cmd == "make":
        try:
            r = make(slug=arg("--slug"), enqueue="--enqueue" in sys.argv, dest=arg("--out"), music_i=int(arg("--music")) if arg("--music") else None)
            print(json.dumps({k: r[k] for k in ("ok", "dir", "slug")}))
        except C.CapHit as e:
            C.log("CAP", e)
            sys.exit(0)
