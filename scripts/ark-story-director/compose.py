#!/usr/bin/env python3
"""
STORY-DIRECTOR edit (render.mjs step 5). From a render folder (cut.json, shots.json, shots/*.mp4, voice/, kit.json) to the
finished vertical film `story.mp4` + `story.jpg`:

  picture   hard cuts on every change of speaker; the turn's shot slowed (filmed at half length, blended frames) with a
            two-frame flash into it; a light grade (contrast, a cool shadow, a vignette); the hook's words in the first
            second; word-by-word captions in the speaker's
            colour with its kind's name; tiny markers ("TURNED AWAY: 31 TIMES") on the beats the cut marks; the end card
            (<= 3.2 s): the motto, the lesson owner's kind and stored lesson, the story's lesson line
  sound     the acted take, line by line on its shots; an ORIGINAL score synthesised here (a tense pulse before the turn, a
            near-silence with a heartbeat at the turn, a rousing major ostinato after, a resolve under the end card); the
            zone's real soundscape and the cast's real calls (sound.mjs banks); synthesised splashes, wind and wingbeats only
            where the cut asks; -16 LUFS, true peak -1.5 dB, AAC 48 kHz

No words over the picture but the cut's; no man-made sound; no music from anyone else (owner rule: original music, no lyrics).

    python3 compose.py <render dir>
"""
import json
import math
import os
import shutil
import ssl
import subprocess
import sys
import urllib.request

import numpy as np
from PIL import Image, ImageDraw, ImageFilter, ImageFont

FPS = 30
SR = 48000
W, H = 1080, 1920
END_CARD = 3.2
FONT = os.path.join(os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__)))), "public/video-fonts/Anton-Regular.ttf")  # owner 12-22: font pair C (Anton titles, Montserrat captions)
MONO = "/System/Library/Fonts/Menlo.ttc"
CTX = ssl.create_default_context(cafile="/etc/ssl/cert.pem") if os.path.exists("/etc/ssl/cert.pem") else ssl.create_default_context()
BANKS = "https://wwhsdzpczekgdlobwaej.supabase.co/storage/v1/object/public/animal-chat-sounds/v1"
HABITAT = {"river_lake": "habitat/river/sprite-6be9222a.m4a", "wetland": "habitat/pond/sprite-b8de66d4.m4a", "grassland": "habitat/grassland/sprite-5cea18c0.m4a",
           "woodland": "habitat/forest-floor/sprite-d04bdf6a.m4a", "rainforest": "habitat/rainforest/sprite-124204c6.m4a", "desert": "habitat/desert/sprite-5e750224.m4a",
           "mountains": "habitat/grassland/sprite-5cea18c0.m4a", "polar": "habitat/snow-ice/sprite-e229331d.m4a", "seashore": "habitat/shore/sprite-9f77a0de.m4a",
           "farm_garden": "habitat/grassland/sprite-5cea18c0.m4a"}
ROLE_COLOURS = {"foe": (255, 128, 96), "lead": (255, 214, 102), "ally": (140, 220, 255), "extra": (200, 255, 170)}
ALLY2 = (190, 255, 160)


def run(cmd):
    subprocess.run(cmd, check=True)


def font(size, path=FONT):
    return ImageFont.truetype(path, size)


def load_audio(path, mono=True):
    raw = subprocess.run(["ffmpeg", "-v", "error", "-i", path, "-f", "f32le", "-ac", "1" if mono else "2", "-ar", str(SR), "-"], capture_output=True, check=True).stdout
    return np.frombuffer(raw, dtype=np.float32).copy()


# ------------------------------------------------------------------ the score (original, synthesised)

def note_hz(semitones_from_a4):
    return 440.0 * 2 ** (semitones_from_a4 / 12)


def env_adsr(n, a, d, s, r):
    e = np.ones(n) * s
    na, nd, nr = int(a * SR), int(d * SR), int(r * SR)
    na = min(na, n)
    e[:na] = np.linspace(0, 1, na, endpoint=False)
    nd = min(nd, n - na)
    e[na:na + nd] = np.linspace(1, s, nd, endpoint=False)
    if nr > 0 and nr < n:
        e[-nr:] *= np.linspace(1, 0, nr)
    return e


def pad(freqs, seconds, bright=0.3, seed=0):
    """A soft string-like pad: detuned saws, gently filtered (a running average), slow attack."""
    n = int(seconds * SR)
    t = np.arange(n) / SR
    rng = np.random.default_rng(seed)
    out = np.zeros(n)
    for f in freqs:
        for det in (-0.12, 0.0, 0.11):
            ph = rng.random()
            fr = f * 2 ** (det / 12)
            saw = 2 * ((t * fr + ph) % 1) - 1
            out += saw
    k = max(2, int(SR / (800 + 3000 * bright)))
    out = np.convolve(out, np.ones(k) / k, mode="same")
    return out / max(1, len(freqs) * 3) * env_adsr(n, min(1.2, seconds / 3), 0.5, 0.85, min(1.0, seconds / 3))


def pluck(f, seconds=0.35, bright=1.0):
    n = int(seconds * SR)
    t = np.arange(n) / SR
    tone = np.sin(2 * np.pi * f * t) + 0.35 * np.sin(4 * np.pi * f * t) * bright + 0.12 * np.sin(6 * np.pi * f * t) * bright
    return tone * np.exp(-t * 9)


def drum(seconds=0.5, f0=110, f1=45, decay=7.0):
    n = int(seconds * SR)
    t = np.arange(n) / SR
    f = f1 + (f0 - f1) * np.exp(-t * 18)
    ph = 2 * np.pi * np.cumsum(f) / SR
    return np.sin(ph) * np.exp(-t * decay)


def heartbeat():
    lub = drum(0.25, 70, 40, 16)
    dub = drum(0.22, 62, 38, 18) * 0.7
    out = np.zeros(int(0.9 * SR))
    out[:len(lub)] += lub
    s = int(0.28 * SR)
    out[s:s + len(dub)] += dub
    return out


