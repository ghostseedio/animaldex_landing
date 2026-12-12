"""Synthesised body sounds (credited "synthesised by AnimalDex"): footfalls by surface and foot, body impacts, flesh
slaps, fur rustles, bites and snaps, whooshes, breath, bodyfalls, a stoop's wind roar, wing beats, feather bursts, dust
bursts and skids, and a growl and a hiss for a species with no recording.

Each function takes a numpy Generator (seeded by the renderer, so a render is deterministic), a size 0..1 (log body
mass, species.size01) and a strength 0..1, and returns mono float32 at SR. Levels are set relative to each other
(an impact near 0.8 peak, a footfall 0.1–0.4); the stem is loudness-normalised at the end.
"""
import numpy as np
from scipy import signal

SR = 48000
SURFACES = ("grass", "dirt", "sand", "snow", "mud", "water", "rock")
SFX_NAMES = {  # what each synthesised layer is, for the credits
    "footfall": "footfalls", "impact": "body impacts", "slap": "flesh slaps", "rustle": "fur rustles", "snap": "bite snaps",
    "tear": "flesh tears", "whoosh": "whooshes", "breath": "breathing", "bodyfall": "bodyfalls", "growl": "growls",
    "hiss": "hisses", "grunt": "grunts", "wind": "wind roar", "flap": "wing beats", "feathers": "feather bursts",
    "dust": "dust bursts", "skid": "skids",
}


def _n(sec):
    return max(int(sec * SR), 1)


def _sos(kind, f, order=2):
    nyq = SR / 2
    if kind == "band":
        lo, hi = max(f[0], 10) / nyq, min(f[1], nyq * 0.95) / nyq
        return signal.butter(order, [lo, max(hi, lo * 1.05)], btype="band", output="sos")
    return signal.butter(order, min(f, nyq * 0.95) / nyq, btype=kind, output="sos")


def bp(x, lo, hi, order=2):
    return signal.sosfilt(_sos("band", (lo, hi), order), x)


def lp(x, f, order=2):
    return signal.sosfilt(_sos("low", f, order), x)


def hp(x, f, order=2):
    return signal.sosfilt(_sos("high", f, order), x)


def env(n, attack, decay, curve=1.0):
    """Linear attack (s) then exponential decay (time constant `decay` s), n samples."""
    t = np.arange(n) / SR
    a = np.clip(t / max(attack, 1e-4), 0, 1)
    d = np.exp(-np.maximum(t - attack, 0) / max(decay, 1e-4))
    return (a * d) ** curve


def norm(x, peak=1.0):
    m = np.max(np.abs(x)) if len(x) else 0
    return (x * (peak / m)).astype(np.float32) if m > 0 else x.astype(np.float32)


def mix(*parts):
    n = max(len(p) for p in parts)
    out = np.zeros(n, np.float32)
    for p in parts:
        out[: len(p)] += p
    return out


def at(x, delay):
    return np.concatenate([np.zeros(_n(delay), np.float32), x]) if delay > 0 else x


def thump(rng, f0, f1, dur, decay=None):
    """A pitched body thump: a sine sweeping f0 → f1 under an exponential decay, with a little noise in its attack."""
    n = _n(dur)
    t = np.arange(n) / SR
    f = f1 + (f0 - f1) * np.exp(-t / (dur * 0.25))
    ph = 2 * np.pi * np.cumsum(f) / SR + rng.uniform(0, 2 * np.pi)
    x = np.sin(ph) * env(n, 0.002, decay or dur * 0.3)
    x += lp(rng.standard_normal(n), f0 * 3) * env(n, 0.001, 0.008) * 0.4
    return norm(x)


def grains(rng, dur, density, lo, hi, decay=0.004):
    """Sparse filtered clicks (crunch, crackle): `density` grains a second."""
    n = _n(dur)
    imp = np.zeros(n)
    k = max(int(density * dur), 1)
    imp[rng.integers(0, n, k)] = rng.uniform(0.3, 1.0, k) * rng.choice([-1, 1], k)
    g = signal.lfilter([1.0], [1.0, -np.exp(-1 / (decay * SR))], imp)
    return bp(g + rng.standard_normal(n) * 0.02, lo, hi)


# ---------------------------------------------------------------- feet

