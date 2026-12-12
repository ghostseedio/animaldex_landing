"""Film QC for the Ark social videos (lane C34-VIRAL, owner 12-12). A film that fails any gate is re-filmed or dropped,
never queued.

Gates (each returns {check, ok, detail}):
  visibility   the subject's body box is inside the 9:16 window, drawn and not hidden (the harness's `occ`: the old pick
               from the eye OR the engine's line of sight from the animal to the eye) in at least 90 % of the film's
               half-second samples; and no single shot under 70 %.
  motion       enough happens: the share of samples where the subject travels > 0.25 body lengths a second, changes its
               act, or a second character moves near it, is at least 40 %.
  pacing       20–34 s long; no shot over 3.2 s (a slow-motion decisive shot up to 4.5 s); the lesson card on screen at most
               3.2 s; the hook plate on screen by 0.25 s.
  words        no "Power" (the user-facing word is "Lesson"); the only tagline is the motto, word for word; no lyrics.
  acts         every line describes only what its beat shows (the acts log): an LLM judge, with the beat's acts listed.
  vision       a frame from the middle of each shot, looked at by a vision model: is the named animal clearly seen
               (not a wall, not a blur, not off the edge)?
"""
import json, os, re, subprocess, sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import common as C

ACT_RE = re.compile(r"^([\d.]+) s: (\S+)(?: \(([-\d.]+), ([-\d.]+), ([-\d.]+)\) shown (\S+))?(?: screen ([-\d.]+),([-\d.]+),([-\d.]+) d ([\d.]+))?(?: occ (\d) hit (\S+))?")
BOX_RE = re.compile(r" box ([-\d.]+),([-\d.]+),([-\d.]+),([-\d.]+)")
CAST_RE = re.compile(r"\| (\w+) (\S+) screen (?:([-\d.]+),([-\d.]+),([-\d.]+)|none)")


def acts_log(path):
    rows = []
    if not os.path.exists(path):
        return rows
    for line in open(path):
        m = ACT_RE.match(line)
        if not m:
            continue
        g = m.groups()
        b = BOX_RE.search(line)
        rows.append({"t": float(g[0]), "act": g[1], "shown": g[5], "wx": float(g[2]) if g[2] else None, "wz": float(g[4]) if g[4] else None,
                     "x": float(g[6]) if g[6] else None, "y": float(g[7]) if g[7] else None, "z": float(g[8]) if g[8] else None,
                     "occ": int(g[10]) if g[10] else 0, "box": [float(v) for v in b.groups()] if b else None, "cut": " cut" in line,
                     "cast": [{"id": c[0], "act": c[1], "x": float(c[2]) if c[2] else None} for c in CAST_RE.findall(line)]})
    return rows


def sample_ok(r, x9, cw=1440 / 2560):
    """One half-second sample: is the subject seen in the 9:16 window (x9 = its left edge, 0..1 across the 4:3 master)?"""
    if r["x"] is None or r["z"] is None or r["z"] >= 1 or r["shown"] == "false" or r["occ"]:
        return False
    lo = (x9 * (1 - cw)) * 2 - 1
    hi = lo + cw * 2
    if r["box"]:
        x0, y0, x1, y1 = r["box"]
        inside = max(0.0, min(x1, hi) - max(x0, lo)) * max(0.0, min(y1, 1) - max(y0, -1))
        area = max(1e-6, (x1 - x0) * (y1 - y0))
        # (half its body in the window at least, its middle in the window, and not a speck: 1 % of the window's area)
        return inside / area >= 0.5 and lo <= r["x"] <= hi and -1 <= r["y"] <= 1 and inside >= 0.01 * (hi - lo) * 2
    return lo + 0.08 <= r["x"] <= hi - 0.08 and -0.85 <= r["y"] <= 0.85


def shot_rows(shot, shots_dir):
    """The acts samples inside a timeline shot's source window, as (film time offset, row)."""
    rows = acts_log(f"{shots_dir}/{shot['src']}-acts.txt")
    return [r for r in rows if shot["in"] - 0.01 <= r["t"] <= shot["out"] + 0.01]


def x9_at(shot, u):
    x = shot.get("x9", 0.5)
    return x[0] + (x[1] - x[0]) * u if isinstance(x, list) else x


