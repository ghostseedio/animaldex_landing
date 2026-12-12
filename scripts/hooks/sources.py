"""Hook sources from other lanes' hand-offs (lane C34-HOOKS 12-12).

  from hooks.sources import viral_sources, tale_sources
  viral_sources(".../c34-viral/films/<pair>/takes*/hook-sources.json")  -> [Source] (hero takes: kill / chase / battle)
  tale_sources(".../c34-tales/for-approval/<name>/hook-sources.json")   -> [Source] (talking-face scenes)

Both carry the decisive instant (Source.instant_s): the prefilter refuses a hook whose window misses it.
"""
import json

from . import Source


def viral_sources(path):
    out = []
    for e in json.load(open(path)):
        cam = e.get("camera") or ""
        desc = e.get("desc") or f"{e.get('event', 'event')} at {e.get('instant_s')} s"
        out.append(Source(id=e["id"], path=e["path"], desc=f"{desc}; camera: {cam}" if cam and cam not in desc else desc,
                          kind="ark", instant_s=e.get("instant_s"), generate_ok=True))
    return out


def tale_sources(path, card_s=3.0):
    """One Source for the tale: its lines (who says what, when) and its face-big close shots go into the description;
    the instant is the sharpest line's start. The last card_s seconds (the lesson card) are not usable."""
    d = json.load(open(path))
    lines = {ln["k"]: ln for ln in d.get("lines", [])}
    sharp = lines.get(d.get("sharpest"))
    closes = [s for s in d.get("shots", []) if str(s.get("kind", "")).startswith(("close", "single"))]
    said = "; ".join(f"{ln['t0']:.1f}–{ln['t1']:.1f}s {ln.get('name') or ln.get('who')} ({ln.get('emotion', '')}, {ln.get('beat', '')}): \"{ln['text']}\""
                     for ln in d.get("lines", []))
    faces = ", ".join(f"{s['t0']:.1f}–{s['t1']:.1f}s {s['kind']}" for s in closes)
    desc = (f"talking-animal scene \"{d.get('title', '')}\": {d.get('premise', '')}. Lines: {said}. Face-big shots (a speaker's mouth "
            f"moves only while their line plays): {faces}. Captions are burned in.")
    dur = float(d.get("duration") or 0) or None
    return [Source(id=d["id"], path=d["mp4"], desc=desc, kind="ark", t0=0.0, t1=(dur - card_s) if dur else None,
                   instant_s=sharp["t0"] if sharp else None, generate_ok=False)]
