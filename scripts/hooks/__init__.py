"""Shared hook module (lane C34-HOOKS, owner 12-12): the first five seconds of every generated AnimalDex video.

    import sys; sys.path.insert(0, "<landing>/scripts")
    from hooks import HookContext, Source, make_hook, plan_hook, render_hook

    ctx = HookContext(flow="promo", video_id="promo-2026-12-13-catch", surface="social", species="Komodo dragon",
                      facts=["…true facts…"], lesson="…", story="what the rest of the video shows (the payoff)",
                      species_profile_id="<uuid or None>", speak=None)
    srcs = [Source(id="komodo-37c14d", path="/…/komodo.mp4", desc="Komodo dragon walking at the lens, tongue out",
                   kind="footage"), Source(id="cover", path="/…/capture.jpg", desc="the capture photo", kind="capture")]
    res = make_hook(ctx, srcs, workdir)      # -> dict (see make_hook)

Steps (each a function, so a flow with its own editor can stop after plan_hook):
  1. brainstorm  10–20 candidates from the film's real material (contact sheets of every source), the species facts, the
                 lesson, the payoff and the hook log; principles (PRINCIPLES.md), never templates.
  2. prefilter   deterministic: ≤ 6 caption words, spoken ≤ ~1.5 s, source times valid, the 14-day uniqueness rule.
  3. judge       a separate model call scores every survivor against the rubric (S1–S8, G3 true, G4 pays off, surface)
                 from a frame-1 mock of each (the source frame cropped as planned with the caption on it).
  4. realise     the winner's picture: a real segment (punch-in, crop, speed ramp, impact shake) or, under the $3/day
                 cap, a generated photoreal opener that starts from a real frame (opener.py); falls back to real.
  5. render      picture.mp4 (text burned in) + audio.wav (impact / the species' own call / whoosh / voice at t=0) + segment.mp4.
  6. QC          frame 1 non-black; motion energy over 0–1 s above threshold; caption cap height ≥ 90 px and ≤ 6 words;
                 sound peak in the first 0.3 s; a vision check (subject visible at frame 1, right species, readable,
                 surface level, the claim true). A failed render tries the next candidate (up to 3).
  7. log         the hook log (state/hook-log.jsonl): idea, framing, motion, caption device, caption, score.
LLM calls go through common.llm_parse, so `--llm api|session` applies (owner 12-12).
"""
import datetime, json, os, re, shutil, sys, time
from dataclasses import dataclass, field
from typing import Callable, List, Literal, Optional

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.join(os.path.dirname(HERE), "ark-autocontent"))
import common as C  # noqa: E402
from pydantic import BaseModel, Field  # noqa: E402
from . import media as M  # noqa: E402
from . import opener as O  # noqa: E402

PRINCIPLES = open(os.path.join(HERE, "PRINCIPLES.md")).read()
# One hook log for every flow and lane (also hand runs with their own AC_HOME), so uniqueness holds across all of them.
def log_path():
    # (read at call time, so a test's HOOKS_LOG always wins, whatever was imported first)
    return os.environ.get("HOOKS_LOG", "/Users/lennybeadle/AnimalDex-work/c34-autocontent/state/hook-log.jsonl")
UNIQUE_DAYS = 14
MOTION_MIN = float(os.environ.get("HOOKS_MOTION_MIN", "6.0"))   # mean |Δluma| over 0–1 s of the rendered picture (calibrated on the audit set)
MAX_CAPTION_WORDS = 6
MAX_SPOKEN_S = 1.5
FX = os.environ.get("HOOKS_FX") or os.path.join(C.HOME, "assets", "audio", "fx")  # sfx bank (read-only)
BANKS = "https://wwhsdzpczekgdlobwaej.supabase.co/storage/v1/object/public/animal-chat-sounds/v1"
SOUND_CACHE = os.path.join(C.HOME, "state", "sound-cache")

# (framing = what the chosen source frame + punch-in shows; motion = what the renderer does: each one is implemented in media.py)
FRAMINGS = ("extreme-macro", "close-up", "medium", "wide", "pov", "low-angle")
MOTIONS = ("speed-ramp", "crash-zoom", "freeze-burst", "push-in", "impact-shake", "slow-motion", "real-speed")
DEVICES = ("question", "claim", "dare", "warning", "number", "versus", "reveal", "myth")
SOUNDS = ("impact", "call", "whoosh", "voice", "impact+call", "whoosh+voice")


@dataclass
class Source:
    id: str
    path: str
    desc: str
    kind: str = "footage"          # footage (our own real video) | ark (an Ark film) | capture (a real photo) | photo | generated
    t0: float = 0.0
    t1: Optional[float] = None
    has_audio: Optional[bool] = None
    generate_ok: bool = True       # may a generated opener start from a frame of this source
    instant_s: Optional[float] = None  # the decisive instant (strike, catch, sharpest line): the hook's window must hold it


@dataclass
class HookContext:
    flow: str                       # promo | lesson | content | explainer | myvideo | arkstory | tales | battle
    video_id: str
    species: str
    facts: List[str]
    story: str                      # what the rest of the video shows: the hook must pay off inside it
    surface: str = "social"         # social | inapp
    lesson: str = ""
    species_profile_id: Optional[str] = None
    note: str = ""                  # flow-specific guidance (e.g. "the founder is the narrator", "two characters")
    speak: Optional[Callable[[str, str], str]] = None   # (text, out_mp3) -> path; None = no spoken line
    allow_generated: bool = True
    max_seconds: float = 5.0
    min_seconds: float = 2.4


class Step(BaseModel):
    src_seconds: float = Field(description="seconds of source consumed by this step")
    speed: float = Field(description="playback speed: 1 real time, 0.25–0.5 slow motion, 1.5–3 fast")