def visibility(tl, shots_dir, skip=("card",)):
    per, good, total = [], 0, 0
    for s in tl["shots"]:
        rs = shot_rows(s, shots_dir)
        if not rs:
            per.append((s["src"], 0.0, 0))
            continue
        span = max(0.01, s["out"] - s["in"])
        ok = sum(sample_ok(r, x9_at(s, (r["t"] - s["in"]) / span)) for r in rs)
        per.append((s.get("desc", s["src"])[:28], ok / len(rs), len(rs)))
        good += ok
        total += len(rs)
    share = good / total if total else 0.0
    worst = min((p[1] for p in per), default=0.0)
    return {"check": "visibility ≥ 90 % of samples, every shot ≥ 70 %", "ok": share >= 0.9 and worst >= 0.7,
            "detail": f"{share:.0%} overall; " + ", ".join(f"{d} {v:.0%}" for d, v, _ in per)}


def motion(tl, shots_dir, length=0.5):
    active, total = 0, 0
    for s in tl["shots"]:
        rs = shot_rows(s, shots_dir)
        for a, b in zip(rs, rs[1:]):
            total += 1
            dt = max(0.05, b["t"] - a["t"]) * s.get("speed_src", 1.0)
            moved = a["wx"] is not None and b["wx"] is not None and ((b["wx"] - a["wx"]) ** 2 + (b["wz"] - a["wz"]) ** 2) ** 0.5 / dt > 0.25 * length
            acted = a["act"] != b["act"]
            cast = any(ca["x"] is not None and cb["x"] is not None and abs(cb["x"] - ca["x"]) > 0.05 for ca, cb in zip(a["cast"], b["cast"]))
            active += bool(moved or acted or cast)
    share = active / total if total else 0.0
    return {"check": "motion: subject moves / acts / a second character moves in ≥ 40 % of samples", "ok": share >= 0.4, "detail": f"{share:.0%} of {total}"}


def pacing(tl, lo=20, hi=34):
    end = tl["end"]
    long = []
    for s in tl["shots"]:
        dur = (s["out"] - s["in"]) / s.get("speed", 1)
        cap = 4.5 if s.get("decisive") else 3.2
        if dur > cap + 0.05 and not s.get("under_card"):
            long.append(f"{s.get('desc', s['src'])[:24]} {dur:.1f}s")
    card = end - tl["card"]["at"] if tl.get("card") else 0
    first = min((p["t0"] for p in tl.get("plates", []) if "hook" in p["file"]), default=99)
    ok = lo <= end <= hi and not long and card <= 3.25 and first <= 0.25
    return {"check": f"pacing: {lo}–{hi} s, shots ≤ 3.2 s (decisive ≤ 4.5), card ≤ 3.2 s, hook by 0.25 s", "ok": ok,
            "detail": f"{end:.1f} s, card {card:.1f} s, hook at {first:.2f} s" + (f"; long: {', '.join(long)}" if long else "")}


def words(texts, motto=C.MOTTO):
    bad = []
    for t in texts:
        clean = re.sub(r"\[[^\]]*\]", "", t)
        if re.search(r"\bpowers?\b", clean, re.I):
            bad.append(f"'Power': {clean[:60]}")
        if re.search(r"every animal", clean, re.I) and motto not in clean:
            bad.append(f"tagline not word for word: {clean[:60]}")
        if re.search(r"\blyrics?\b", clean, re.I):
            bad.append(f"lyrics: {clean[:60]}")
    return {"check": "words: no 'Power', the motto only word for word, no lyrics", "ok": not bad, "detail": "; ".join(bad) or "ok"}


def acts_judge(beats, model="claude-haiku-5-5"):
    """beats: [{id, shows, line}]. The judge lists every line that claims an action its beat does not show."""
    from pydantic import BaseModel
    from typing import List

    class Miss(BaseModel):
        beat: str
        claim: str
        why: str

    class Verdict(BaseModel):
        misses: List[Miss]

    system = ("You check short animal films. Each beat lists what the animals really do on screen (from the simulation's "
              "acts log) and the line spoken over it. A line FAILS when it says an animal does a visible physical action "
              "that the beat's acts do not show (e.g. 'I dive' over a beat that only shows standing). Feelings, plans, "
              "questions, the lesson, and actions in the past or future tense ('I'll try again', 'I missed') are fine. "
              "Be strict about present-tense visible actions only.")
    user = "\n".join(f"- beat `{b['id']}`: acts on screen: {b['shows']}. Line: \"{b['line']}\"" for b in beats if b.get("line"))
    v = C.llm_parse("qc acts judge", system, user, Verdict, model=model, max_tokens=1500)
    return {"check": "acts: no line claims an action its beat doesn't show (LLM judge)", "ok": not v.misses,
            "detail": "; ".join(f"{m.beat}: '{m.claim}' ({m.why})" for m in v.misses) or "ok"}