def noise(seconds, seed=1):
    return np.random.default_rng(seed).standard_normal(int(seconds * SR))


def lowpass(x, cutoff):
    k = max(2, int(SR / max(cutoff, 50)))
    return np.convolve(x, np.ones(k) / k, mode="same")


def place(buf, clip, at, gain=1.0):
    i = int(at * SR)
    if i >= len(buf) or i + len(clip) <= 0:
        return
    if i < 0:
        clip, i = clip[-i:], 0
    j = min(len(buf), i + len(clip))
    buf[i:j] += clip[:j - i] * gain


def score(total, turn_at, slow_from, slow_to, end_at):
    """Tense pulse (D minor, 92 bpm) to the turn, near-silence + heartbeat through the slow shot, then a rousing major
    ostinato (D - G - A - D, 112 bpm), and a resolve under the end card."""
    buf = np.zeros(int((total + 0.5) * SR))
    # before the turn: a low drone on D and A, a pulse on the beat, a high shimmer
    pre = max(0.5, slow_from)
    d2, a2 = note_hz(-31), note_hz(-24)
    place(buf, pad([d2, a2, note_hz(-19)], pre + 0.6, bright=0.15, seed=1), 0, 0.22)
    beat = 60 / 92
    t = 0.0
    k = 0
    while t < pre - 0.1:
        place(buf, drum(0.45, 90, 42, 8), t, 0.38 if k % 4 == 0 else 0.2)
        if k % 2 == 1:
            place(buf, pluck(note_hz(-7 if k % 8 < 4 else -9), 0.3, 0.4), t, 0.05)
        t += beat
        k += 1
    # the riser into the turn and its hit
    rise = 1.3
    r = noise(rise, 3) * np.linspace(0, 1, int(rise * SR)) ** 2
    place(buf, lowpass(r, 2500), max(0, slow_from - rise), 0.16)
    place(buf, drum(1.4, 70, 30, 2.5), slow_from, 0.6)
    # the slow shot: heartbeat, a thin high note
    hb = 0.0
    while slow_from + hb < slow_to - 0.2:
        place(buf, heartbeat(), slow_from + 0.25 + hb, 0.55)
        hb += 0.86
    place(buf, pad([note_hz(5)], slow_to - slow_from + 0.4, bright=0.1, seed=4), slow_from, 0.05)
    # after the turn: rousing, major, rising
    beat = 60 / 112
    chords = [[-31, -27, -24], [-26, -22, -19], [-24, -20, -17], [-31, -27, -24]]  # D, G, A, D (A4 = 0)
    bar = beat * 4
    t = slow_to
    i = 0
    while t < end_at - 0.05:
        ch = chords[i % 4]
        seg = min(bar, end_at - t)
        place(buf, pad([note_hz(c) for c in ch] + [note_hz(ch[0] + 12)], seg + 0.4, bright=0.35 + 0.1 * min(i, 4), seed=10 + i), t, 0.2)
        for s in range(8):
            at = t + s * beat / 2
            if at >= end_at:
                break
            place(buf, pluck(note_hz(ch[[0, 1, 2, 1][s % 4]] + 24), 0.28, 1.0), at, 0.07)
            if s % 2 == 0:
                place(buf, drum(0.35, 120, 50, 10), at, 0.22 if s % 4 == 0 else 0.12)
        t += bar
        i += 1
    # the end card: the home chord, held, and a soft bell
    place(buf, pad([note_hz(c) for c in (-31, -27, -24, -19)], total - end_at + 0.5, bright=0.4, seed=40), end_at, 0.24)
    place(buf, pluck(note_hz(5), 2.0, 0.6), end_at + 0.1, 0.12)
    return buf[:int(total * SR)]


# ------------------------------------------------------------------ the score by feeling (owner 12-19: "the viewer needs to
# really feel a certain type of way"): one cue per beat, from its place on the emotion map; silence where dread or awe lands.
CUES = ("playful", "sneaky", "uneasy", "dread", "low", "silence", "awe", "warm", "tender")


