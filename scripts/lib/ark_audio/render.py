"""Renders a timeline to a stem: every sound layered, seeded variation, optional panning, a bus limiter, then ffmpeg
loudnorm (two-pass) to the target integrated LUFS with true peak ≤ −1 dBTP, 48 kHz stereo wav. Writes the credits of
every recording it used (and which sounds were synthesised) beside it."""
import datetime, json, os, tempfile

import numpy as np
from scipy.io import wavfile

from . import banks, ffm, species as SP, synth as S
from .timeline import validate

SR = S.SR
JITTER = {"footfall": 0.006}
FLAP_GAIN = 0.6  # a pigeon's wing beats close by sit between the feet and the blows
FOOTFALL_GAIN = 0.35  # feet sit well under the blows and calls: at −14 LUFS a gallop peaks near −9 dBFS, a catch near −2
VOICE_MAX_S = {"growl": 1.8, "snarl": 1.2, "grunt": 0.6, "squeal": 1.6, "roar": 3.0, "call": 2.5}  # a fight beat, not a whole recording
VOICE_GAIN_DB = {"roar": 0.0, "call": -1.0, "squeal": -1.0, "growl": -3.0, "snarl": -2.0, "grunt": -4.0}


class Mixer:
    def __init__(self, duration, seed):
        self.n = int((duration + 1.5) * SR)
        self.buf = np.zeros((self.n, 2), np.float64)
        self.seed = seed
        self.used = {}      # (slug, file) -> credit row
        self.synth = set()  # synthesised layer names
        self.last = {}

    def put(self, x, t, gain=1.0, pan=0.0):
        if x is None or len(x) == 0:
            return
        i = int(max(t, 0) * SR)
        if i >= self.n:
            return
        x = x[: self.n - i] * gain
        a = (pan + 1) * np.pi / 4
        self.buf[i:i + len(x), 0] += x * np.cos(a)
        self.buf[i:i + len(x), 1] += x * np.sin(a)

    def voice(self, rng, slug, kind, strength):
        """A real call from the species' bank (credited), else a synthesised growl, grunt or hiss."""
        clip = banks.pick(slug, SP.call_types(slug, kind), rng, avoid=self.last.get((slug, kind)))
        bird = SP.info(slug)["class"] == "bird"
        if clip is None and kind in SP.ANY_CLIP_KINDS:
            clip = banks.pick(slug, [t for t in banks.types(slug) if t not in SP.NONVOCAL], rng)
            if clip is None and bird and kind == "squeal":  # a bird with no call banked: a panic flutter of its wings
                clip = banks.pick(slug, sorted(SP.NONVOCAL), rng)
        g = 10 ** ((VOICE_GAIN_DB.get(kind, -2) - 9 * (1 - strength)) / 20) * 1.6
        if clip:
            self.last[(slug, kind)] = clip["file"]
            x = self.credit(slug, clip)
            mx = int(VOICE_MAX_S.get(kind, 2.5) * SR)
            if len(x) > mx:  # its loudest stretch, faded out
                c = np.concatenate([[0.0], np.cumsum(x.astype(np.float64) ** 2)])
                i0 = int(np.argmax(c[mx:] - c[:-mx]))
                x = x[i0:i0 + mx].copy()
                fo = int(0.15 * SR)
                x[-fo:] *= np.linspace(1, 0, fo)
                x[:240] *= np.linspace(0, 1, 240)
            f = rng.uniform(0.95, 1.05) * (1.04 if kind == "squeal" else 1.0)
            return S.pitch(x, f) * g
        if bird:  # a bird with nothing banked stays silent (no synthesised growl from a pigeon)
            return None
        size = SP.size01(slug)
        if SP.info(slug)["class"] == "reptile":
            self.synth.add("hiss")
            return S.hiss(rng, size, strength) * g
        if kind == "grunt":
            self.synth.add("grunt")
            return S.grunt(rng, size, strength) * g
        self.synth.add("growl")
        return S.growl(rng, size, strength) * g


    def credit(self, slug, clip):
        """A bank clip's samples, its use counted in the credits."""
        key = (slug, clip["file"])
        row = self.used.setdefault(key, {"slug": slug, "name": SP.info(slug)["name"], **clip, "uses": 0})
        row["uses"] += 1
        return banks.load(slug, clip)

    def wings(self, rng, slug, max_s):
        """A real wing clatter from the species' bank (credited), at most `max_s` s and faded out, or None."""
        clip = banks.pick(slug, sorted(SP.NONVOCAL), rng, avoid=self.last.get((slug, "wings")))
        if clip is None:
            return None
        self.last[(slug, "wings")] = clip["file"]
        x = self.credit(slug, clip)[: int(max_s * SR)].copy()
        fo = min(int(0.3 * SR), len(x) // 3)
        if fo > 0:
            x[-fo:] *= np.linspace(1, 0, fo)
        return x


def _pans(cast):
    ids = list(cast)
    if len(ids) < 2:
        return {i: 0.0 for i in ids}
    return {i: -0.3 + 0.6 * k / (len(ids) - 1) for k, i in enumerate(ids)}


def mix(tl, seed=0, pan=True):
    """The timeline's dry stereo mix (float64, before loudness) and the Mixer (its credits)."""
    validate(tl)
    m = Mixer(tl["duration"], seed)
    pans = _pans(tl["cast"]) if pan else {}
    evs = sorted(enumerate(tl.get("events", [])), key=lambda p: (p[1]["t"], p[0]))
    for idx, e in evs:
        rng = np.random.default_rng([seed, idx])
        slug = tl["cast"][e["id"]]
        info = SP.info(slug)
        size = SP.size01(slug)
        s = float(e.get("strength", 0.7))
        surface = e.get("surface") or tl.get("surface", "grass")
        t = e["t"] + rng.uniform(-1, 1) * JITTER.get(e["kind"], 0.01)
        p = float(e.get("pan", pans.get(e["id"], 0.0))) + rng.uniform(-0.05, 0.05)
        k = e["kind"]
        if k == "footfall":
            m.synth.add("footfall")
            m.put(S.footfall(rng, size, s * rng.uniform(0.85, 1.15), surface, info["feet"]), t, FOOTFALL_GAIN, p)
        elif k == "impact":
            m.synth.update(("impact", "slap", "rustle"))
            m.put(S.impact(rng, size, s), t, 1.0, p)
        elif k == "bite":
            m.synth.update(("snap", "tear"))
            m.put(S.snap(rng, s), t, 1.0, p)
            m.put(S.tear(rng, s), t + 0.03, 1.0, p)
            m.put(m.voice(rng, slug, "growl", s * 0.85), t + 0.02, 0.7, p)
        elif k in SP.CALL_KINDS:
            m.put(m.voice(rng, slug, k, s), t, 1.0, p)
        elif k == "whoosh":
            m.synth.add("whoosh")
            m.put(S.whoosh(rng, size, s), t, 1.0, p)
        elif k == "breath":
            m.synth.add("breath")
            m.put(S.breath(rng, size, s, heavy=True), t, 1.0, p)
        elif k == "bodyfall":
            m.synth.update(("bodyfall", "rustle"))
            m.put(S.bodyfall(rng, size, s, surface), t, 1.0, p)
        elif k == "wind":
            m.synth.add("wind")
            m.put(S.wind(rng, size, s, float(e.get("dur", 2.5)), cut=e.get("cut", True)), t, 1.0, p)
        elif k == "flap":
            dur = float(e.get("dur", 1.0))
            syn = S.flap(rng, size, s, dur, float(e.get("rate") or SP.wingbeat_hz(slug)), takeoff=bool(e.get("takeoff")))
            clatter = m.wings(rng, slug, min(dur + 0.3, 1.8)) if e.get("takeoff") else None
            if clatter is not None:  # the real take-off clatter, the synthesised beats coming in under its tail
                m.put(clatter, t, 0.8 * (0.6 + 0.4 * s), p)
                syn = syn * np.clip((np.arange(len(syn)) / SR - 0.8) / 0.6, 0, 1)
                if dur <= 1.0:
                    continue
            m.synth.add("flap")
            m.put(syn, t, FLAP_GAIN, p)
        elif k == "feathers":
            m.synth.add("feathers")
            m.put(S.feathers(rng, s), t, 1.0, p)
        elif k == "dust":
            m.synth.add("dust")
            m.put(S.dust(rng, size, s), t, 1.0, p)
        elif k == "skid":
            m.synth.add("skid")
            m.put(S.skid(rng, size, s, float(e.get("dur", 0.6)), surface), t, 1.0, p)
    return m.buf, m


def lufs(x):
    """Integrated loudness of a 48 kHz stereo float array (ITU-R BS.1770-4: K-weighting, 400 ms blocks, gates −70 LUFS
    and −10 LU)."""
    from scipy import signal
    y = signal.lfilter([1.53512485958697, -2.69169618940638, 1.19839281085285], [1.0, -1.69065929318241, 0.73248077421585], x, axis=0)
    y = signal.lfilter([1.0, -2.0, 1.0], [1.0, -1.99004745483398, 0.99007225036621], y, axis=0)
    blk, hop = int(0.4 * SR), int(0.1 * SR)
    if len(y) < blk:
        return -70.0
    c = np.concatenate([[0.0], np.cumsum(np.sum(y ** 2, axis=1))])
    z = (c[blk::hop][: (len(y) - blk) // hop + 1] - c[: -blk:hop][: (len(y) - blk) // hop + 1]) / blk
    l = -0.691 + 10 * np.log10(z + 1e-20)
    z1 = z[l > -70]
    if not len(z1):
        return -70.0
    rel = -0.691 + 10 * np.log10(z1.mean()) - 10
    z2 = z[(l > -70) & (l > rel)]
    return float(-0.691 + 10 * np.log10(z2.mean()))


def true_peak(x):
    """dBTP by 4x oversampling."""
    from scipy import signal
    return float(20 * np.log10(np.max(np.abs(signal.resample_poly(x, 4, 1, axis=0))) + 1e-12))


def limit(x, ceiling, release=0.08):
    """Look-ahead peak limiter (5 ms hold) with an exponential release, to the linear `ceiling`."""
    from scipy import signal
    from scipy.ndimage import maximum_filter1d
    mono = np.max(np.abs(x), axis=1)
    la = int(0.005 * SR)
    red = maximum_filter1d(1.0 - np.minimum(1.0, ceiling / np.maximum(mono, 1e-9)), size=2 * la + 1)
    a = np.exp(-1 / (release * SR))
    red = np.maximum(red, signal.lfilter([1 - a], [1, -a], red))  # instant attack, smooth release
    return x * (1.0 - red)[:, None]


def master(x, target=-14.0, tp=-1.0, margin=1.5):
    """Shaves only the peaks that would break the true-peak ceiling once the mix sits at `target` LUFS: the highest
    limiter ceiling for which (true peak − loudness) fits, found by bisection, so the blows keep as much of their lead
    over the feet as the loudness allows. Then sets the level. Returns (mix, its LUFS, its dBTP)."""
    plr = tp - margin - target
    L = lufs(x)
    if L <= -69:
        return x, L, -120.0
    if true_peak(x) - L > plr:
        hi = float(np.max(np.abs(x)))
        lo = hi * 1e-3
        best = limit(x, lo)
        for _ in range(14):
            c = (lo * hi) ** 0.5
            y = limit(x, c)
            if true_peak(y) - lufs(y) <= plr:
                lo, best = c, y
            else:
                hi = c
        x = best
    L = lufs(x)
    x = x * 10 ** ((target - L) / 20)
    return x, lufs(x), true_peak(x)


def render(tl, out, credits=None, lufs=-14.0, seed=0, pan=True, title=None):
    buf, m = mix(tl, seed, pan)
    buf = buf[: int((tl["duration"]) * SR)]
    buf, pre_lufs, pre_tp = master(buf, lufs)
    os.makedirs(os.path.dirname(os.path.abspath(out)), exist_ok=True)
    with tempfile.TemporaryDirectory(prefix="ark_audio_") as tmp:
        dry = os.path.join(tmp, "dry.wav")
        wavfile.write(dry, SR, buf.astype(np.float32))
        if not tl.get("events"):
            wavfile.write(out, SR, np.zeros((len(buf), 2), np.int16))
            stats = ({}, {})
        else:
            stats = ffm.loudnorm_two_pass(dry, out, lufs=lufs, tp=-1.0)
    doc = credits_doc(tl, m, out, title, lufs, seed, stats)
    if credits:
        json.dump(doc, open(credits, "w"), indent=1, ensure_ascii=False)
    return doc


def credits_doc(tl, m, out, title, lufs, seed, stats):
    calls = sorted(m.used.values(), key=lambda r: (r["slug"], r["file"]))
    return {"film": title or os.path.splitext(os.path.basename(out))[0], "stem": os.path.abspath(out),
            "rendered": datetime.date.today().isoformat(), "lufs_target": lufs, "seed": seed,
            "loudnorm": {"input_i": stats[0].get("input_i"), "output_i": stats[1].get("output_i"), "output_tp": stats[1].get("output_tp"),
                         "normalization_type": stats[1].get("normalization_type"),
                         "measured_i": stats[1].get("measured_i"), "measured_tp": stats[1].get("measured_tp")},
            "cast": tl["cast"], "calls": calls, "synth": sorted(m.synth),
            "synth_credit": "synthesised by AnimalDex"}