def vision(mp4, tl, animals, model="claude-haiku-5-5", workdir=None, big=False):
    """One frame from the middle of each shot (film time), judged: is the animal clearly seen? With `big` (fight films,
    coordinator 12-12 "the animals are tiny in frame"), also: does the animal or the pair fill at least a third of the
    frame's height, in at least 75 % of the shots?"""
    from pydantic import BaseModel
    from typing import List

    class Frame(BaseModel):
        index: int
        seen: bool
        big: bool = True
        what: str

    class Verdict(BaseModel):
        frames: List[Frame]

    workdir = workdir or os.path.dirname(mp4)
    t, paths = 0.0, []
    for i, s in enumerate(tl["shots"]):
        dur = (s["out"] - s["in"]) / s.get("speed", 1)
        mid = t + dur / 2
        t += dur
        if tl.get("card") and mid >= tl["card"]["at"]:
            continue
        p = f"{workdir}/qc-frame-{i:02d}.jpg"
        subprocess.run([C.FFMPEG, "-hide_banner", "-loglevel", "error", "-y", "-ss", f"{mid:.2f}", "-i", mp4, "-frames:v", "1", "-vf", "scale=360:-2", "-q:v", "4", p], check=True)
        paths.append((i, p))
    system = ("You check frames of a short vertical film about animals in a 3D world. For each numbered frame say whether "
              "at least one of the named animals is clearly seen: in the frame, not hidden behind a wall, tree or bank, "
              "not a tiny speck, not a blur. A frame that is mostly a wall, a trunk or the ground with no animal FAILS."
              + (" Also say `big`: true only if the animal (or the two together) fills at least a third of the frame's height." if big else ""))
    user = f"Animals: {', '.join(animals)}. Frames in order: " + ", ".join(f"#{i}" for i, _ in paths)
    v = C.llm_parse("qc vision", system, user, Verdict, model=model, max_tokens=1500, images=[p for _, p in paths])
    bad = [f"shot {f.index}: {f.what}" for f in v.frames if not f.seen]
    out = {"check": "vision: the animal is clearly seen in every shot's middle frame", "ok": not bad and len(v.frames) >= len(paths), "detail": "; ".join(bad) or f"{len(paths)} frames ok"}
    if big:
        small = [f.index for f in v.frames if f.seen and not f.big]
        share = 1 - len(small) / max(1, len(v.frames))
        out["ok"] = out["ok"] and share >= 0.75
        out["detail"] += f"; big in {share:.0%} of shots" + (f" (small: shots {small})" if small else "")
    return out


def run_all(mp4, tl, shots_dir, beats, texts, animals, length, judge=True):
    checks = [visibility(tl, shots_dir), motion(tl, shots_dir, length), pacing(tl), words(texts)]
    if judge:
        for fn in (lambda: acts_judge(beats), lambda: vision(mp4, tl, animals)):
            try:
                checks.append(fn())
            except Exception as e:  # noqa: BLE001  (a judge that cannot run fails the film: never queued unjudged)
                checks.append({"check": "judge", "ok": False, "detail": f"judge failed: {e}"[:200]})
    return all(c["ok"] for c in checks), checks


if __name__ == "__main__":
    # python viral_qc.py <run dir>   (a run made by arkstory: edit/tl.json + shots/<island>/)
    run = sys.argv[1]
    tl = json.load(open(f"{run}/edit/tl.json"))
    island = tl["ark"]["island"]
    for c in (visibility(tl, f"{run}/shots/{island}"), motion(tl, f"{run}/shots/{island}"), pacing(tl)):
        print("PASS" if c["ok"] else "FAIL", c["check"], "|", c["detail"])