def cue_audio(cue, seconds, seed=0):
    n = int(seconds * SR)
    out = np.zeros(n)
    if n <= 0 or cue == "silence":
        return out
    D, F, A, G, Bb, C5 = -31, -28, -24, -26, -23, -21  # D3 F3 A3 G3 Bb3 C4 (A4 = 0)
    if cue == "playful":  # light major plucks, bouncing
        notes = [D + 12, A + 12, D + 24, A + 12, F + 13, A + 12]
        for i, t in enumerate(np.arange(0, seconds, 60 / 132 / 2)):
            place(out, pluck(note_hz(notes[i % len(notes)]), 0.25, 0.9) * (0.9 if i % 4 == 0 else 0.6), t, 0.08)
        place(out, pad([note_hz(D), note_hz(D + 16)], seconds, 0.2, seed), 0, 0.06)
    elif cue == "sneaky":  # low minor plucks, tiptoeing
        notes = [D, F, A, Bb, A, F]
        for i, t in enumerate(np.arange(0, seconds, 60 / 96)):
            place(out, pluck(note_hz(notes[i % len(notes)]), 0.35, 0.5), t, 0.1)
    elif cue == "uneasy":  # thin, high, slightly sour
        place(out, pad([note_hz(A + 24), note_hz(Bb + 24)], seconds, 0.15, seed), 0, 0.07)
    elif cue == "dread":  # almost nothing: a low drone and the heartbeat
        place(out, pad([note_hz(D - 12)], seconds, 0.05, seed), 0, 0.12)
        for t in np.arange(0.3, seconds - 0.5, 0.95):
            place(out, heartbeat(), t, 0.5)
    elif cue == "low":  # a slow minor fall: the low point
        place(out, pad([note_hz(D), note_hz(F), note_hz(A)], seconds / 2 + 0.3, 0.2, seed), 0, 0.16)
        place(out, pad([note_hz(Bb - 12), note_hz(D), note_hz(F)], seconds / 2 + 0.3, 0.2, seed + 1), seconds / 2, 0.16)
    elif cue == "awe":  # the hit, then a wide rising chord
        place(out, drum(1.6, 70, 28, 2.2), 0, 0.7)
        rise = pad([note_hz(D), note_hz(A), note_hz(D + 12), note_hz(D + 16)], seconds, 0.45, seed)
        place(out, rise * np.linspace(0.2, 1, len(rise)), 0.15, 0.2)
    elif cue == "warm":  # major, slow, gentle plucks
        chords = [[D, D + 4, A], [G, G + 4, G + 7], [A, A + 4, A + 7], [D, D + 4, A]]
        seg = seconds / 4
        for i, ch in enumerate(chords):
            place(out, pad([note_hz(c) for c in ch], seg + 0.5, 0.3, seed + i), i * seg, 0.15)
            for k in range(3):
                place(out, pluck(note_hz(ch[k] + 24), 0.6, 0.5), i * seg + k * seg / 3, 0.05)
    elif cue == "tender":  # a soft pad and a few bell notes, slow
        place(out, pad([note_hz(D), note_hz(D + 4), note_hz(A), note_hz(D + 11)], seconds, 0.25, seed), 0, 0.14)
        for i, t in enumerate(np.arange(0.4, seconds, 1.6)):
            place(out, pluck(note_hz([D + 28, A + 24, D + 24][i % 3]), 1.8, 0.4), t, 0.06)
    # (each cue eases in and out: the feeling changes, the music never jumps)
    f = min(int(0.35 * SR), n // 3)
    if f > 0:
        out[:f] *= np.linspace(0, 1, f)
        out[-f:] *= np.linspace(1, 0, f)
    return out


def score_from_cues(total, segments):
    """segments: [(start s, seconds, cue)] -> the score; each cue overlaps the next by 0.3 s."""
    buf = np.zeros(int((total + 1) * SR))
    for i, (start, seconds, cue) in enumerate(segments):
        place(buf, cue_audio(cue, seconds + 0.3, seed=10 + i), start, 1.0)
    return buf[:int(total * SR)]


def seed_crunch(seed=3):
    rng = np.random.default_rng(seed)
    out = np.zeros(int(0.5 * SR))
    for t in rng.uniform(0, 0.4, 6):
        clip = noise(0.02, int(t * 1000)) * np.exp(-np.arange(int(0.02 * SR)) / SR * 220)
        place(out, clip - lowpass(clip, 2500), t, 0.8)
    return out


BEDS = ("rain", "rush")


def fx(kind, seconds=1.0, seed=5):
    # LONGFORM-1 (the flood chapter): rain on the water (a soft high hiss with drops) and a rushing current (a low roar
    # that swells): bed sounds that run the beat's length
    if kind == "rain":
        x = noise(seconds, seed)
        hiss = (x - lowpass(x, 4000)) * 0.5 + lowpass(x - lowpass(x, 900), 2500) * 0.6
        drops = np.zeros(len(x))
        rng = np.random.default_rng(seed + 1)
        for t in rng.uniform(0, max(seconds - 0.05, 0.01), int(seconds * 14)):
            d = noise(0.03, int(t * 997) % 10000) * np.exp(-np.arange(int(0.03 * SR)) / SR * 160)
            place(drops, d - lowpass(d, 1500), t, 0.6)
        return (hiss + drops) * env_adsr(len(x), min(1.5, seconds / 4), 0.1, 1.0, min(1.5, seconds / 4))
    if kind == "rush":
        x = lowpass(noise(seconds, seed), 450)
        swell = 0.7 + 0.3 * np.sin(np.linspace(0, seconds * 0.9, len(x)))
        return x * swell * env_adsr(len(x), min(2.0, seconds / 4), 0.1, 1.0, min(2.0, seconds / 4))
    if kind == "seeds":
        return seed_crunch(seed)
    if kind == "heartbeat":
        return heartbeat()
    if kind == "splash":
        x = noise(0.7, seed) * np.exp(-np.arange(int(0.7 * SR)) / SR * 6)
        return lowpass(x, 1800) * 0.9
    if kind == "wind":
        x = noise(seconds, seed)
        return lowpass(x, 300) * (0.6 + 0.4 * np.sin(np.linspace(0, 3, len(x))))
    if kind == "wingbeats":
        n = int(1.2 * SR)
        x = lowpass(noise(1.2, seed), 600)
        flap = (np.sin(2 * np.pi * 5.5 * np.arange(n) / SR) > 0.6).astype(float)
        return x * lowpass(flap, 40) * np.exp(-np.arange(n) / SR * 1.5)
    if kind == "hiss":
        x = noise(0.9, seed)
        return (x - lowpass(x, 3000)) * env_adsr(len(x), 0.1, 0.2, 0.6, 0.4) * 0.5
    return None


# ------------------------------------------------------------------ text

def text_w(d, s, f):
    return d.textlength(s, font=f)


def wrap(d, words, f, max_w):
    rows, cur = [], []
    for w in words:
        trial = " ".join([x[0] for x in cur] + [w[0]])
        if cur and text_w(d, trial, f) > max_w:
            rows.append(cur)
            cur = []
        cur.append(w)
    if cur:
        rows.append(cur)
    return rows


def draw_words(d, rows, f, y, colour, stroke=7, line_h=None):
    line_h = line_h or int(f.size * 1.18)
    for r_i, row in enumerate(rows):
        total = text_w(d, " ".join(w[0] for w in row), f)
        x = (W - total) / 2
        for w, hot in row:
            c = colour if hot else (255, 255, 255)
            d.text((x, y + r_i * line_h), w, font=f, fill=c, stroke_width=stroke, stroke_fill=(0, 0, 0))
            x += text_w(d, w + " ", f)


def centred(d, s, f, y, fill, stroke=6):
    d.text(((W - text_w(d, s, f)) / 2, y), s, font=f, fill=fill, stroke_width=stroke, stroke_fill=(0, 0, 0))


def wrapped_centred(d, s, f, y, fill, max_w=900, stroke=5):
    rows = wrap(d, [(w, False) for w in s.split()], f, max_w)
    for i, row in enumerate(rows):
        centred(d, " ".join(w for w, _ in row), f, y + i * int(f.size * 1.22), fill, stroke)
    return y + len(rows) * int(f.size * 1.22)


# ------------------------------------------------------------------ captions (owner 12-19: fewer words, one word at a time)
EMPHATIC = {"mine", "all", "him", "big", "eats", "everybody", "nobody", "wrong", "seeds", "birds", "never", "always", "everything",
            "nothing", "alone", "home", "help", "run", "stop", "no", "yes", "love", "fair", "thanks", "neighbour", "neighbor"}
BREAK_BEFORE = {"and", "but", "so", "or", "because", "then", "when", "if", "you", "i'm", "that's", "the"}
CAP_FONT = os.path.join(os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__)))), "public/video-fonts/Montserrat-ExtraBold.ttf")
CAP_HEAVY = os.path.join(os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__)))), "public/video-fonts/Montserrat-Black.ttf")