class Candidate(BaseModel):
    idea: str = Field(description="the visual idea in one sentence: what frame 1 shows and what happens by second 5")
    subject: str = Field(description="the animal species on screen at frame 1 (common name)")
    source_id: str
    start_s: float = Field(description="source time of frame 1 (seconds)")
    ramp: List[Step] = Field(description="consecutive steps from start_s; total output (sum src_seconds/speed) 2.4–5 s")
    framing: Literal[FRAMINGS]
    focus_x: float = Field(description="0..1, horizontal centre of the subject in the source frame at start_s")
    focus_y: float = Field(description="0..1, vertical centre of the subject")
    zoom_start: float = Field(description="1.0–3.0 punch-in at frame 1 (relative to a full 9:16 cover crop)")
    zoom_end: float = Field(description="1.0–3.0 at the end of the hook")
    motion: Literal[MOTIONS]
    impact_s: Optional[float] = Field(default=None, description="output time of the decisive instant (shake + impact sound), or null")
    caption: str = Field(description="≤ 6 words, one *accent* word in stars")
    caption_device: Literal[DEVICES]
    spoken: str = Field(description="≤ 4 words said at t=0, or '' for none")
    sound: Literal[SOUNDS]
    claim: str = Field(description="the factual claim behind the caption/spoken words")
    claim_basis: str = Field(description="which given fact (quote it) or well-documented knowledge supports it")
    payoff: str = Field(description="where and how the rest of the video delivers what the hook promises")
    generated: bool = Field(description="true = a generated photoreal opener from a real frame of source_id (only if allowed)")
    gen_motion_prompt: str = Field(description="if generated: the camera + true-behaviour motion for image-to-video; else ''")
    gen_restyle: bool = Field(description="if generated: true when the start frame is a 3D Ark render that must first be made photoreal")


class Brainstorm(BaseModel):
    candidates: List[Candidate]


class Score(BaseModel):
    idx: int
    s1_frame1: int
    s2_motion: int
    s3_extreme: int
    s4_hyperreal: int
    s5_provocation: int
    s6_sound: int
    s7_text: int
    s8_unique: int
    g3_true: bool = Field(description="claim true for this species and defensible from the facts")
    g4_payoff: bool = Field(description="the rest of the video delivers it")
    surface_ok: bool = Field(description="within the surface's graphic level")
    note: str


class Judgement(BaseModel):
    scores: List[Score]


class Box(BaseModel):
    i: int = Field(description="frame index as given")
    found: bool = Field(description="the subject animal is visible in this frame")
    x0: float = Field(description="whole animal box, 0..1 of frame width (left)")
    y0: float
    x1: float
    y1: float
    hx0: float = Field(description="its head/face box, 0..1 (left)")
    hy0: float
    hx1: float
    hy1: float


class Boxes(BaseModel):
    boxes: List[Box]


class Look(BaseModel):
    subject_visible_frame1: bool
    subject_framed: bool = Field(description="frame 1: the animal's head/face is fully inside the frame (not cut off by an edge) and the animal is big (≥ a quarter of the frame height, or a deliberate extreme close-up of the face/eye)")
    species_correct: bool
    caption_readable: bool
    surface_ok: bool
    claim_true: bool
    generated_ok: bool = Field(description="if the shot is generated: right species, true behaviour, no artefacts; else true")
    note: str


# ---------------------------------------------------------------- hook log

def log_rows(days=UNIQUE_DAYS):
    if not os.path.exists(log_path()):
        return []
    cut = time.time() - days * 86400
    rows = []
    for line in open(log_path()):
        try:
            r = json.loads(line)
        except ValueError:
            continue
        if r.get("ts", 0) >= cut:
            rows.append(r)
    return rows


def log_hook(ctx, cand, scores, picked_kind, path):
    os.makedirs(os.path.dirname(log_path()), exist_ok=True)
    rec = {"ts": time.time(), "at": time.strftime("%Y-%m-%dT%H:%M:%S%z"), "day_wib": C.wib_day(), "flow": ctx.flow, "video_id": ctx.video_id,
           "species": ctx.species, "idea": cand.idea, "framing": cand.framing, "motion": cand.motion, "caption_device": cand.caption_device,
           "caption": cand.caption, "spoken": cand.spoken, "sound": cand.sound, "claim": cand.claim, "kind": picked_kind,
           "score": scores.get("avg"), "path": path}
    with open(log_path(), "a") as f:
        f.write(json.dumps(rec) + "\n")
    return rec


def _words(s):
    return {w for w in re.findall(r"[a-z0-9']+", s.lower().replace("*", "")) if len(w) > 2 or w.isdigit()}


def _jac(a, b):
    a, b = _words(a), _words(b)
    return len(a & b) / max(1, len(a | b))


def uniqueness_problems(cand, rows, video_id=None):
    out = []
    for r in rows:
        if video_id and r.get("video_id") == video_id:
            continue  # (a re-render of the same video replaces its own entry)
        if (r.get("framing"), r.get("motion"), r.get("caption_device")) == (cand.framing, cand.motion, cand.caption_device):
            out.append(f"same framing+motion+device as {r.get('video_id')} ({r.get('day_wib')})")
        if _jac(cand.caption, r.get("caption", "")) >= 0.5:
            out.append(f"caption too close to '{r.get('caption')}'")
        c0, r0 = cand.caption.lower().replace("*", "").split()[:2], r.get("caption", "").lower().replace("*", "").split()[:2]
        if c0 and c0 == r0:
            out.append(f"caption opens like '{r.get('caption')}'")
        if _jac(cand.idea, r.get("idea", "")) >= 0.6:
            out.append(f"visual idea too close to {r.get('video_id')}")
    return out


def log_digest(rows, n=40):
    return "\n".join(f"- {r.get('day_wib')} {r.get('flow')} {r.get('species')}: [{r.get('framing')}/{r.get('motion')}/{r.get('caption_device')}] "
                     f"\"{r.get('caption')}\" — {r.get('idea', '')[:110]}" for r in rows[-n:]) or "(empty: no hooks in the last 14 days)"


# ---------------------------------------------------------------- 1. brainstorm

def _source_len(s):
    if M.is_still(s.path):
        return 0.0
    return (s.t1 if s.t1 is not None else M.probe(s.path)["dur"]) - s.t0


