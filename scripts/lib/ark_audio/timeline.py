"""Timelines: the JSON a render reads, and `from-events`, which derives one from what the film shows.

Timeline:
  {"duration": s, "cast": {"<id>": "<slug>"}, "surface": "grass|dirt|sand|snow|mud|water|rock",
   "events": [{"t": s, "kind": "call|footfall|impact|bite|snarl|growl|grunt|whoosh|breath|bodyfall|squeal|roar|wind|flap|
                              feathers|dust|skid",
               "id": "<id>", "strength": 0..1, "surface": optional, "gait": optional, "pan": optional -1..1,
               "dur": s (wind, flap, skid), "cut": bool (wind: cut off hard at its end), "takeoff": bool (flap),
               "rate": beats/s (flap; default the species' wing-beat rate)}]}

from-events reads
  - events.json, the anim layer's __arkDebug.anim.events() dump: [{t, kind, a, b, strength, point}], kind one of
    contact|blow|catch|death|strike|rear|lunge|spray (spray makes no sound) and
      stoop (a dives): a wind roar from t to a's next strike or catch, cut off hard there (3 s and easing off if none);
      strike (a hits b): a hard impact on b, and when b is a bird a feather burst and its squeal (a bird with no call
        banked flails its wings: its bank's wing clatter); ending a stoop: no snarl or whoosh, the wind carries it;
      feathers (b): a feather burst;  trip (a trips b): a's swipe, b's impact, bodyfall, skid and grunt on the ground;
      dust (strength 0..1): a dry dirt burst (at b, else a, else the first of the cast)
  - acts: C34-VIRAL's acts.txt (every 0.5 s: `T s: w WT <role> <act> screen x,y,z shown B | <role> <act> ...`), the
    social-clips acts.txt (`T s: <act> (x, y, z) shown B ...`, one star, id "star"), or a C34-ANIM harness json
    ({"trace": [{t, id, clip, action}]}): each member's act or gait over time. A bird's `fly` gets wing beats (a
    take-off clatter when it follows a rest or perch), `glide`, `soar` and `stoop` none.
  - cast.json: {"<id or role>": "<slug>"}
"""
import json, random, re

from . import species as SP

KINDS = ("call", "footfall", "impact", "bite", "snarl", "growl", "grunt", "whoosh", "breath", "bodyfall", "squeal", "roar",
         "wind", "flap", "feathers", "dust", "skid")
EVENT_KINDS = ("contact", "blow", "catch", "death", "strike", "rear", "lunge", "spray", "stoop", "trip", "feathers", "dust")
STOOP_DEFAULT_S, STOOP_MAX_S = 3.0, 8.0
SURFACES = ("grass", "dirt", "sand", "snow", "mud", "water", "rock")
GAIT_ALIAS = {"chase": "run", "flee": "run", "charge": "gallop", "dash": "sprint", "lope": "canter", "jog": "trot", "creep": "stalk", "approach": "walk"}
STRENGTH = {"stalk": 0.2, "walk": 0.35, "trot": 0.55, "run": 0.6, "canter": 0.7, "gallop": 0.8, "sprint": 0.9}
THREAT_ACTS = {"display": "roar", "call": "call", "threat": "growl", "fight": "growl", "pushup": "growl", "rear": "roar", "roar": "roar", "howl": "call", "bark": "call", "alert": "call", "alarm": "call"}


def validate(tl):
    """Raises ValueError for a timeline that breaks the schema; returns it."""
    if not isinstance(tl.get("duration"), (int, float)) or tl["duration"] <= 0:
        raise ValueError("duration must be a positive number")
    if not isinstance(tl.get("cast"), dict):
        raise ValueError("cast must map ids to slugs")
    if tl.get("surface", "grass") not in SURFACES:
        raise ValueError(f"surface must be one of {SURFACES}")
    for e in tl.get("events", []):
        if e.get("kind") not in KINDS:
            raise ValueError(f"unknown event kind {e.get('kind')!r}")
        if e.get("id") not in tl["cast"]:
            raise ValueError(f"event id {e.get('id')!r} is not in the cast")
        if e.get("surface") and e["surface"] not in SURFACES:
            raise ValueError(f"unknown surface {e['surface']!r}")
        if "dur" in e and (not isinstance(e["dur"], (int, float)) or e["dur"] <= 0):
            raise ValueError(f"{e['kind']} at {e.get('t')}: dur must be a positive number")
    return tl


def _act_word(a):
    a = (a or "-").split("/")[-1].strip().lower()
    return GAIT_ALIAS.get(a, a)