def bare(w):
    return w.strip(".,!?;:\"'()[]…-—").lower()


def emphatic(w):
    b = bare(w)
    letters = [c for c in w if c.isalpha()]
    return (len(letters) >= 2 and all(c.isupper() for c in letters)) or w.rstrip().endswith("!") or b in EMPHATIC


def caption_chunks(words, who, max_words=4):
    """1-4 words a caption, broken at the phrase's own boundaries (after a comma, a stop, a pause; before a conjunction)."""
    chunks, cur = [], []
    for i, w in enumerate(words):
        if cur and (len(cur) >= max_words or (bare(w["w"]) in BREAK_BEFORE and len(cur) >= 2)):
            chunks.append(cur)
            cur = []
        cur.append(w)
        if w["w"].rstrip().endswith((".", ",", "!", "?", "…", "-", "—", ";", ":")) or (i + 1 < len(words) and words[i + 1]["t0"] - w["t1"] > 0.35):
            chunks.append(cur)
            cur = []
    if cur:
        chunks.append(cur)
    out = []
    for j, c in enumerate(chunks):
        nxt = chunks[j + 1][0]["t0"] if j + 1 < len(chunks) else c[-1]["t1"] + 0.3
        out.append({"who": who, "t0": c[0]["t0"] - 0.04, "t1": min(nxt, c[-1]["t1"] + 0.6), "words": c})
    return out


CAP = {"base": 76, "maxw": 860, "name": 34}


def set_aspect(aspect):
    """LONGFORM-1: a 16:9 film (1920x1080): the captions in the lower third, a little smaller, wider rows."""
    global W, H
    if aspect == "16:9":
        W, H = 1920, 1080
        CAP.update(base=58, maxw=1400, name=28)


def draw_caption(img, chunk, t, colour, name, y_mid):
    """The chunk centred in the lower middle: the word being said pops (the speaker's colour, ~115-125% with a quick ease,
    an emphatic word heavier and bigger), the rest white and a little dimmed; a strong outline and a soft shadow; at most
    two short lines; the speaker's name small above."""
    base = CAP["base"]
    f_reg, f_hot, f_emph = font(base, CAP_FONT), font(int(base * 1.16), CAP_FONT), font(int(base * 1.3), CAP_HEAVY)
    probe = ImageDraw.Draw(img)
    words = chunk["words"]
    space = text_w(probe, " ", f_reg)
    widths = [text_w(probe, w["w"], f_reg) for w in words]
    rows, cur, cur_w = [], [], 0
    for i, wd in enumerate(widths):
        if cur and cur_w + space + wd > CAP["maxw"]:
            rows.append(cur)
            cur, cur_w = [], 0
        cur_w = cur_w + (space if cur else 0) + wd
        cur.append(i)
    rows.append(cur)
    rows = rows[:2]
    line_h = int(base * 1.32)
    top = y_mid - (len(rows) * line_h) // 2
    shadow = Image.new("RGBA", img.size, (0, 0, 0, 0))
    sd = ImageDraw.Draw(shadow)
    layer = Image.new("RGBA", img.size, (0, 0, 0, 0))
    ld = ImageDraw.Draw(layer)
    if name:
        nf = font(CAP["name"])
        nw = text_w(ld, name, nf)
        ny = top - int(CAP["name"] * 1.7)
        sd.text(((W - nw) / 2 + 3, ny + 4), name, font=nf, fill=(0, 0, 0, 150))
        ld.text(((W - nw) / 2, ny), name, font=nf, fill=colour + (255,), stroke_width=4, stroke_fill=(0, 0, 0, 255))
    for r, row in enumerate(rows):
        # (each word in its own font now: the one being said bigger; laid out on its real width, so nothing overlaps)
        styled = []
        for i in row:
            w = words[i]
            now = w["t0"] <= t < max(w["t1"], w["t0"] + 0.12)
            said = t >= w["t1"]
            emph = emphatic(w["w"])
            if now:
                k = min(1.0, (t - w["t0"]) / 0.09)
                k = k * k * (3 - 2 * k)
                scale = 1.3 if emph else 1.16
                f = font(int(base * (1 + (scale - 1) * k)), CAP_HEAVY if emph else CAP_FONT)
                fill = colour + (255,)
            else:
                f = f_reg
                fill = (235, 235, 235, 255) if said else (205, 205, 205, 235)
            styled.append((w["w"], f, fill, now, text_w(ld, w["w"], f)))
        gap = space * 1.05
        total = sum(x[4] for x in styled) + gap * (len(styled) - 1)
        x = (W - total) / 2
        y = top + r * line_h
        for word, f, fill, now, ww in styled:
            yy = y + (base - f.size) * 0.55
            sd.text((x + 4, yy + 6), word, font=f, fill=(0, 0, 0, 170))
            ld.text((x, yy), word, font=f, fill=fill, stroke_width=8 if now else 7, stroke_fill=(0, 0, 0, 255))
            x += ww + gap
    out = Image.alpha_composite(img.convert("RGBA"), shadow.filter(ImageFilter.GaussianBlur(6)))
    return Image.alpha_composite(out, layer).convert("RGB")