def sheets(sources, workdir):
    out = []
    for s in sources:
        p = f"{workdir}/sheet-{re.sub(r'[^a-zA-Z0-9_-]', '_', s.id)}.jpg"
        if M.is_still(s.path):
            M.contact_sheet(s.path, 0, 0, p, n=1, cols=1, width=640, label=f"{s.id} ({s.kind}, photo)")
        else:
            t1 = s.t1 if s.t1 is not None else M.probe(s.path)["dur"]
            M.contact_sheet(s.path, s.t0, max(s.t0, t1 - 0.1), p, n=12, cols=4, width=300, label=f"{s.id} ({s.kind}) {s.t0:.1f}–{t1:.1f}s")
        out.append(p)
    return out


def _gen_ok(ctx, s=None):
    """A generated opener is on the table only when the flow allows it, the source may be generated from, and the day's
    opener budget has room for one (AC_OPENER_DAY_CAP is $0 by default: coordinator 12-12, no openers until the owner OKs)."""
    if not ctx.allow_generated or (s is not None and not s.generate_ok):
        return False
    try:
        return O.budget_left() >= 0.30
    except Exception:
        return False


def _motion_note(s):
    if M.is_still(s.path):
        return "a still photo"
    t1 = s.t1 if s.t1 is not None else M.probe(s.path)["dur"]
    prof = M.motion_profile(s.path, s.t0, t1, step=0.5)
    top = sorted(prof, key=lambda x: -x["motion"])[:4]
    return "motion peaks at " + ", ".join(f"{x['t']:.1f}s ({x['motion']:.1f})" for x in sorted(top, key=lambda x: x["t"]))


SYSTEM_BRAINSTORM = PRINCIPLES + """

You are the hook director. You get the video's real material (one contact sheet image per source, with times), what
the rest of the video shows, true facts about the species, its lesson, and the hook log of the last 14 days.
Brainstorm the requested number of DIFFERENT hook candidates for seconds 0–5. Make them genuinely different from each
other (different moments, framings, motion devices, caption devices, claims), and different from the hook log.
Rules for the fields:
- source_id/start_s must point at a real moment visible in that source's contact sheet; frame 1 is start_s.
- ramp: consecutive steps from start_s; total output time between the given min and max seconds. A speed ramp is e.g. a
  burst at 1.6× into 0.3× slow motion at the decisive instant. Keep each step inside the source.
- motion devices the renderer has: speed-ramp (your ramp), crash-zoom (zoom_start high → zoom_end low, fast), push-in
  (zoom up), freeze-burst (frame 1 frozen 0.35 s under a white flash, then it bursts into motion), impact-shake (shake at
  impact_s), slow-motion, real-speed. One source per hook (no split screens).
- focus_x/focus_y: where the subject is in the source frame at start_s; zoom_start up to 3.0 for an extreme close-up
  (mind the source resolution: past ~2.2 a small source turns soft).
- caption ≤ 6 words with exactly one *accent* word; spoken ≤ 4 words (or '').
- claim_basis must quote a given fact or name well-documented knowledge. If you can't defend it, don't propose it.
- generated: only when allowed and only from a source whose sheet shows the real animal; describe camera and motion
  that this species really does (never a behaviour it doesn't); gen_restyle true for 3D Ark frames.
"""


def brainstorm(ctx, sources, workdir, n=14, feedback=None):
    sh = sheets(sources, workdir)
    srcs = "\n".join(f"- {s.id}: {s.kind}; {s.desc}; usable {s.t0:.1f}–{(s.t0 + _source_len(s)):.1f}s; {_motion_note(s)}; "
                     + (f"DECISIVE INSTANT at {s.instant_s:.2f}s (frame 1 at most 1.5 s before it; the hook must show it); " if s.instant_s is not None else "")
                     + 
                     f"generate-from {'ok' if _gen_ok(ctx, s) else 'NO'}" for s in sources)
    user = (f"Flow: {ctx.flow} (video {ctx.video_id}). Surface: {ctx.surface}.\nSpecies: {ctx.species}\n"
            f"True facts:\n" + "\n".join(f"{i + 1}. {f}" for i, f in enumerate(ctx.facts)) +
            f"\nLesson: {ctx.lesson or '(none)'}\nWhat the rest of the video shows (the payoff must be in here):\n{ctx.story}\n"
            + (f"Flow notes: {ctx.note}\n" if ctx.note else "")
            + f"\nSources (contact sheets attached in this order):\n{srcs}\n\nHook length: {ctx.min_seconds}–{ctx.max_seconds} s. "
            f"Generated openers allowed: {'yes' if _gen_ok(ctx) else 'no'}.\n\nHook log (last 14 days; never repeat its ideas, framings, devices or captions):\n"
            f"{log_digest(log_rows())}\n\n"
            + (f"An independent judge scored the best ideas so far below the bar (pass = average ≥ 7, nothing under 4, true and paid off):\n{feedback}\n"
               f"Give {n} NEW candidates that fix exactly what the judge says (sharper frame 1, harder motion in the first half second, a "
               "provocation people will argue about that is still true, a subject big in frame). Don't resubmit those ideas.\n" if feedback else f"Give {n} candidates."))
    b = C.llm_parse(f"hook {'refine' if feedback else 'brainstorm'} {ctx.flow} {ctx.video_id}", SYSTEM_BRAINSTORM, user, Brainstorm, model="claude-sonnet-5-5",
                    max_tokens=12000, effort="medium", images=sh)
    return b.candidates


# ---------------------------------------------------------------- 2. prefilter