def footfall(rng, size, strength, surface="grass", feet="paw"):
    s = float(np.clip(strength, 0.05, 1.0))
    f0 = 150 - 95 * size
    thud = thump(rng, f0 * rng.uniform(0.9, 1.1), f0 * 0.55, 0.05 + 0.12 * size) * (0.5 + 0.5 * size)
    n = _n(0.25)
    if surface == "grass":
        top = bp(rng.standard_normal(n), 1500, 6500) * env(n, 0.004, 0.05) * 0.35
    elif surface == "dirt":
        top = grains(rng, 0.12, 350, 600, 3500) * env(_n(0.12), 0.002, 0.04) * 1.6
        thud *= 1.15
    elif surface == "sand":
        top = bp(rng.standard_normal(n), 900, 4500) * env(n, 0.012, 0.07) * 0.35
        thud = lp(thud, 300) * 0.8
    elif surface == "snow":
        top = grains(rng, 0.16, 1400, 1200, 6500, 0.002) * env(_n(0.16), 0.01, 0.06) * 1.8
        thud *= 0.6
    elif surface == "mud":
        m = _n(0.22)
        sweep = np.sin(2 * np.pi * np.cumsum(np.linspace(260, 900, m)) / SR)
        top = (lp(rng.standard_normal(m), 900) * 0.6 + sweep * 0.25) * env(m, 0.01, 0.06)
        thud = lp(thud, 250)
    elif surface == "water":
        m = _n(0.35)
        top = bp(rng.standard_normal(m), 400, 7000) * env(m, 0.003, 0.09) * 0.8
        for _ in range(int(2 + 4 * s)):
            b = _n(rng.uniform(0.015, 0.04))
            fb = rng.uniform(500, 1600)
            bub = np.sin(2 * np.pi * np.cumsum(np.linspace(fb, fb * 1.6, b)) / SR) * env(b, 0.001, 0.01) * 0.25
            top = mix(top, at(bub.astype(np.float32), rng.uniform(0.01, 0.15)))
        thud *= 0.4
    else:  # rock
        thud = thump(rng, f0 * 1.7, f0, 0.04 + 0.05 * size)
        top = bp(rng.standard_normal(n), 2000, 7000) * env(n, 0.0005, 0.006) * 0.6
    if feet == "hoof":
        k = _n(0.06)
        knock = np.sin(2 * np.pi * rng.uniform(550, 900) * np.arange(k) / SR) * env(k, 0.0005, 0.012) * 0.45
        click = bp(rng.standard_normal(k), 1500, 6000) * env(k, 0.0003, 0.004) * 0.6
        if surface in ("rock", "dirt"):
            knock *= 1.8
        if surface in ("sand", "mud", "snow", "water"):
            knock *= 0.3
            click *= 0.3
        top = mix(top, knock + click)
    elif feet in ("talon", "claw"):
        k = _n(0.04)
        top = mix(top * 0.5, hp(rng.standard_normal(k), 3500) * env(k, 0.001, 0.008) * 0.3)
        thud *= 0.35
    return norm(mix(thud, np.asarray(top, np.float32)), (0.12 + 0.3 * size) * (0.4 + 0.6 * s))


# ---------------------------------------------------------------- blows

def slap(rng, strength):
    n = _n(0.09)
    x = bp(rng.standard_normal(n), 700, 3800) * env(n, 0.0008, 0.018)
    y = bp(rng.standard_normal(n), 900, 3000) * env(n, 0.0008, 0.012) * 0.45
    return norm(mix(x, at(y, rng.uniform(0.012, 0.03))), 0.5 + 0.4 * strength)


def rustle(rng, dur=0.3, amount=1.0):
    n = _n(dur)
    am = np.clip(lp(rng.standard_normal(n), 35) * 6 + 0.4, 0, None)
    x = hp(rng.standard_normal(n), 2500) * am * env(n, 0.015, dur * 0.35)
    x += grains(rng, dur, 120, 3000, 9000, 0.002) * env(n, 0.01, dur * 0.3) * 0.6
    return norm(x, 0.22 * amount)


def impact(rng, size, strength):
    """A blow landing: low thump + flesh slap + fur rustle."""
    s = float(np.clip(strength, 0.1, 1.0))
    f0 = 95 - 45 * size
    low = thump(rng, f0 * rng.uniform(0.9, 1.1), f0 * 0.5, 0.16 + 0.12 * size) * (0.7 + 0.3 * s)
    return norm(mix(low, slap(rng, s), at(rustle(rng, 0.3 + 0.2 * size), 0.004)), 0.45 + 0.45 * s)