def parse_acts(path):
    """{id: [(t, act)]}, rows sorted by time."""
    out = {}
    if path.endswith(".json"):
        d = json.load(open(path))
        for r in d.get("trace", []):
            clip, action = (r.get("clip") or "").lower(), (r.get("action") or "").lower()
            act = clip if clip in SP.MOVING or clip in SP.FLIGHT else (action if action in THREAT_ACTS else ("rest" if clip in ("idle", "") else clip))
            out.setdefault(r["id"], []).append((float(r["t"]), _act_word(act)))
    else:
        for line in open(path):
            m = re.match(r"^([\d.]+) s: (.*)$", line.strip())
            if not m:
                continue
            t, rest = float(m.group(1)), m.group(2)
            w = re.match(r"^w [-\d.]+ (.*)$", rest)
            if w:  # replay film: role act per member
                for part in w.group(1).split(" | "):
                    words = part.split()
                    if len(words) >= 2:
                        out.setdefault(words[0], []).append((t, _act_word(words[1])))
            else:  # social clip: the star's act first
                out.setdefault("star", []).append((t, _act_word(rest.split()[0])))
    for k in out:
        out[k].sort(key=lambda r: r[0])
    return out


def _segments(rows, end):
    """[(t0, t1, act)] merging equal consecutive acts."""
    segs = []
    for i, (t, a) in enumerate(rows):
        t1 = rows[i + 1][0] if i + 1 < len(rows) else end
        if segs and segs[-1][2] == a and abs(segs[-1][1] - t) < 1e-6:
            segs[-1] = (segs[-1][0], t1, a)
        else:
            segs.append((t, t1, a))
    return segs


def footfalls(slug, segs, rnd, until=None):
    """Footfall events across a member's gait segments, at its species' cadence."""
    out = []
    phase = rnd.random()
    dt = 1 / 400
    for t0, t1, act in segs:
        if act not in SP.MOVING:
            continue
        if until is not None:
            t1 = min(t1, until)
        hz = SP.stride_hz(slug, act)
        phases = SP.footfall_phases(slug, act)
        t = t0
        while t < t1:
            p1 = phase + hz * dt
            for ph in phases:
                for k in (0, 1):
                    q = ph + k
                    if phase < q <= p1:
                        out.append({"t": round(t, 4), "kind": "footfall", "strength": round(STRENGTH.get(act, 0.4) * (0.85 + 0.3 * rnd.random()), 3), "gait": act})
            phase = p1 % 1.0 if p1 >= 1.0 else p1
            t += dt
    return out


def dedupe(evs, gap=0.35):
    """Drops a voice, whoosh or feather burst that repeats the same member's same kind within `gap` s (a lunge then its
    catch, a catch then the death squeal, a strike and the film's own feathers event): the first stays, at the stronger
    of the two strengths."""
    out, last = [], {}
    for e in evs:
        if e["kind"] in SP.CALL_KINDS or e["kind"] in ("whoosh", "feathers"):
            k = (e["id"], e["kind"])
            if k in last and e["t"] - last[k]["t"] < gap:
                last[k]["strength"] = max(last[k]["strength"], e["strength"])
                continue
            last[k] = e
        out.append(e)
    return out