def check_candidate(c, ctx, by_id, rows):
    p = []
    s = by_id.get(c.source_id)
    if not s:
        return ["unknown source"]
    words = len(c.caption.replace("*", " ").split())
    if words > MAX_CAPTION_WORDS:
        p.append(f"caption {words} words")
    if c.caption.count("*") not in (0, 2):
        p.append("caption accent stars")
    if len(c.spoken.split()) > 4:
        p.append("spoken > 4 words")
    if c.generated and not _gen_ok(ctx, s):
        p.append("generated not allowed here")
    out_d = sum(st.src_seconds / max(0.05, st.speed) for st in c.ramp)
    if not c.ramp or not (ctx.min_seconds - 0.05 <= out_d <= ctx.max_seconds + 0.05):
        p.append(f"hook length {out_d:.1f} s")
    if any(not (0.15 <= st.speed <= 3.5) or st.src_seconds <= 0 for st in c.ramp):
        p.append("ramp speeds")
    if not M.is_still(s.path) and not c.generated:
        end = c.start_s + sum(st.src_seconds for st in c.ramp)
        if c.start_s < s.t0 - 0.05 or end > s.t0 + _source_len(s) + 0.05:
            p.append(f"outside source ({c.start_s:.1f}–{end:.1f})")
    if not (1.0 <= c.zoom_start <= 3.2 and 1.0 <= c.zoom_end <= 3.2):
        p.append("zoom range")
    if s.instant_s is not None and not c.generated and not M.is_still(s.path):
        end = c.start_s + sum(st.src_seconds for st in c.ramp)
        if not (c.start_s - 0.05 <= s.instant_s <= end + 0.05) or s.instant_s - c.start_s > 1.55:
            p.append(f"misses the decisive instant ({s.instant_s:.1f} s not within 1.5 s of frame 1 / inside {c.start_s:.1f}–{end:.1f})")
    p += uniqueness_problems(c, rows, ctx.video_id)
    return p


# ---------------------------------------------------------------- 3. judge

SYSTEM_JUDGE = PRINCIPLES + """

You are the hook judge: strict, independent, unimpressed. You did not write these candidates. Each candidate comes
with a mock of its frame 1 (the source frame cropped and zoomed as planned, with its caption), in the attached grid,
labelled #index. Score every candidate 0–10 on each item (S1 frame-1 stop, S2 motion from frame 1, S3 extreme or
unexpected, S4 hyper-real, S5 provocation that is true, S6 sound from frame 1, S7 text: ≤ 6 words, huge, safe area,
S8 unique against the hook log and the other candidates). A calm animal standing around is never above 4 on S3.
S2 is decided by the measured motion given for each candidate (the source's own motion in its first second; ≥ 6 is
strong, < 3 is nearly still): a still photo or a nearly still source is never above 4 on S2, a zoom alone does not
make motion. S5: a plain true fact is at most 5; 8+ only for a true verdict, challenge or myth-bust people would argue
about in the comments.
A game-looking 3D wide shot is never above 4 on S4 unless generated photoreal. Then the gates: g3_true (true for this
species and defensible from the facts; when in doubt, false), g4_payoff (the rest of the video delivers it), surface_ok.
One short note each: the biggest weakness."""


def judge(ctx, cands, sources, workdir):
    by_id = {s.id: s for s in sources}
    mocks = []
    for i, c in enumerate(cands):
        s = by_id[c.source_id]
        p = f"{workdir}/mock-{i:02d}.jpg"
        M.mock_frame(s.path, c.start_s if not M.is_still(s.path) else 0, (c.focus_x, c.focus_y), c.zoom_start, c.caption, p)
        mocks.append(p)
    g = M.grid(mocks, f"{workdir}/mocks.jpg", cols=min(5, len(mocks)))
    lines, profs = [], {}
    for i, c in enumerate(cands):
        d = c.model_dump()
        s = by_id[c.source_id]
        if M.is_still(s.path):
            d["measured_motion"] = "a still photo: only a zoom moves" + (" (generated opener planned)" if c.generated and _gen_ok(ctx, s) else "")
        else:
            if s.id not in profs:
                t1 = s.t1 if s.t1 is not None else M.probe(s.path)["dur"]
                profs[s.id] = M.motion_profile(s.path, s.t0, t1, step=0.5)
            win = [x["motion"] for x in profs[s.id] if c.start_s - 0.01 <= x["t"] <= c.start_s + 1.0] or [0.0]
            d["measured_motion"] = f"{sum(win) / len(win):.1f} in the source's first second from start_s"
        d.pop("claim_basis", None)
        lines.append(f"#{i}: " + json.dumps({k: d[k] for k in ("idea", "subject", "source_id", "framing", "motion", "measured_motion", "caption", "caption_device", "spoken", "sound", "claim", "payoff", "generated", "gen_motion_prompt")}))
    user = (f"Flow {ctx.flow}, surface {ctx.surface}. Species: {ctx.species}.\nTrue facts:\n" + "\n".join(f"- {f}" for f in ctx.facts)
            + f"\nWhat the rest of the video shows:\n{ctx.story}\n\nHook log (14 days):\n{log_digest(log_rows())}\n\nCandidates:\n" + "\n".join(lines)
            + "\n\nScore every candidate (idx = its #).")
    j = C.llm_parse(f"hook judge {ctx.flow} {ctx.video_id}", SYSTEM_JUDGE, user, Judgement, model="claude-sonnet-5-5", max_tokens=8000,
                    effort="medium", images=[g])
    return {s.idx: s for s in j.scores}, g


def summarise(s):
    vals = [s.s1_frame1, s.s2_motion, s.s3_extreme, s.s4_hyperreal, s.s5_provocation, s.s6_sound, s.s7_text, s.s8_unique]
    avg = round(sum(vals) / len(vals), 2)
    gates = s.g3_true and s.g4_payoff and s.surface_ok
    return {"avg": avg, "min": min(vals), "gates": gates, "pass": gates and avg >= 7 and min(vals) >= 4,
            "items": dict(zip(("S1", "S2", "S3", "S4", "S5", "S6", "S7", "S8"), vals)), "note": s.note}


# ---------------------------------------------------------------- 4–5. realise + render