def snap(rng, strength):
    """A bite: two teeth clacks a few hundredths apart, each a click and a short ring."""
    out = []
    for k in range(2):
        n = _n(0.05)
        click = bp(rng.standard_normal(n), 2000, 8000) * env(n, 0.0002, 0.003)
        ring = np.sin(2 * np.pi * rng.uniform(2600, 3600) * np.arange(n) / SR) * env(n, 0.0005, 0.008) * 0.35
        out.append(at(norm(click + ring, 1.0 - 0.4 * k), rng.uniform(0.018, 0.035) * k))
    return norm(mix(*out), 0.5 + 0.4 * strength)


def tear(rng, strength, dur=0.22):
    n = _n(dur)
    am = np.clip(lp(rng.standard_normal(n), 60) * 5 + 0.3, 0, None)
    x = bp(rng.standard_normal(n), 450, 2600) * am * env(n, 0.01, dur * 0.4)
    return norm(x, 0.35 * strength)


def whoosh(rng, size, strength, dur=None):
    """Air moved by a lunge or a swipe: noise through a band that sweeps up then down, under a bell."""
    dur = dur or (0.22 + 0.18 * size)
    n = _n(dur)
    x = rng.standard_normal(n)
    t = np.linspace(0, 1, n)
    bell = np.sin(np.pi * t) ** 2
    lo = 250 + 300 * (1 - size)
    hi = 1600 + 2400 * (1 - size)
    # time-varying band: crossfade three fixed bands along the sweep
    bands = [(lo, lo * 2.5), (lo * 2, hi * 0.6), (hi * 0.5, hi)]
    w = [np.clip(1 - np.abs(t * 2 - c), 0, 1) for c in (0.0, 0.5, 1.0)]
    y = sum(bp(x, a, b) * wi for (a, b), wi in zip(bands, [w[0] + w[2] * 0.3, w[1] + 0.3, w[2] * 0.6 + w[0] * 0.2]))
    return norm(y * bell, 0.18 + 0.2 * strength)


def bodyfall(rng, size, strength, surface="grass"):
    """A body hitting the ground: a deep thump and its bounce, the ground's own sound, fur and debris."""
    s = float(np.clip(strength, 0.2, 1.0))
    f0 = 70 - 35 * size
    low = thump(rng, f0, f0 * 0.45, 0.35 + 0.25 * size, decay=0.12 + 0.1 * size)
    bounce = thump(rng, f0 * 1.2, f0 * 0.6, 0.2) * 0.35
    ground = footfall(rng, min(size + 0.25, 1.0), 1.0, surface, "paw") * 2.2
    debris = grains(rng, 0.45, 60, 800, 5000, 0.006) * env(_n(0.45), 0.02, 0.15) * 0.5
    return norm(mix(low, at(bounce, 0.09 + 0.05 * size), ground, at(rustle(rng, 0.45, 1.3), 0.01), at(debris, 0.03)), 0.6 + 0.35 * s)


def breath(rng, size, strength, heavy=True):
    """One breath (inhale then exhale), formants lower for a bigger body; `heavy` is panting after a run."""
    lo = 250 + 700 * (1 - size)
    hi = 1300 + 2500 * (1 - size)
    ni, ne = _n(0.22 + 0.25 * size), _n(0.2 + 0.25 * size)
    inh = bp(rng.standard_normal(ni), lo * 1.3, hi * 1.2) * np.sin(np.pi * np.linspace(0, 1, ni)) ** 1.5 * 0.55
    exh = bp(rng.standard_normal(ne), lo, hi) * env(ne, 0.03, 0.09 + 0.08 * size)
    if heavy:
        exh += bp(rng.standard_normal(ne), lo * 0.6, lo * 1.6) * env(ne, 0.02, 0.08) * 0.5
    x = mix(inh, at(exh.astype(np.float32), ni / SR + 0.03))
    return norm(x, (0.07 + 0.08 * size) * (0.5 + 0.5 * strength) * (1.4 if heavy else 1.0))


# ---------------------------------------------------------------- voices with no recording

