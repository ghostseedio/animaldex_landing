"""Species call banks: one-shot wavs in $ARK_AUDIO_BANKS/<slug>/ (not committed) and their credits in
banks/<slug>/credits.json next to this file (committed). Every clip carries its recordist, licence, source and page."""
import json, os

HERE = os.path.dirname(os.path.abspath(__file__))
CREDITS_DIR = os.path.join(HERE, "banks")
DEFAULT_ROOT = "/Users/lennybeadle/AnimalDex-work/c34-anim/audio/banks"
ALLOWED = ("CC0", "CC BY", "Public domain")  # licence families a film may use (never NC, ND or SA)


def root():
    return os.environ.get("ARK_AUDIO_BANKS", DEFAULT_ROOT)


def licence_ok(lic):
    l = (lic or "").strip()
    if any(bad in l.upper() for bad in ("NC", "ND", "SA")):
        return False
    return any(l.upper().startswith(a.upper()) for a in ALLOWED)


_cache = {}


def bank(slug):
    """{'slug', 'name', 'relative', 'clips': [...]} with only the clips whose file exists and whose licence is allowed."""
    if slug in _cache:
        return _cache[slug]
    p = os.path.join(CREDITS_DIR, slug, "credits.json")
    b = {"slug": slug, "clips": []}
    if os.path.exists(p):
        b = json.load(open(p))
        b["clips"] = [c for c in b.get("clips", []) if licence_ok(c.get("licence")) and os.path.exists(os.path.join(root(), slug, c["file"]))]
    _cache[slug] = b
    return b


def types(slug):
    return sorted({c["type"] for c in bank(slug)["clips"]})


def pick(slug, wanted_types, rng, avoid=None):
    """A clip of the first wanted type the bank has (seeded choice, not the clip in `avoid` when there is another)."""
    clips = bank(slug)["clips"]
    for t in wanted_types:
        cs = [c for c in clips if c["type"] == t]
        if cs:
            if avoid and len(cs) > 1:
                cs = [c for c in cs if c["file"] != avoid] or cs
            return cs[int(rng.integers(0, len(cs)))]
    return None


_audio = {}


def load(slug, clip):
    """The clip's samples (mono float32, 48 kHz)."""
    key = (slug, clip["file"])
    if key not in _audio:
        from scipy.io import wavfile
        import numpy as np
        sr, x = wavfile.read(os.path.join(root(), slug, clip["file"]))
        x = x.astype(np.float32) / (32768.0 if x.dtype == np.int16 else 1.0)
        if x.ndim > 1:
            x = x.mean(axis=1)
        if sr != 48000:
            n = int(len(x) * 48000 / sr)
            x = np.interp(np.linspace(0, len(x) - 1, n), np.arange(len(x)), x).astype(np.float32)
        _audio[key] = x
    return _audio[key]


def clear_cache():
    _cache.clear()
    _audio.clear()
