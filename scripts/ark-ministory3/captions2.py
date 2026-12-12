"""Big, centred, word-by-word caption plates for the vertical social cut (lane C34-VIRAL, owner 12-12).

  python3 captions2.py spec.json      -> <out>/<id>_<k>.png per word step, and <out>/plates.json (file, t0, t1)

spec.json: {"out": dir, "W": 1080, "H": 1920,
            "phrases": [{"id": "setup0", "words": [{"w": "Something", "t0": 3.1, "t1": 3.5}, ...], "style": "line"|"hook"|"punch", "who"?: "A"|"B"}],
            "flashes": [t, ...]}                      (a white impact flash plate, 0.12 s, at each t)

Styles:
  line  - the spoken line, at most 3 words (14 letters) on screen at once, the word being said in lime, the rest white,
          heavy type with a thick dark edge; centred a little below the middle (y 0.60 of the frame): above TikTok /
          Reels / Shorts' bottom bar and captions, clear of the right-hand buttons (the text block is kept inside the
          middle 78 % of the width).
  hook  - the cold open's question: up to 6 words, 2 lines, huge, in the upper third (y 0.27), held as one plate; the
          last word in lime.
  punch - one or two words, biggest, upper third (the decisive moment's word, off the subject).
Plates are full-frame RGBA; build.py overlays them by time (timeline "plates").
"""
import json, os, sys
from PIL import Image, ImageDraw, ImageFont, ImageFilter

AV = "/System/Library/Fonts/Avenir Next.ttc"
LIME = (167, 244, 50, 255)
# (story rules 12-12: captions one speaker at a time, coloured per character: the word being said in its speaker's colour)
SPEAKER = {"A": (255, 201, 74, 255), "B": (118, 208, 255, 255), "C": (255, 138, 160, 255)}
WHITE = (255, 255, 255, 255)
EDGE = (8, 10, 7, 255)
_faces = {}
for i in range(16):
    try:
        _faces[" ".join(ImageFont.truetype(AV, 10, index=i).getname())] = i
    except Exception:
        break


def font(name, size):
    return ImageFont.truetype(AV, int(size), index=next((v for k, v in _faces.items() if k.endswith(name)), 0))


def draw_rows(W, H, rows, cy, size, hl=None, safe=0.78, hl_fill=LIME):
    """rows: list of lists of words; hl: (row, index) of the lime word. Shrinks to fit the safe width."""
    f = font("Heavy", size)
    d0 = ImageDraw.Draw(Image.new("RGBA", (8, 8)))
    space = d0.textlength(" ", font=f)
    widths = [sum(d0.textlength(w, font=f) for w in r) + space * (len(r) - 1) for r in rows]
    if max(widths) > W * safe:
        return draw_rows(W, H, rows, cy, size * W * safe / max(widths), hl, safe, hl_fill)
    img = Image.new("RGBA", (W, H), (0, 0, 0, 0))
    shadow = Image.new("RGBA", (W, H), (0, 0, 0, 0))
    d, ds = ImageDraw.Draw(img), ImageDraw.Draw(shadow)
    lh = size * 1.12
    y = cy - lh * len(rows) / 2
    edge = max(4, int(size * 0.085))
    for ri, r in enumerate(rows):
        x = (W - widths[ri]) / 2
        for wi, w in enumerate(r):
            fill = hl_fill if hl == (ri, wi) else WHITE
            ds.text((x + size * 0.04, y + size * 0.07), w, font=f, fill=(0, 0, 0, 170))
            d.text((x, y), w, font=f, fill=fill, stroke_width=edge, stroke_fill=EDGE)
            x += d.textlength(w, font=f) + space
        y += lh
    shadow = shadow.filter(ImageFilter.GaussianBlur(size * 0.10))
    return Image.alpha_composite(shadow, img)


def groups(words, most=3, letters=14):
    """Words in on-screen groups: at most `most` words and `letters` letters, a new group after . ! ? , …"""
    out, cur = [], []
    for w in words:
        if cur and (len(cur) >= most or sum(len(x["w"]) for x in cur) + len(w["w"]) > letters):
            out.append(cur)
            cur = []
        cur.append(w)
        if w["w"][-1:] in ".!?,…—":
            out.append(cur)
            cur = []
    if cur:
        out.append(cur)
    return out


def render(spec):
    W, H, out = spec.get("W", 1080), spec.get("H", 1920), spec["out"]
    os.makedirs(out, exist_ok=True)
    plates = []
    for ph in spec["phrases"]:
        style = ph.get("style", "line")
        ws = ph["words"]
        if not ws:
            continue
        if style == "hook":
            words = [w["w"] for w in ws]
            half = (len(words) + 1) // 2 if len(words) > 3 else len(words)
            rows = [words[:half], words[half:]] if half < len(words) else [words]
            img = draw_rows(W, H, rows, H * 0.27, 150, hl=(len(rows) - 1, len(rows[-1]) - 1))
            name = f"{ph['id']}_hook.png"
            img.save(f"{out}/{name}")
            plates.append({"file": name, "t0": ph.get("t0", ws[0]["t0"]), "t1": ph.get("t1", ws[-1]["t1"]), "fade": 0.06})
            continue
        size, cy, most, letters = (190, H * 0.30, 2, 10) if style == "punch" else (118, H * 0.60, 3, 14)  # (punch in the upper third: dead centre covered the strike, 12-12 wolf QC)
        for gi, g in enumerate(groups(ws, most, letters)):
            for k, w in enumerate(g):
                rows = [[x["w"] for x in g]]
                img = draw_rows(W, H, rows, cy, size, hl=(0, k), hl_fill=SPEAKER.get(ph.get("who"), LIME))
                name = f"{ph['id']}_{gi}_{k}.png"
                img.save(f"{out}/{name}")
                t0 = w["t0"]
                nxt = g[k + 1]["t0"] if k + 1 < len(g) else None
                t1 = nxt if nxt is not None else w["t1"] + 0.18
                plates.append({"file": name, "t0": round(t0, 3), "t1": round(t1, 3), "fade": 0.0})
    # (a plate runs to the next one's start when they are close: no flicker of empty frames between words)
    plates.sort(key=lambda p: p["t0"])
    for a, b in zip(plates, plates[1:]):
        if a["fade"] == 0.0 and 0 < b["t0"] - a["t1"] < 0.25:
            a["t1"] = b["t0"]
        if a["t1"] > b["t0"]:
            a["t1"] = b["t0"]
    for i, t in enumerate(spec.get("flashes", [])):
        name = f"flash_{i}.png"
        Image.new("RGBA", (W, H), (255, 255, 255, 150)).save(f"{out}/{name}")
        plates.append({"file": name, "t0": round(t, 3), "t1": round(t + 0.12, 3), "fade": 0.06})
    json.dump(plates, open(f"{out}/plates.json", "w"), indent=1)
    return plates


if __name__ == "__main__":
    print(len(render(json.load(open(sys.argv[1])))), "plates")