def _bank_call(species_profile_id):
    """The species' own call (first listed) from the public sound banks: (file, start, seconds) or None."""
    if not species_profile_id or not re.fullmatch(r"[0-9a-f-]{36}", species_profile_id):
        return None
    os.makedirs(SOUND_CACHE, exist_ok=True)
    mf = f"{SOUND_CACHE}/manifest-{species_profile_id}.json"
    try:
        if not os.path.exists(mf):
            with O._req(f"{BANKS}/{species_profile_id}/manifest.json", timeout=30) as r:
                open(mf, "wb").write(r.read())
        m = json.load(open(mf))
        if m.get("kind") != "species" or not m.get("calls"):
            return None
        af = f"{SOUND_CACHE}/{species_profile_id}-{m['audio']}"
        if not os.path.exists(af):
            with O._req(f"{BANKS}/{species_profile_id}/{m['audio']}", timeout=60) as r:
                open(af, "wb").write(r.read())
        st, sec = m["calls"][0][:2]
        return af, float(st), float(sec)
    except Exception:
        return None


def _hit(file, at, vol, ln=1.2):
    """An sfx layer whose loudest moment lands 0.06 s after `at` (frame 1 must already be loud, not a slow swell)."""
    pk = M.peak_offset(file)
    frm = max(0.0, pk - 0.06)
    return {"file": file, "at": at, "from": round(frm, 3), "len": ln, "vol": vol}


def sound_layers(ctx, cand, dur, workdir):
    layers, used = [], []
    want = cand.sound
    impact_at = cand.impact_s if cand.impact_s is not None and 0 <= cand.impact_s < dur else None
    if "impact" in want or impact_at is not None:
        layers.append(_hit(f"{FX}/hit.wav", 0.0, 1.0)); used.append("impact@0")
        if impact_at and impact_at > 0.3:
            layers.append(_hit(f"{FX}/hit.wav", max(0.0, impact_at - 0.06), 0.9)); used.append(f"impact@{impact_at:.1f}")
    if "whoosh" in want:
        layers.append(_hit(f"{FX}/whoosh.wav", 0.0, 0.9, 1.0)); used.append("whoosh@0")
    if "call" in want:
        bc = _bank_call(ctx.species_profile_id)
        if bc:
            layers.append({"file": bc[0], "at": 0.05, "from": bc[1], "len": min(bc[2], dur - 0.1), "vol": 1.0}); used.append("call@0")
        elif not layers:
            layers.append(_hit(f"{FX}/whoosh.wav", 0.0, 0.9, 1.0)); used.append("whoosh@0 (no call bank)")
    spoken_s = 0.0
    if cand.spoken.strip() and ctx.speak:
        mp3 = f"{workdir}/spoken.mp3"
        try:
            ctx.speak(re.sub(r"\*", "", cand.spoken.strip()), mp3)
            spoken_s = C.probe_duration(mp3)
            src = mp3
            if spoken_s > MAX_SPOKEN_S:
                tempo = min(1.3, spoken_s / MAX_SPOKEN_S)
                src = f"{workdir}/spoken-fast.wav"
                M.run([M.FFMPEG, "-v", "error", "-y", "-i", mp3, "-af", f"atempo={tempo:.3f}", src])
                spoken_s = C.probe_duration(src)
            if spoken_s <= MAX_SPOKEN_S + 0.05:
                layers.append({"file": src, "at": 0.12, "len": spoken_s + 0.05, "vol": 1.0}); used.append("voice@0.12")
            else:
                used.append(f"voice dropped ({spoken_s:.2f}s > {MAX_SPOKEN_S}s)"); spoken_s = 0.0
        except Exception as e:
            used.append(f"voice failed: {str(e)[:80]}")
    if not layers:
        layers.append(_hit(f"{FX}/whoosh.wav", 0.0, 0.9, 1.0)); used.append("whoosh@0 (default)")
    return layers, used, spoken_s


def _src_times(plan, n=5):
    """(source time, output time) pairs across the hook's ramp."""
    pts, t, o = [], plan["start_s"], 0.0
    steps = plan["ramp"]
    for st in steps:
        pts.append((t, o))
        t += st["src_seconds"]; o += st["src_seconds"] / st["speed"]
    pts.append((t - 0.04, o))
    while len(pts) < n:  # add midpoints of the longest gaps
        k = max(range(len(pts) - 1), key=lambda i: pts[i + 1][1] - pts[i][1])
        a, b = pts[k], pts[k + 1]
        pts.insert(k + 1, ((a[0] + b[0]) / 2, (a[1] + b[1]) / 2))
    return pts


SYSTEM_TRACK = """You locate an animal in video frames for a framing robot. For each frame, give the box of the whole animal and
of its head/face as fractions of the frame (0,0 = top-left, 1,1 = bottom-right). Be precise; if the animal is not
visible, found=false (boxes 0)."""


def track(ctx, cand, src, plan, workdir):
    """Keyframes [{"o": output s, "cx","cy","hx","hy","bh","hh"} in source fractions] of the subject across the hook."""
    if M.is_still(src):
        pts = [(0.0, 0.0)]
    else:
        pts = _src_times(plan)
    frames = []
    for i, (t, _) in enumerate(pts):
        f = f"{workdir}/track-{i}.jpg"
        M.frame_at(src, t, f, 768); frames.append(f)
    user = (f"The subject: {cand.subject or ctx.species}. Frames attached in order, indices 0..{len(frames) - 1}. "
            f"(Context: {cand.idea[:200]})")
    try:
        b = C.llm_parse(f"hook track {ctx.flow} {ctx.video_id}", SYSTEM_TRACK, user, Boxes, model="claude-haiku-5-5", max_tokens=3000, images=frames)
    except Exception as e:
        C.log("hook track failed, planned focus kept:", str(e)[:160])
        return None
    keys = []
    for bx in sorted(b.boxes, key=lambda x: x.i):
        if not bx.found or not (0 <= bx.i < len(pts)):
            continue
        keys.append({"o": pts[bx.i][1], "cx": (bx.x0 + bx.x1) / 2, "cy": (bx.y0 + bx.y1) / 2, "hx": (bx.hx0 + bx.hx1) / 2, "hy": (bx.hy0 + bx.hy1) / 2,
                     "bw": abs(bx.x1 - bx.x0), "bh": abs(bx.y1 - bx.y0), "hh": abs(bx.hy1 - bx.hy0)})
    json.dump(keys, open(f"{workdir}/track.json", "w"), indent=1)
    return keys or None


