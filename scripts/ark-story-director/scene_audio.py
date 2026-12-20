#!/usr/bin/env python3
"""
STORY-DIRECTOR scene audio (owner 2026-12-19: "show me the audio first"; "slower, like a real movie scene"). From a cut and its
voiced take (tts.py timeline), the scene's TIMING: each film beat a held shot (3-6 s), the place's ambience first, a breath
between speakers, a silence (ambience only) before the turn, a beat without words held on the picture; then the end card.
Writes:
    <out>-plan.json   the beat plan the video follows (each beat's start and length, each line's start)
    <out>-dry.mp3     the voices alone, at their places in the scene
    <out>-mix.mp3     the same with the zone's real ambience and the original score (mood change at the turn)

    python3 scene_audio.py <cut.json> <voice dir> <out prefix>
"""
import json
import os
import sys

import numpy as np

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import compose as C  # noqa: E402

OPEN = 1.2          # the establishing shot's ambience before the first word
SAME = 0.35         # the same speaker going on
OTHER = 0.7         # another speaker answering
BEFORE_TURN = 1.8   # silence before the turn
TAIL = 0.7          # a beat held after its last word
MIN_BEAT = 3.0
SILENT_BEAT = 3.0
END_CARD = 3.3


def plan(cut, timeline):
    lines = timeline["lines"]
    beats = []
    t = 0.0
    prev = None
    for bi, beat in enumerate(cut["beats"]):
        start = t
        mine = [l for l in lines if l["beat"] == bi]
        # (LONGFORM-1: a beat may name how long the picture runs before its first word (`lead`) and its shortest length
        # (`hold`): a long-form chapter opens on its place, and a wordless stretch (a montage, a held look) lasts)
        at = start + (beat["lead"] if beat.get("lead") is not None else OPEN if bi == 0 else 0.3)
        if bi == cut.get("turnBeat") and bi > 0:
            at += BEFORE_TURN
        placed = []
        for l in mine:
            if "pause" in l and (placed or bi > 0):
                # (the line's own timing: a quick comeback, a beat of silence, an interruption over the end of the last)
                at += l["pause"] if placed else max(l["pause"], 0)
            elif placed:
                at += SAME if placed[-1]["speaker"] == l["speaker"] else OTHER
            placed.append({"k": l["k"], "speaker": l["speaker"], "at": round(at, 3), "seconds": round(l["t1"] - l["t0"], 3)})
            at += l["t1"] - l["t0"]
            prev = l
        end = (at + TAIL) if placed else start + (beat.get("hold") or SILENT_BEAT)
        seconds = max(end - start, beat.get("hold") or MIN_BEAT)
        beats.append({"i": bi, "start": round(start, 3), "seconds": round(seconds, 3), "lines": placed, "turn": bi == cut.get("turnBeat")})
        t = start + seconds
    end_card = cut.get("endCardSeconds", END_CARD)
    return {"beats": beats, "body": round(t, 3), "total": round(t + end_card, 3), "endCard": end_card}