def growl(rng, size, strength, dur=None):
    """A synthesised growl (only when a species' bank has none): a jittered glottal pulse train with a flutter, through
    two formants."""
    dur = dur or rng.uniform(0.5, 0.9)
    n = _n(dur)
    t = np.arange(n) / SR
    f0 = (95 - 45 * size) * (1 + 0.04 * np.sin(2 * np.pi * rng.uniform(3, 6) * t)) * (1 + 0.02 * lp(rng.standard_normal(n), 20))
    ph = np.cumsum(f0) / SR
    src = (ph % 1.0) ** 3 - 0.25
    flutter = 0.6 + 0.4 * np.sin(2 * np.pi * rng.uniform(22, 32) * t)
    x = (bp(src, 180, 700 - 250 * size) + 0.5 * bp(src, 900, 1800)) * flutter
    x += bp(rng.standard_normal(n), 300, 2500) * 0.25
    return norm(x * env(n, 0.06, dur * 0.6, 0.7), 0.4 + 0.4 * strength)


def hiss(rng, size, strength, dur=None):
    """A reptile's hiss: breath noise high-passed, a fast swell, a held middle and a fall."""
    dur = dur or rng.uniform(0.45, 0.8)
    n = _n(dur)
    t = np.linspace(0, 1, n)
    shape = np.clip(t / 0.08, 0, 1) * np.clip((1 - t) / 0.35, 0, 1)
    am = 0.85 + 0.15 * lp(rng.standard_normal(n), 12) * 4
    x = (bp(rng.standard_normal(n), 2200, 9500) + 0.3 * bp(rng.standard_normal(n), 900, 2200)) * shape * am
    return norm(x, 0.3 + 0.4 * strength)


def grunt(rng, size, strength):
    return growl(rng, size, strength, dur=rng.uniform(0.14, 0.26))


def pitch(x, factor):
    """Resamples x so it plays `factor` times higher (and shorter)."""
    if abs(factor - 1) < 1e-4 or len(x) < 2:
        return x
    n = max(int(len(x) / factor), 2)
    return np.interp(np.linspace(0, len(x) - 1, n), np.arange(len(x)), x).astype(np.float32)


# ---------------------------------------------------------------- flight, strikes and falls

def _unit(x):
    s = float(np.std(x))
    return x / s if s > 0 else x


def tv_band(x, lo, hi, block=256):
    """x through a band-pass whose edges move: `lo`, `hi` (Hz) per sample, the filter redesigned every `block` samples
    with its state carried across."""
    out = np.empty(len(x))
    zi = None
    for i in range(0, len(x), block):
        j = min(i + block, len(x))
        sos = _sos("band", (float(lo[i]), float(hi[i])), 2)
        if zi is None:
            zi = np.zeros((sos.shape[0], 2))
        out[i:j], zi = signal.sosfilt(sos, x[i:j], zi=zi)
    return out


def wind(rng, size, strength, dur, cut=True):
    """A stoop's wind roar: air tearing past a diving bird over `dur` s, rising in level and pitch as it gathers speed
    (a dive accelerates), buffeting, at its loudest at the end (the strike) and cut off hard there (`cut`; else it
    eases off over 0.4 s)."""
    n = _n(dur)
    u = np.linspace(0, 1, n)
    v = 0.25 + 0.75 * u ** 1.6  # speed, 0..1 (it is already fast at the tuck)
    centre = (220 + 1100 * v) * (1.15 - 0.3 * size)
    body = _unit(tv_band(rng.standard_normal(n), centre * 0.45, centre * 1.8)) * v ** 1.5
    rumble = _unit(lp(rng.standard_normal(n), 160, 4)) * v ** 2 * 0.55
    whistle = _unit(tv_band(rng.standard_normal(n), centre * 2.5, np.minimum(centre * 6, 16000))) * v ** 3 * 0.35
    gust = np.clip(1 + 0.2 * _unit(lp(rng.standard_normal(n), 7)) * (1 - 0.5 * u), 0.3, None)
    x = (body + rumble + whistle) * gust
    x *= np.clip(u * dur / 0.3, 0, 1)
    tail = _n(0.004 if cut else 0.4)
    x[-tail:] *= np.linspace(1, 0, tail)
    return norm(x, 0.35 + 0.35 * strength)