def realise(ctx, cand, by_id, workdir):
    """The winner's picture source: real, or a generated opener (falls back to real). Returns (src_path, plan, kind, notes)."""
    s = by_id[cand.source_id]
    plan = {"start_s": cand.start_s, "ramp": [st.model_dump() for st in cand.ramp], "focus": [cand.focus_x, cand.focus_y],
            "zoom": [cand.zoom_start, cand.zoom_end], "caption": cand.caption, "freeze": 0.35 if cand.motion == "freeze-burst" else 0, "shake_at": cand.impact_s if cand.motion in ("impact-shake", "speed-ramp", "freeze-burst") else None}
    if not cand.generated:
        return s.path, plan, "real", []
    notes = []
    still = f"{workdir}/gen-start.jpg"
    M.frame_at(s.path, cand.start_s if not M.is_still(s.path) else 0, still)
    if cand.gen_restyle or s.kind == "ark":
        pr = O.photoreal_still(still, cand.subject or ctx.species, "Hold the exact moment: " + cand.idea, f"{workdir}/gen-still.png", f"{ctx.flow} {ctx.video_id}")
        if not pr:
            notes.append("photoreal still failed or capped: real footage used")
            return s.path, plan, "real", notes
        still = pr
    gen = O.kling_i2v(still, f"{cand.gen_motion_prompt} Photoreal wildlife footage of a {cand.subject or ctx.species}; keep its species exactly. "
                      "Natural, physically believable motion only.", f"{workdir}/gen.mp4", f"{ctx.flow} {ctx.video_id}",
                      seconds=5, idem=f"hooks-{ctx.video_id}-{abs(hash(cand.idea)) % 10**8}")
    if not gen:
        notes.append("generated opener failed or capped: real footage used")
        return s.path, plan, "real", notes
    out_d = sum(st["src_seconds"] / st["speed"] for st in plan["ramp"])
    # the generated clip is already framed: play it from 0, keeping the planned speed shape inside its 5 s
    total_src = sum(st["src_seconds"] for st in plan["ramp"])
    k = min(1.0, 4.8 / max(0.1, total_src))
    plan.update(start_s=0.0, ramp=[{"src_seconds": st["src_seconds"] * k, "speed": st["speed"] * k} for st in plan["ramp"]], focus=[0.5, 0.5],
                zoom=[min(cand.zoom_start, 1.25), min(cand.zoom_end, 1.25)])
    notes.append(f"generated opener ({O.I2V_PATH}), {out_d:.1f} s")
    return gen, plan, "generated", notes


def render_hook(ctx, cand, sources, workdir):
    """Render one candidate: {picture, audio, segment, dur, kind, sound, notes, cap_height}."""
    by_id = {s.id: s for s in sources}
    os.makedirs(workdir, exist_ok=True)
    src, plan, kind, notes = realise(ctx, cand, by_id, workdir)
    if not M.is_still(src):  # the whole ramp must fit inside the source (a late start_s used to cut the hook short)
        ln, need = M.probe(src)["dur"], sum(st["src_seconds"] for st in plan["ramp"])
        if ln and plan["start_s"] + need > ln - 0.08:
            plan["start_s"] = max(0.0, ln - need - 0.08)
            notes.append(f"start slid to {plan['start_s']:.2f} s so the ramp fits the source")
    keys = track(ctx, cand, src, plan, workdir)
    if keys:
        plan["track"] = {"keys": keys, "close": cand.framing in ("extreme-macro", "close-up")}
    dur = round(sum(st["src_seconds"] / st["speed"] for st in plan["ramp"]), 3)
    layers, used, spoken_s = sound_layers(ctx, cand, dur, workdir)   # (TTS outside the heavy slot)
    s = by_id[cand.source_id]
    has_audio = kind == "real" and not M.is_still(src) and (s.has_audio if s.has_audio is not None else M.probe(src)["audio"])
    amb = {"file": src, "from": plan["start_s"], "vol": 0.45} if has_audio and all(st["speed"] == 1 for st in plan["ramp"]) else None
    job = f"{workdir}/job.json"
    json.dump({"workdir": workdir, "src": src, "plan": plan, "layers": layers, "amb": amb}, open(job, "w"))
    cmd = ([] if os.environ.get("HOOKS_NO_HEAVY") else ["bash", C.HEAVY]) + ["nice", "-n", "10", sys.executable, os.path.join(HERE, "render_job.py"), job]
    import subprocess
    p = subprocess.run(cmd, capture_output=True, text=True)
    if p.returncode != 0:
        raise RuntimeError(f"hook render failed: {p.stderr[-800:]}")
    info = json.load(open(f"{workdir}/render.json"))
    dur = info["dur"]
    pic, aud, seg = f"{workdir}/picture.mp4", f"{workdir}/audio.wav", f"{workdir}/segment.mp4"
    return {"picture": pic, "audio": aud, "segment": seg, "dur": dur, "kind": kind, "sound": used, "spoken_s": spoken_s,
            "notes": notes, "cap_height": info.get("cap_height"), "cap_box": info.get("cap_box"), "caption_lines": info.get("lines"), "src": src, "plan": plan}


# ---------------------------------------------------------------- 6. QC

SYSTEM_LOOK = """You check the first seconds of a short vertical animal video before it is published. Be strict and literal.
Frames attached in order: t=0.0 (frame 1), t=0.5, t=1.5, and the last frame of the hook."""