def main(cut_path, voice_dir, out):
    cuts = json.load(open(cut_path))
    cut = cuts[0] if isinstance(cuts, list) else cuts
    tl = json.load(open(os.path.join(voice_dir, "timeline.json")))
    # (each line's pause from the script as it is now: a retimed scene needs no new take)
    script_lines = [ln for b in cut["beats"] for ln in b["lines"]]
    for l, sl in zip(tl["lines"], script_lines):
        if "pause" in sl:
            l["pause"] = sl["pause"]
        else:
            l.pop("pause", None)
    p = plan(cut, tl)
    json.dump(p, open(f"{out}-plan.json", "w"), indent=1)
    sr = C.SR
    voice = C.load_audio(os.path.join(voice_dir, "dialogue.wav"))
    n = int(p["total"] * sr) + sr
    dry = np.zeros(n)
    env = np.zeros(n)
    by_k = {l["k"]: l for l in tl["lines"]}
    for b in p["beats"]:
        for pl in b["lines"]:
            l = by_k[pl["k"]]
            a, z = max(0, int((l["t0"] - 0.02) * sr)), min(len(voice), int((l["t1"] + 0.05) * sr))
            seg = voice[a:z].copy()
            f = min(len(seg) // 4, int(0.012 * sr))
            if f > 0:
                seg[:f] *= np.linspace(0, 1, f)
                seg[-f:] *= np.linspace(1, 0, f)
            C.place(dry, seg, pl["at"] - 0.02)
            env[int((pl["at"] - 0.15) * sr):int((pl["at"] + pl["seconds"] + 0.2) * sr)] = 1
    dry = dry[:int(p["total"] * sr)]
    peak = max(1e-6, np.abs(dry).max())
    C.np.asarray(dry / peak * 0.9, dtype=np.float32).tofile(f"{out}-dry.f32")
    os.system(f"ffmpeg -y -v error -f f32le -ar {sr} -ac 1 -i '{out}-dry.f32' -af loudnorm=I=-16:TP=-1.5 -ac 2 -b:a 192k '{out}-dry.mp3'")
    os.remove(f"{out}-dry.f32")
    # the mix: the zone's ambience and the score under the same voices
    turn = next((b for b in p["beats"] if b["turn"]), None)
    slow_from = turn["start"] if turn else p["body"] * 0.55
    slow_to = (turn["lines"][0]["at"] if turn and turn["lines"] else slow_from + 2.0)
    cues = [b.get("cue") for b in cut["beats"]]
    if all(cues):
        # (the emotion map: one cue a beat; the end card's own)
        segs = []
        for pb in p["beats"]:
            cue = cut["beats"][pb["i"]]["cue"]
            if pb["turn"]:
                # (the silence before the turn, then the turn's own cue landing on it)
                segs.append((pb["start"], BEFORE_TURN, "silence"))
                segs.append((pb["start"] + BEFORE_TURN, pb["seconds"] - BEFORE_TURN, cue))
            else:
                segs.append((pb["start"], pb["seconds"], cue))
        if p["endCard"] > 0:
            segs.append((p["body"], p["endCard"], cut.get("endCue", "tender")))
        music = C.score_from_cues(p["total"], segs)
    else:
        music = C.score(p["total"], slow_from, slow_from, slow_to, p["body"])
    total_n = int(p["total"] * sr)
    music = np.pad(music, (0, max(0, total_n - len(music))))[:total_n]
    bed = np.zeros(total_n)
    hab = C.HABITAT.get(cut.get("zone") or "")
    if hab:
        local = os.path.join(voice_dir, "habitat.m4a")
        if not os.path.exists(local):
            import urllib.request
            open(local, "wb").write(urllib.request.urlopen(urllib.request.Request(f"{C.BANKS}/{hab}", headers={"User-Agent": "AnimalDex-ark-story-director"}), context=C.CTX, timeout=60).read())
        h = C.load_audio(local)
        h = np.tile(h, int(np.ceil(total_n / max(len(h), 1))))[:total_n]
        bed = h / max(1e-6, np.abs(h).max())
    # close sounds where the beat asks (seed crunch, heartbeat, wing rush): intimacy, not decoration
    fxbuf = np.zeros(total_n)
    for pb in p["beats"]:
        for k, kind in enumerate(cut["beats"][pb["i"]].get("sfx") or []):
            # (a bed sound (rain, a rushing current) runs the whole beat; a one-off, at most 3 s)
            clip = C.fx(kind, pb["seconds"] if kind in C.BEDS else min(pb["seconds"], 3.0), seed=pb["i"] * 7 + k)
            if clip is not None and len(clip):
                C.place(fxbuf, clip / max(1e-6, np.abs(clip).max()), pb["start"] + 0.3 + k * 0.4, {"seeds": 0.35, "heartbeat": 0.45, "wingbeats": 0.4, "splash": 0.3, "wind": 0.15, "hiss": 0.2, "rain": 0.3, "rush": 0.35}.get(kind, 0.2))
    duck = 1 - 0.55 * C.lowpass(env[:total_n], 6)
    mix = dry / peak * 0.9 + music * 0.55 * duck + bed * 0.22 * (1 - 0.3 * C.lowpass(env[:total_n], 6)) + fxbuf * (1 - 0.4 * C.lowpass(env[:total_n], 6))
    mix = mix / max(1e-6, np.abs(mix).max()) * 0.9
    mix.astype(np.float32).tofile(f"{out}-mix.f32")
    os.system(f"ffmpeg -y -v error -f f32le -ar {sr} -ac 1 -i '{out}-mix.f32' -af loudnorm=I=-16:TP=-1.5 -ac 2 -b:a 192k '{out}-mix.mp3'")
    os.remove(f"{out}-mix.f32")
    print(json.dumps({"dry": f"{out}-dry.mp3", "mix": f"{out}-mix.mp3", "seconds": p["total"], "beats": len(p["beats"])}))


if __name__ == "__main__":
    main(sys.argv[1], sys.argv[2], sys.argv[3])