def from_events(events, acts, cast, surface="grass", duration=None, seed=0):
    rnd = random.Random(seed)
    events = sorted(events or [], key=lambda e: e["t"])
    acts = acts or {}
    end = duration or max([e["t"] for e in events] + [r[0] for rows in acts.values() for r in rows] + [1.0]) + 1.5
    out = []

    def add(t, kind, i, s, **kw):
        if i in cast and 0 <= t <= end:
            out.append({"t": round(t, 4), "kind": kind, "id": i, "strength": round(min(max(s, 0.0), 1.0), 3), **kw})

    bird = lambda i: i in cast and SP.info(cast[i])["class"] == "bird"
    died, caught, catcher, stoop_end = {}, {}, {}, {}  # stoop_end: a stoop's index -> the index of the hit that ends it
    for n, e in enumerate(events):
        k, a, b, s, t = e["kind"], e.get("a"), e.get("b"), float(e.get("strength", 0.7)), float(e["t"])
        if k == "death":
            died.setdefault(a if a in cast else b, t)
        if k == "catch" and b:
            caught.setdefault(b, t)
        if k == "catch" and a:
            catcher.setdefault(a, t)
        if k == "stoop":
            hit = next((m for m in range(n + 1, len(events)) if events[m]["kind"] in ("strike", "catch") and events[m].get("a") == a
                        and float(events[m]["t"]) > t), None)
            if hit is not None and float(events[hit]["t"]) - t <= STOOP_MAX_S:
                stoop_end[n] = hit
    stoop_hits = set(stoop_end.values())
    for n, e in enumerate(events):
        k, a, b, s, t = e["kind"], e.get("a"), e.get("b"), float(e.get("strength", 0.7)), float(e["t"])
        if k == "stoop":
            hit = stoop_end.get(n)
            if hit is not None:
                add(t, "wind", a, max(s, 0.8), dur=round(float(events[hit]["t"]) - t, 4), cut=True)
            else:
                add(t, "wind", a, max(s, 0.8), dur=STOOP_DEFAULT_S, cut=False)
        elif k == "trip":
            who = b if b in cast else a
            if b in cast:
                add(t - 0.08, "whoosh", a, s * 0.6)  # the swipe at the hind leg
            add(t, "impact", who, s * 0.8)
            add(t + 0.18, "bodyfall", who, max(s, 0.7))
            add(t + 0.24, "skid", who, s, dur=round(0.45 + 0.35 * s, 3))
            add(t + 0.3, "grunt", who, s * 0.7)
        elif k == "feathers":
            add(t, "feathers", b if b in cast else a, s)
        elif k == "dust":
            who = b if b in cast else (a if a in cast else next(iter(cast), None))
            add(t, "dust", who, s)
        elif k == "contact":
            add(t, "impact", b or a, s * 0.6)
        elif k == "blow":
            add(t, "impact", b or a, s)
            if rnd.random() < 0.6:
                add(t - 0.05, "grunt", a, s * 0.8)
            if b and rnd.random() < 0.4:
                add(t + 0.1, "snarl", b, s * 0.7)
        elif k == "strike":
            if n in stoop_hits:  # the stoop's end: a hard hit, the wind cut off on it
                if b:
                    add(t, "impact", b, max(s, 0.9))
            else:
                add(t - 0.25, "snarl", a, s * 0.8)
                add(t - 0.12, "whoosh", a, s)
                if b:
                    add(t, "impact", b, s)
            if bird(b):  # feathers fly and the struck bird's wings flail (its squeal: a pigeon's banked wing clatter)
                add(t + 0.01, "feathers", b, s)
                add(t + 0.05, "squeal", b, s * 0.8)
        elif k == "lunge":
            add(t - 0.05, "snarl", a, s * 0.7)
            add(t, "whoosh", a, s)
        elif k == "rear":
            add(t, "roar", a, s)
            add(t + 1.0, "breath", a, 0.6)
        elif k == "catch":
            add(t - 0.15, "whoosh", a, s)
            add(t, "bite", a, s)
            if b:
                add(t + 0.02, "impact", b, s)
                add(t + 0.06, "squeal", b, s)
            add(t + 0.55, "growl", a, s * 0.8)
        elif k == "death":
            who = a if a in cast else b
            add(t - 0.05, "squeal", who, s * 0.6)
            if not (bird(who) and who in caught and caught[who] <= t):  # a bird dying in its captor's talons does not fall
                add(t + 0.12, "bodyfall", who, max(s, 0.7))

    for i, rows in acts.items():
        if i not in cast:
            continue
        slug = cast[i]
        segs = _segments(rows, end)
        for f in footfalls(slug, segs, rnd, until=died.get(i)):
            f["id"] = i
            out.append(f)
        if SP.info(slug)["class"] == "bird":  # wing beats while it flies (none in a glide or a stoop)
            before = None
            for t0, t1, act in segs:
                stop = min(t1, died.get(i, end), caught.get(i, end))
                if act in SP.FLAPPING and stop - t0 > 0.05:
                    fs = 0.85 if i in catcher and catcher[i] <= t0 + 0.05 else 0.7  # carrying its catch: laboured beats
                    add(t0, "flap", i, fs, dur=round(stop - t0, 3), takeoff=before is not None and before not in SP.AIRBORNE)
                before = act
        prev = None
        for t0, t1, act in segs:
            if i in died and t0 >= died[i]:
                break
            if act in THREAT_ACTS and act != prev:  # a threat starts: call at its onset
                add(t0 + 0.1, THREAT_ACTS[act], i, 0.8)
                if act == "fight":  # and keeps growling while it lasts
                    t = t0 + 1.6 + rnd.random()
                    while t < t1 - 0.3:
                        add(t, rnd.choice(["growl", "snarl"]), i, 0.6 + 0.3 * rnd.random())
                        t += 1.4 + 1.2 * rnd.random()
            prev = act
        # heavy breath after running: a fast span of 1.5 s or more, then panting as long as it stays slow (3 s at most)
        fast = [(a0, a1) for a0, a1, act in segs if act in SP.FAST]
        spans = []
        for a0, a1 in fast:
            if spans and a0 - spans[-1][1] < 0.3:
                spans[-1] = (spans[-1][0], a1)
            else:
                spans.append((a0, a1))
        info = SP.info(slug)
        rest_hz = (53.5 * info["mass"] ** -0.26 if info["class"] == "mammal" else 17.2 * info["mass"] ** -0.31) / 60
        pant = min(max(rest_hz * 3, 0.5), 3.0)
        for k, (a0, a1) in enumerate(spans):
            if a1 - a0 < 1.5 or a1 >= end - 0.2:
                continue
            stop = min(a1 + 3.0, spans[k + 1][0] if k + 1 < len(spans) else end, died.get(i, end), caught.get(i, end))
            t, n = a1 + 0.25, 0
            while t < stop:
                add(t, "breath", i, 1.0 - 0.12 * n)
                t += 1 / pant
                n += 1

    out.sort(key=lambda e: (e["t"], e["kind"], e.get("id", "")))
    out = dedupe(out)
    return validate({"duration": round(end, 3), "cast": dict(cast), "surface": surface, "events": out})