def qc_hook(ctx, cand, r, look=True):
    checks = []
    add = lambda name, ok, detail: checks.append({"check": name, "ok": bool(ok), "detail": detail})
    seg = r["segment"]
    lu = M.luma(seg, 0.0)
    add("frame 1 not black", lu["ymax"] >= 60 and lu["yavg"] >= 20, f"Y max {lu['ymax']:.0f}, avg {lu['yavg']:.0f}")
    me = M.motion_energy(r["picture"], 0.0, min(1.0, r["dur"]))
    # a near miss (≥ 40 % of the bar) is a soft "motion" fail; a static picture is a hard one (not in SOFT_QC)
    add(f"motion 0–1 s ≥ {MOTION_MIN}" if me >= 0.4 * MOTION_MIN else "static picture in 0–1 s", me >= MOTION_MIN, f"{me:.1f}")
    nw = len(cand.caption.replace("*", " ").split())
    add("caption ≤ 6 words, cap height ≥ 90 px", nw <= MAX_CAPTION_WORDS and (r.get("cap_height") or 0) >= M.MIN_CAP_HEIGHT, f"{nw} words, {r.get('cap_height')} px")
    pk = M.audio_head_peak(seg, 0.3)
    add("sound in the first 0.3 s (peak ≥ −20 dBFS)", pk >= -20, f"{pk:.1f} dBFS ({', '.join(r['sound'])})")
    add("spoken line ≤ 1.5 s", r["spoken_s"] <= MAX_SPOKEN_S + 0.05, f"{r['spoken_s']:.2f} s")
    add(f"hook {ctx.min_seconds:g}–{ctx.max_seconds:g} s", ctx.min_seconds - 0.15 <= r["dur"] <= ctx.max_seconds + 0.05, f"{r['dur']:.2f} s")
    lk = None
    if look:
        fr = []
        for i, t in enumerate((0.0, 0.5, 1.5, max(0, r["dur"] - 0.1))):
            p = f"{os.path.dirname(seg)}/look-{i}.jpg"
            M.frame_at(seg, min(t, max(0, r["dur"] - 0.15)), p, 540); fr.append(p)
        user = (f"Species that must be shown: {cand.subject or ctx.species}. Surface: {ctx.surface} (social = documentary-level blood allowed, no lingering wounds/"
                f"carcass feeding; inapp = no blood at all). Caption on screen: \"{cand.caption.replace('*', '')}\". Spoken: \"{cand.spoken}\".\n"
                f"Claim: {cand.claim}\nTrue facts given:\n" + "\n".join(f"- {f}" for f in ctx.facts)
                + f"\nGenerated shot: {'yes' if r['kind'] == 'generated' else 'no'}.\nAnswer each field.")
        try:
            lk = C.llm_parse(f"hook look {ctx.flow} {ctx.video_id}", SYSTEM_LOOK, user, Look, model="claude-haiku-5-5", max_tokens=3000, images=fr)
            add("vision: subject visible at frame 1, right species", lk.subject_visible_frame1 and lk.species_correct, lk.note[:160])
            add("vision: head in frame, subject big", lk.subject_framed, "")
            add("vision: caption readable", lk.caption_readable, "")
            add("vision: surface level", lk.surface_ok, ctx.surface)
            add("true-claim check", lk.claim_true, cand.claim[:120])
            if r["kind"] == "generated":
                add("generated: right species, true behaviour, no artefacts", lk.generated_ok, "")
        except C.CapHit as e:
            add("vision check", False, f"cap: {e}")
    return all(c["ok"] for c in checks), checks


# ---------------------------------------------------------------- the whole thing

def _rank(ctx, kept, sources, workdir):
    scores, _ = judge(ctx, kept, sources, workdir)
    ranked = []
    for i, c in enumerate(kept):
        s = scores.get(i)
        sm = summarise(s) if s else {"avg": 0, "min": 0, "gates": False, "pass": False, "items": {}, "note": "not scored"}
        ranked.append({"cand": c, "score": sm})
    ranked.sort(key=lambda x: (x["score"]["gates"], x["score"]["pass"], x["score"]["avg"]), reverse=True)
    return ranked


def _filter(cands, ctx, by_id, rows):
    kept, dropped = [], []
    for c in cands:
        p = check_candidate(c, ctx, by_id, rows)
        (dropped if p else kept).append((c, p))
    return [c for c, _ in kept], [{"caption": c.caption, "problems": p} for c, p in dropped]