def flap(rng, size, strength, dur, rate, takeoff=False):
    """Wing beats over `dur` s at `rate` beats a second (jittered): each downstroke a soft whump of air with a feathery
    rustle on top, each upstroke a fainter swish. `takeoff`: the first beats come faster and harder, with the claps a
    pigeon's wings make as they meet over its back."""
    rate = max(rate, 1.0)
    n = _n(dur + 0.4)
    out = np.zeros(n)
    lo, hi = 110 + 280 * (1 - size), 900 + 2000 * (1 - size)
    t = 0.0 if takeoff else rng.uniform(0, 0.3 / rate)
    while t < dur:
        w = max(1 - t / 0.9, 0.0) if takeoff else 0.0
        per = 1 / (rate * (1 + 0.35 * w))
        a = (1 + 0.8 * w) * rng.uniform(0.85, 1.15)
        m = _n(per * 0.6)
        noise = rng.standard_normal(m)
        e = env(m, per * 0.12, per * 0.14)
        down = (bp(noise, lo, hi) + 0.35 * hp(rng.standard_normal(m), 2500)) * e
        up = bp(rng.standard_normal(m), lo * 1.6, hi * 1.5) * env(m, per * 0.1, per * 0.08) * 0.35
        i = int(t * SR)
        seg = mix(down.astype(np.float32), at(up.astype(np.float32), per * 0.5)) * a
        j = min(i + len(seg), n)
        out[i:j] += seg[: j - i]
        if w > 0.3:  # a wing clap at the top of the stroke
            k = _n(0.03)
            clap = bp(rng.standard_normal(k), 900, 6000) * env(k, 0.0004, 0.005) * 2.2 * w
            out[i:i + k] += clap[: max(min(k, n - i), 0)]
        t += per * rng.uniform(0.96, 1.04)
    return norm(out, 0.25 + 0.2 * strength)


def feathers(rng, strength, dur=0.55):
    """A burst of feathers at a strike: a soft breathy puff, a crackle of quills and a drifting rustle as they scatter."""
    n = _n(dur)
    puff = _unit(bp(rng.standard_normal(n), 600, 5000)) * env(n, 0.002, 0.045) * 0.8
    quills = _unit(grains(rng, dur, 900, 2500, 11000, 0.0015)) * env(n, 0.001, 0.07)
    drift = _unit(hp(rng.standard_normal(n), 3000)) * np.clip(_unit(lp(rng.standard_normal(n), 18)) * 0.6 + 0.5, 0, None) * env(n, 0.03, 0.17) * 0.45
    return norm(puff + quills + drift, 0.25 + 0.25 * strength)


def dust(rng, size, strength, dur=0.9):
    """A dry dirt burst (a trip, a body hitting dry ground): a dull whump of earth, a dense spray of grit with its hiss,
    then a patter of falling grains."""
    n = _n(dur)
    t = np.arange(n) / SR
    whump = _unit(lp(rng.standard_normal(n), 260 + 200 * (1 - size))) * env(n, 0.003, 0.05) * 0.9
    spray = _unit(grains(rng, dur, 2500, 700, 7000, 0.002)) * env(n, 0.004, 0.11)
    hiss = _unit(bp(rng.standard_normal(n), 1500, 8000)) * env(n, 0.01, 0.14) * 0.35
    patter = _unit(grains(rng, dur, 90, 1500, 6000, 0.003)) * np.clip((t - 0.06) / 0.1, 0, 1) * np.exp(-np.maximum(t - 0.16, 0) / 0.25) * 0.45
    return norm(whump + spray + hiss + patter, 0.35 + 0.35 * strength)


def skid(rng, size, strength, dur=0.6, surface="dirt"):
    """A body sliding over the ground: a grinding scrape that falls in pitch as it slows, juddering over the rough
    ground, with grit spitting off it and the dull drag of the body."""
    n = _n(dur)
    u = np.linspace(0, 1, n)
    centre = (1400 - 500 * size) * (1 - 0.45 * u)
    shape = np.clip(u * dur / 0.03, 0, 1) * (1 - u) ** 1.2
    judder = np.clip(1 + 0.6 * _unit(lp(rng.standard_normal(n), 40)), 0.2, None)
    scrape = _unit(tv_band(rng.standard_normal(n), centre * 0.4, centre * 2.2)) * judder
    grit = _unit(grains(rng, dur, 900, 900, 6000, 0.002)) * 0.7
    drag = _unit(lp(rng.standard_normal(n), 200)) * 0.5
    if surface == "grass":
        scrape, grit = _unit(hp(rng.standard_normal(n), 1500)) * judder * 0.8, grit * 0.3
    elif surface in ("sand", "snow"):
        scrape, grit = lp(scrape, 2500), grit * 0.5
    elif surface in ("mud", "water"):
        scrape, grit = lp(scrape, 900), grit * 0.15
    elif surface == "rock":
        grit = grit * 1.6
    return norm((scrape + grit + drag) * shape, 0.3 + 0.3 * strength)