def chapter_card(img, chapter, t, until):
    """LONGFORM-1: the chapter's title over its opening shot, lower left: CHAPTER N small, its name large; eased in and out."""
    a = min(1.0, max(0.0, (t - 0.8) / 0.7)) * min(1.0, max(0.0, (until - t) / 0.8))
    if a <= 0:
        return img
    layer = Image.new("RGBA", img.size, (0, 0, 0, 0))
    d = ImageDraw.Draw(layer)
    grad = Image.new("L", (1, H), 0)
    for y in range(H):
        grad.putpixel((0, y), int(150 * a * max(0, (y - H * 0.55) / (H * 0.45)) ** 1.4))
    shade = Image.new("RGBA", img.size, (4, 8, 14, 0))
    shade.putalpha(grad.resize(img.size))
    x0, y0 = int(W * 0.06), int(H * 0.76)
    small, big = font(int(H * 0.03)), font(int(H * 0.07))
    d.text((x0, y0), f"CHAPTER {chapter['n']}", font=small, fill=(255, 214, 102, int(255 * a)), stroke_width=3, stroke_fill=(0, 0, 0, int(200 * a)))
    d.text((x0, y0 + int(H * 0.045)), chapter["title"], font=big, fill=(255, 255, 255, int(255 * a)), stroke_width=4, stroke_fill=(0, 0, 0, int(200 * a)))
    out = Image.alpha_composite(img.convert("RGBA"), shade)
    return Image.alpha_composite(out, layer).convert("RGB")


def end_overlay(img, end, disclosure, u):
    """LONGFORM-1: the end card over the film's last, wide shot (u 0..1 through it): darkened, the motto, the lesson owner's
    kind and lesson, the story's echo line, the honest label; each line eased in after the last."""
    dark = Image.new("RGB", img.size, (6, 10, 18))
    img = Image.blend(img, dark, 0.55 * min(1.0, u * 8))
    d = ImageDraw.Draw(img)
    def fade(k):
        return min(1.0, max(0.0, (u * 20 - k * 1.2) / 1.0))
    rows = [(end["motto"], font(int(H * 0.075)), (255, 255, 255), 0),
            (f"{end['species'].upper()}  |  {end['lessonName'].upper()}", font(int(H * 0.04)), (255, 214, 102), 1),
            (f"\u201c{end['lessonMotto']}\u201d", font(int(H * 0.042)), (235, 235, 235), 1.5),
            (end["lessonLine"], font(int(H * 0.055)), (240, 240, 240), 3)]
    y = int(H * 0.26)
    for text, f, colour, k in rows:
        a = fade(k)
        if a > 0:
            c = tuple(int(v * a + 10 * (1 - a)) for v in colour)
            centred(d, text, f, y, c, 5)
        y += int(f.size * 1.6)
    a = fade(4.5)
    if a > 0:
        centred(d, disclosure, font(int(H * 0.026)), int(H * 0.80), tuple(int(225 * a) for _ in range(3)), 3)
        centred(d, "AnimalDex", font(int(H * 0.04)), int(H * 0.86), tuple(int(255 * a) for _ in range(3)), 3)
    return img