def plan_hook(ctx, sources, workdir, n=14, rounds=None):
    """Steps 1–3: candidates, filter, judge; when nothing passes, a refinement round (the director sees the judge's
    notes on the best three and writes sharper candidates; the judge then scores old and new together).
    Returns ranked [{cand, score}] (best first)."""
    os.makedirs(workdir, exist_ok=True)
    cached = f"{workdir}/ranked.json"
    if os.path.exists(cached) and not os.environ.get("HOOKS_REPLAN"):  # (a re-render reuses its plan: no new model calls)
        out = []
        for x in json.load(open(cached)):
            sc = x.pop("score")
            try:
                out.append({"cand": Candidate(**x), "score": sc})
            except Exception:  # (a device the renderer no longer offers)
                continue
        if out:
            return out
    rounds = rounds or int(os.environ.get("HOOKS_ROUNDS", "2"))
    if C.llm_backend() == "api" and C.LLM_DAY_CAP - C.llm_spent_today() < 0.45:
        rounds = 1  # (the paid path's day cap is shared with the scripts: one round when it runs low)
    rows = log_rows()
    by_id = {s.id: s for s in sources}
    cands = brainstorm(ctx, sources, workdir, n=n)
    kept, dropped = _filter(cands, ctx, by_id, rows)
    log = {"round1": [c.model_dump() for c in cands], "dropped": dropped}
    if not kept:
        raise RuntimeError(f"no hook candidate survived the checks: {[d['problems'] for d in dropped][:3]}")
    ranked = _rank(ctx, kept, sources, workdir)
    if rounds > 1 and not any(x["score"]["pass"] for x in ranked):
        top = ranked[:3]
        notes = "\n".join(f"- \"{x['cand'].caption}\" ({x['cand'].idea[:140]}) scored {x['score']['avg']} {x['score']['items']}: {x['score']['note']}" for x in top)
        extra = brainstorm(ctx, sources, workdir, n=max(5, n // 2), feedback=notes)
        k2, d2 = _filter(extra, ctx, by_id, rows)
        log.update(round2=[c.model_dump() for c in extra], dropped2=d2)
        if k2:
            ranked = _rank(ctx, [x["cand"] for x in ranked[:6]] + k2, sources, workdir)
    json.dump(log, open(f"{workdir}/candidates.json", "w"), indent=1)
    json.dump([{"score": x["score"], **x["cand"].model_dump()} for x in ranked], open(f"{workdir}/ranked.json", "w"), indent=1)
    return ranked


SOFT_QC = ("motion", "vision: head in frame")  # a near miss here still beats the old opening; anything else is a hard fail


def usable(checks):
    """True when every failed check is a soft one (motion just under the bar, framing): the flow may still use the hook.
    Hard fails (black frame 1, caption, sound, spoken length, species, surface, claim, generated look) never ship."""
    return all(any(c["check"].startswith(s) for s in SOFT_QC) for c in checks if not c["ok"])


def _rank_att(a):
    return (a["ok"], a["usable"], -sum(not c["ok"] for c in a["qc"]))


def make_hook(ctx, sources, workdir, n=14, tries=3, look=True):
    """The whole hook. Returns {ok, segment, picture, audio, dur, kind, cand (dict), score, qc, ranked_path, notes}.
    ok=False means no candidate passed every QC check; usable=True means only soft checks failed (see SOFT_QC) and the
    flow may still use it. The best attempt is always returned; flows use it only when hook["usable"]."""
    t0 = time.time()
    ranked = plan_hook(ctx, sources, workdir, n=n)
    best = None
    for k, x in enumerate([x for x in ranked if x["score"]["gates"]][:tries] or ranked[:1]):
        wd = f"{workdir}/try-{k}"
        r = render_hook(ctx, x["cand"], sources, wd)
        ok, checks = qc_hook(ctx, x["cand"], r, look=look)
        att = {"ok": ok, **r, "cand": x["cand"].model_dump(), "score": x["score"], "qc": checks, "try": k}
        C.log("hook", ctx.flow, ctx.video_id, f"try {k}", "PASS" if ok else "FAIL", x["cand"].caption, [c["check"] for c in checks if not c["ok"]])
        att["usable"] = usable(checks)
        if best is None or _rank_att(att) > _rank_att(best):
            best = att
        if ok:
            break
    for name in ("segment", "picture", "audio"):
        dst = f"{workdir}/hook-{name}{os.path.splitext(best[name])[1]}"
        shutil.copy(best[name], dst)
        best[name] = dst
    cand = Candidate(**best["cand"])
    log_hook(ctx, cand, best["score"], best["kind"], best["segment"])
    best.update(ranked_path=f"{workdir}/ranked.json", seconds=round(time.time() - t0, 1), backend=C.llm_backend())
    fails = [f"{c['check']}: {c['detail']}"[:200] for c in best["qc"] if not c["ok"]]
    if fails:  # (C34-VIRAL 12-12: say which check failed, not just ok:false)
        best["notes"] = list(best.get("notes") or []) + [("soft QC miss: " if best.get("usable") else "QC FAIL: ") + f for f in fails]
    json.dump({k: v for k, v in best.items() if k not in ("plan",)}, open(f"{workdir}/hook.json", "w"), indent=1, default=str)
    return best


def accept(hook):
    """The hook a flow should use: itself when usable (only soft QC misses), else None (the flow keeps its plain opening)."""
    if not hook:
        return None
    if hook.get("usable", usable(hook.get("qc", []))):
        return hook
    C.log("hook rejected (hard QC fail), plain opening kept:", [c["check"] for c in hook.get("qc", []) if not c["ok"]])
    return None


def payoff_brief(hook):
    """A short paragraph for the flow's script writer: the video opens on this hook; the script must pay it off."""
    c = hook["cand"]
    return (f"The video OPENS on this hook (0–{hook['dur']:.1f} s, already made): {c['idea']} On screen: \"{c['caption'].replace('*', '')}\""
            + (f"; spoken: \"{c['spoken']}\"" if c.get("spoken") else "") + f". Claim: {c['claim']}. The rest of the video must pay it off: {c['payoff']} "
            "Don't repeat the hook's words; continue straight from it.")


def prepend(hook, video, out, lufs=-14.0):
    """For flows that only have a finished video: the hook (its audio brought to the video's loudness target) cut straight
    into the video. Both are re-encoded once at 1080×1920 30 fps; the result is mixed to `lufs` integrated."""
    import subprocess
    seg = hook["segment"]
    tmp = out + ".hook.mp4"
    subprocess.run([M.FFMPEG, "-v", "error", "-y", "-i", seg, "-af", f"loudnorm=I={lufs}:TP=-1.5:LRA=11", "-c:v", "copy", "-c:a", "aac", "-b:a", "256k", "-ar", "48000", tmp], check=True)
    vin = M.probe(video)
    a1 = "[1:a]aresample=48000,aformat=channel_layouts=stereo[a1]" if vin["audio"] else f"anullsrc=r=48000:cl=stereo,atrim=0:{vin['dur']}[a1]"
    fc = (f"[0:v]fps={M.FPS},scale={M.W}:{M.H},setsar=1,format=yuv420p[v0];[1:v]fps={M.FPS},scale={M.W}:{M.H}:force_original_aspect_ratio=increase,"
          f"crop={M.W}:{M.H},setsar=1,format=yuv420p[v1];[0:a]aresample=48000,aformat=channel_layouts=stereo[a0];{a1};[v0][a0][v1][a1]concat=n=2:v=1:a=1[v][a]")
    cmd = ([] if os.environ.get("HOOKS_NO_HEAVY") else ["bash", C.HEAVY]) + ["nice", "-n", "10", M.FFMPEG, "-threads", "4", "-v", "error", "-y", "-i", tmp, "-i", video, "-filter_complex", fc,
           "-map", "[v]", "-map", "[a]", "-c:v", "libx264", "-preset", "medium", "-crf", "18", "-c:a", "aac", "-b:a", "192k", "-ar", "48000",
           "-map_metadata", "-1", "-movflags", "+faststart", out]
    subprocess.run(cmd, check=True)
    os.remove(tmp)
    return out