def main(rd):
    cut = json.load(open(f"{rd}/cut.json"))
    set_aspect(cut.get("aspect", "9:16"))
    plan = json.load(open(f"{rd}/shots.json"))
    shots = plan["shots"]
    tl = json.load(open(f"{rd}/voice/timeline.json"))
    kit = json.load(open(f"{rd}/kit.json")) if os.path.exists(f"{rd}/kit.json") else {"calls": {}}
    cast = {c["key"]: c for c in cut["cast"]}
    allies = [c["key"] for c in cut["cast"] if c["role"] == "ally"]
    colour = {k: tuple(c["colour"]) if c.get("colour") else (ALLY2 if c["role"] == "ally" and allies.index(k) == 1 else ROLE_COLOURS.get(c["role"], (255, 255, 255))) for k, c in cast.items()}
    work = f"{rd}/edit"
    shutil.rmtree(work, ignore_errors=True)
    os.makedirs(f"{work}/norm")
    os.makedirs(f"{work}/frames")

    # ---- picture: the staged film (STAGED-SCENES: one directed take, `stage.mjs`), else each shot to its exact length
    # (the turn slowed), then one stream
    staged = os.path.join(rd, "staged", "film.mp4") if os.path.exists(os.path.join(rd, "staged", "film.mp4")) else None
    screens = json.load(open(os.path.join(rd, "staged", "screens.json"))) if staged and os.path.exists(os.path.join(rd, "staged", "screens.json")) else None
    listing = []
    for s in ([] if staged else shots):
        src = f"{rd}/shots/shot-{s['i']:02d}.mp4"
        dst = f"{work}/norm/{s['i']:02d}.mp4"
        frames = int(round(s["seconds"] * FPS))
        vf = "setpts=PTS-STARTPTS"
        if s.get("slowmo"):
            vf = "setpts=2.0*PTS,minterpolate=fps=30:mi_mode=blend"
        vf += f",tpad=stop_mode=clone:stop_duration=3,trim=end_frame={frames},setpts=PTS-STARTPTS,fps={FPS}"
        run(["ffmpeg", "-y", "-v", "error", "-i", src, "-vf", vf, "-an", "-c:v", "libx264", "-preset", "veryfast", "-crf", "16", "-pix_fmt", "yuv420p", dst])
        listing.append(f"file '{dst}'")
    open(f"{work}/list.txt", "w").write("\n".join(listing) + "\n")
    grade = ("eq=contrast=1.07:saturation=1.12:gamma=0.98,"
             "colorbalance=rs=-0.03:gs=-0.01:bs=0.04:rh=0.015:gh=0.005:bh=-0.015,"
             "vignette=angle=PI/4.8")
    if staged:
        # (the staged set is lit by the beat's preset already: a lighter hand, the mid-tones lifted a little, a soft vignette)
        grade = ("eq=contrast=1.05:saturation=1.1:gamma=1.1,"
                 "colorbalance=rs=-0.02:gs=-0.01:bs=0.03:rh=0.02:gh=0.008:bh=-0.012,"
                 "vignette=angle=PI/6")
        # (LONGFORM-1: a chapter's own grade over the staged light: a storm darker, cooler and drained of colour; a grey
        # morning after rain a little muted)
        grade = {"storm": "eq=contrast=1.1:saturation=0.62:gamma=0.86:brightness=-0.03,colorbalance=rs=-0.06:gs=-0.01:bs=0.09:rm=-0.04:bm=0.05,vignette=angle=PI/4.2",
                 "grey": "eq=contrast=1.12:saturation=0.86:gamma=0.84:brightness=-0.05,colorbalance=rs=-0.03:bs=0.04,vignette=angle=PI/5"}.get(cut.get("grade") or "", grade)
        run(["ffmpeg", "-y", "-v", "error", "-i", staged, "-vf", grade, "-q:v", "2", f"{work}/frames/%05d.jpg"])
    else:
        run(["ffmpeg", "-y", "-v", "error", "-f", "concat", "-safe", "0", "-i", f"{work}/list.txt", "-vf", grade, "-q:v", "2", f"{work}/frames/%05d.jpg"])
    frames = sorted(os.listdir(f"{work}/frames"))
    body = len(frames)
    end_frames = int(cut.get("endCardSeconds", END_CARD) * FPS)
    total = (body + end_frames) / FPS
    last = Image.open(f"{work}/frames/{frames[-1]}").convert("RGB")
    # (LONGFORM-1: the chapter's title over its opening, until just before its first word; the end card over the last beat)
    first_word = min((l["at"] for x in shots for l in x.get("lines", [])), default=6.0)
    card_until = min(6.0, first_word - 0.3) if cut.get("chapter") else 0
    end_from = None
    if cut.get("end") and any(b.get("endCard") for b in cut["beats"]):
        eb = next(i for i, b in enumerate(cut["beats"]) if b.get("endCard"))
        end_from = next((x["start"] for x in shots if x["beat"] == eb), None)
    card_bg = Image.blend(last.filter(ImageFilter.GaussianBlur(22)), Image.new("RGB", last.size, (8, 12, 20)), 0.5)

    # each line's start in the film (the shots' lines: the scene plan's, or one a shot)
    line_at = {l["k"]: l["at"] for x in shots for l in x.get("lines", [])}
    # caption chunks: up to 5 words, in clip time
    chunks = []
    for line in tl["lines"]:
        if line["k"] not in line_at:
            continue
        off = line_at[line["k"]] - line["t0"]
        words = [{"w": w["w"], "t0": w["t0"] + off, "t1": w["t1"] + off} for w in line["words"]]
        chunks.extend(caption_chunks(words, line["speaker"]))
    big, cap, small, tag = font(88), font(66), font(30), font(34)
    mono = ImageFont.truetype(MONO, 36)
    turn = next((x for x in shots if x.get("slowmo")), None)
    qc = {e["i"]: e for e in json.load(open(f"{rd}/film-qc.json"))} if os.path.exists(f"{rd}/film-qc.json") else {}
    # the first shot each character is in (as the subject: 0, or the subject's companion: 1)
    intro = {}
    for sh in shots:
        beat = cut["beats"][sh["beat"]]
        for key, k0 in ((sh["speaker"], 0), ((beat.get("with") or {}).get("key"), 1)):
            if key and key in cast and key not in intro and not sh.get("establishing"):
                intro[key] = (sh, k0)
    # (STAGED-SCENES: each character's tag from the first moment it speaks with its head in the picture)
    staged_intro = {}
    if screens:
        for line in sorted(tl["lines"], key=lambda x: line_at.get(x["k"], 1e9)):
            key = line["speaker"]
            if key in staged_intro or key not in cast or line["k"] not in line_at:
                continue
            f0 = int(line_at[line["k"]] * FPS)
            for f in range(f0, min(f0 + 60, len(screens["frames"]))):
                fr = screens["frames"][f]
                if fr and fr.get(key):
                    staged_intro[key] = f / FPS
                    break
    out_dir = f"{work}/final"
    os.makedirs(out_dir)
    poster = None
    for i in range(body + end_frames):
        t = i / FPS
        if i < body:
            img = Image.open(f"{work}/frames/{frames[i]}").convert("RGB")
            d = ImageDraw.Draw(img)
            # the flash into the turn
            if turn and turn["start"] <= t < turn["start"] + 2 / FPS:
                img = Image.blend(img, Image.new("RGB", img.size, (255, 255, 255)), 0.55)
                d = ImageDraw.Draw(img)
            if card_until and t < card_until:
                img = chapter_card(img, cut["chapter"], t, card_until)
                d = ImageDraw.Draw(img)
            if end_from is not None and t >= end_from:
                img = end_overlay(img, cut["end"], cut.get("disclosure", ""), (t - end_from) / max(body / FPS - end_from, 1))
                d = ImageDraw.Draw(img)
            # (LONGFORM-1: a Short cut from a chapter starts at `hookAt`: its hook there)
            if cut.get("hookText") and cut.get("hookAt", 0) <= t < cut.get("hookAt", 0) + 1.9:
                rows = wrap(d, [(w, False) for w in cut["hookText"].upper().split()], big, 960)
                draw_words(d, rows, big, int(H * 0.22), (255, 255, 255), stroke=9)
            shot = next((x for x in shots if x["start"] <= t < x["start"] + x["seconds"]), shots[-1])
            if shot.get("marker") and shot["start"] + 0.25 <= t < shot["start"] + min(2.8, shot["seconds"] - 0.1):
                m = shot["marker"].upper()
                tw = text_w(d, m, mono)
                x0, y0 = 64, int(H * 0.15)
                ov = Image.new("RGBA", img.size, (0, 0, 0, 0))
                od = ImageDraw.Draw(ov)
                od.rounded_rectangle([x0, y0, x0 + tw + 44, y0 + 66], radius=12, fill=(8, 12, 20, 190))
                od.rectangle([x0, y0, x0 + 8, y0 + 66], fill=(255, 214, 102, 255))
                img = Image.alpha_composite(img.convert("RGBA"), ov).convert("RGB")
                d = ImageDraw.Draw(img)
                d.text((x0 + 26, y0 + 13), m, font=mono, fill=(255, 255, 255))
            cur = [c for c in chunks if c["t0"] <= t < c["t1"]][-1:]
            for c in cur:
                who_colour = (230, 230, 230) if c["who"] == "narrator" else colour[c["who"]]
                name = None if c["who"] == "narrator" else cast[c["who"]]["name"].upper()
                img = draw_caption(img, c, t, who_colour, name, int(H * (0.85 if W > H else 0.71)))
                d = ImageDraw.Draw(img)
            # WHO'S WHO (owner 12-19): a name tag over each character the first time it is on screen, for 2.6 s
            for key, (sh, k0) in ({} if screens else intro).items():
                if not (sh["start"] + 0.2 <= t < sh["start"] + min(2.8, sh["seconds"])):
                    continue
                q = qc.get(sh["i"], {}).get("screens") or []
                j = min(int((t - sh["start"]) * FPS / 3), len(q) - 1) if q else -1
                pos = q[j][k0] if j >= 0 and q[j] else None
                if not pos:
                    continue
                px, py = (pos[0] + 1) / 2 * W, (1 - pos[1]) / 2 * H - 150
                label = cast[key]["name"].upper()
                tw = text_w(d, label, tag)
                ov = Image.new("RGBA", img.size, (0, 0, 0, 0))
                od = ImageDraw.Draw(ov)
                x0 = min(max(px - tw / 2 - 18, 24), W - tw - 60)
                y0 = min(max(py - 30, 200), H * 0.58)
                od.rounded_rectangle([x0, y0, x0 + tw + 36, y0 + 56], radius=14, fill=(8, 12, 20, 200))
                od.polygon([(px - 12, y0 + 56), (px + 12, y0 + 56), (px, y0 + 76)], fill=(8, 12, 20, 200))
                img = Image.alpha_composite(img.convert("RGBA"), ov).convert("RGB")
                d = ImageDraw.Draw(img)
                d.text((x0 + 18, y0 + 9), label, font=tag, fill=colour[key])
            # (STAGED-SCENES: over its head as the staged film drew it, from its first line on)
            for key, t_in in (staged_intro if screens else {}).items():
                if "introduce" in cut and key not in cut["introduce"]:
                    continue
                if not (t_in <= t < t_in + 2.4):
                    continue
                fr = screens["frames"][i] if i < len(screens["frames"]) else None
                pos = fr.get(key) if fr else None
                if not pos:
                    continue
                px, py = (pos[0] + 1) / 2 * W, (1 - pos[1]) / 2 * H - (70 if W > H else 120)
                label = cast[key]["name"].upper()
                tw = text_w(d, label, tag)
                ov = Image.new("RGBA", img.size, (0, 0, 0, 0))
                od = ImageDraw.Draw(ov)
                x0 = min(max(px - tw / 2 - 18, 24), W - tw - 60)
                y0 = min(max(py - 30, 60 if W > H else 200), H * (0.6 if W > H else 0.56))
                od.rounded_rectangle([x0, y0, x0 + tw + 36, y0 + 56], radius=14, fill=(8, 12, 20, 200))
                if abs(px - (x0 + tw / 2 + 18)) < tw / 2 + 10:
                    od.polygon([(px - 12, y0 + 56), (px + 12, y0 + 56), (px, y0 + 76)], fill=(8, 12, 20, 200))
                img = Image.alpha_composite(img.convert("RGBA"), ov).convert("RGB")
                d = ImageDraw.Draw(img)
                d.text((x0 + 18, y0 + 9), label, font=tag, fill=colour[key])
            if poster is None and t >= 0.6:
                poster = img.copy()
        else:
            # the end card: the motto, the lesson owner's kind and lesson, the story's lesson line
            u = min(1.0, (i - body) / 8)
            img = Image.blend(last, card_bg, u)
            d = ImageDraw.Draw(img)
            end = cut["end"]
            y = int(H * 0.34)
            y = wrapped_centred(d, end["motto"], font(76), y, (255, 255, 255), 960, 7) + 50
            head = f"{end['species']}  |  {end['lessonName']}" if end.get("lessonName") else end["species"]
            y = wrapped_centred(d, head.upper(), font(44), y, (255, 214, 102), 960, 4) + 26
            y = wrapped_centred(d, end["lessonLine"], font(50), y, (240, 240, 240), 900, 5)
            # (owner 12-19: the disclosure on the end card, not the opening)
            centred(d, cut.get("disclosure", "").replace("·", "|"), small, int(H * 0.80), (225, 225, 225), 3)
            if cut.get("cta"):
                # (DAILY-STORY-SAFE, owner 2026-12-22: the clip closes on the one thing only the app does)
                wrapped_centred(d, cut["cta"], font(46), int(H * 0.70), (255, 214, 102), 940, 5)
            centred(d, "AnimalDex", font(40), int(H * 0.86), (255, 255, 255), 3)
        img.save(f"{out_dir}/{i:05d}.jpg", quality=92)
    (poster or last).save(f"{rd}/story.jpg", quality=90)

    # ---- sound
    voice = load_audio(f"{rd}/voice/dialogue.wav")
    mix_voice = np.zeros(int(total * SR) + SR)
    for line in tl["lines"]:
        if line["k"] not in line_at:
            continue
        a, b = max(0, int((line["t0"] - 0.03) * SR)), min(len(voice), int((line["t1"] + 0.06) * SR))
        seg = voice[a:b].copy()
        fade = min(len(seg) // 4, int(0.015 * SR))
        if fade > 0:
            seg[:fade] *= np.linspace(0, 1, fade)
            seg[-fade:] *= np.linspace(1, 0, fade)
        place(mix_voice, seg, line_at[line["k"]] - 0.03, 1.0)
    end_at = body / FPS
    slow_from = turn["start"] if turn else end_at * 0.5
    slow_to = turn["start"] + turn["seconds"] if turn else slow_from
    if all(b.get("cue") for b in cut["beats"]):
        # (the emotion map: each beat's cue over its shots; silence before the turn; the end card's own cue)
        segs, seen = [], set()
        for sh in shots:
            beat = cut["beats"][sh["beat"]]
            if sh["beat"] == cut.get("turnBeat") and sh["beat"] not in seen:
                segs.append((sh["start"], min(1.8, sh["seconds"]), "silence"))
                segs.append((sh["start"] + min(1.8, sh["seconds"]), max(sh["seconds"] - 1.8, 0.5), beat["cue"]))
            else:
                segs.append((sh["start"], sh["seconds"], beat["cue"]))
            seen.add(sh["beat"])
        segs.append((end_at, total - end_at, cut.get("endCue", "tender")))
        music = score_from_cues(total, segs)
    else:
        music = score(total, slow_from, slow_from, slow_to, end_at)
    sfx = np.zeros(int(total * SR) + SR)
    # the zone's real soundscape under everything
    hab = HABITAT.get(cut.get("zone") or "", None)
    if hab:
        local = f"{rd}/habitat.m4a"
        if not os.path.exists(local):
            open(local, "wb").write(urllib.request.urlopen(urllib.request.Request(f"{BANKS}/{hab}", headers={"User-Agent": "AnimalDex-ark-story-director"}), context=CTX, timeout=60).read())
        bed = load_audio(local)
        reps = int(math.ceil(total * SR / max(len(bed), 1)))
        bed = np.tile(bed, reps)[:int(total * SR)]
        bed *= np.minimum(1, np.arange(len(bed)) / (0.8 * SR))
        place(sfx, bed, 0, 0.35)
    # the cast's real calls and the cut's effects, at each shot's start (under the words)
    used_calls = {}
    for s in shots:
        for kind in s.get("sfx") or []:
            if kind == "alarm_call":
                bank = kit["calls"].get(s["speaker"]) or next(iter(kit["calls"].values()), None)
                if bank:
                    k = used_calls.get(bank["audio"], 0) % len(bank["calls"])
                    used_calls[bank["audio"]] = k + 1
                    st, du = bank["calls"][k]
                    src = load_audio(bank["audio"])
                    clip = src[int(st * SR):int((st + min(du, 1.6)) * SR)]
                    if len(clip):
                        clip = clip / max(1e-6, np.abs(clip).max())
                        place(sfx, clip * np.linspace(1, 0.3, len(clip)), s["start"] + 0.02, 0.32)
            elif kind == "heartbeat":
                place(sfx, heartbeat(), s["start"] + 0.1, 0.4)
            else:
                clip = fx(kind, s["seconds"] if kind in BEDS else min(s["seconds"], 3.0), seed=s["i"] + 7)
                if clip is not None:
                    gain = {"splash": 0.25, "wind": 0.12, "wingbeats": 0.2, "hiss": 0.18, "rain": 0.3, "rush": 0.32}.get(kind, 0.15)
                    place(sfx, clip / max(1e-6, np.abs(clip).max()), s["start"] + 0.05, gain)
    # ducking: music and effects step back under every word
    env = np.zeros(len(mix_voice))
    for line in tl["lines"]:
        if line["k"] not in line_at:
            continue
        a, b = int((line_at[line["k"]] - 0.1) * SR), int((line_at[line["k"]] + line["t1"] - line["t0"] + 0.15) * SR)
        env[max(0, a):b] = 1
    env = lowpass(env, 8)
    n = int(total * SR)
    music = np.pad(music, (0, max(0, n - len(music))))[:n]
    if os.environ.get("ADX_SCORE") != "1":  # owner 12-22: the synthesised pulse is annoying; no built-in score unless ADX_SCORE=1
        music = np.zeros(n)
    duck = 1 - 0.45 * env[:n]
    mix = mix_voice[:n] * 1.0 + music * duck * 0.9 + sfx[:n] * (1 - 0.35 * env[:n])
    mix = mix / max(1e-6, np.abs(mix).max()) * 0.9
    raw = f"{work}/mix.f32"
    mix.astype(np.float32).tofile(raw)
    run(["ffmpeg", "-y", "-v", "error", "-f", "f32le", "-ar", str(SR), "-ac", "1", "-i", raw, "-af", "loudnorm=I=-16:TP=-1.5:LRA=11,aresample=48000", "-ac", "2", f"{work}/mix.wav"])
    run(["ffmpeg", "-y", "-v", "error", "-framerate", str(FPS), "-i", f"{out_dir}/%05d.jpg", "-i", f"{work}/mix.wav",
         "-map", "0:v", "-map", "1:a", "-c:v", "libx264", "-preset", "slow", "-crf", "22", "-maxrate", "8M", "-bufsize", "16M", "-pix_fmt", "yuv420p", "-profile:v", "high",
         "-c:a", "aac", "-b:a", "192k", "-ar", "48000", "-movflags", "+faststart", "-shortest", f"{rd}/story.mp4"])
    print(json.dumps({"story": f"{rd}/story.mp4", "seconds": round(total, 2), "shots": len(shots)}))


if __name__ == "__main__":
    main(sys.argv[1])
