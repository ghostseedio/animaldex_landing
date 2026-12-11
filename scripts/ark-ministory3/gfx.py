# Lesson card + caption plates for the heron film (brand: near-black, lime #A7F432, white, AnimalDex logo; Avenir Next,
# as the sister wolf-01 film's card). Writes gfx/card_<fmt>.png (RGBA, the last shot shows dimly through) and
# gfx/cap_<fmt>_<id>.png (full-frame RGBA, text with a soft shadow).
import json, os, sys
from PIL import Image, ImageDraw, ImageFont, ImageFilter
ROOT = os.environ.get("MS_ROOT", "/Users/lennybeadle/AnimalDex-work/c34-ministory3")
LOGO = "/Users/lennybeadle/AnimalDex-work/roblox-design/animaldex-logo.png"
AV = "/System/Library/Fonts/Avenir Next.ttc"
LIME = (167, 244, 50); WHITE = (245, 247, 240); GREY = (170, 178, 165)
faces = {}
for i in range(16):
    try: faces[" ".join(ImageFont.truetype(AV, 10, index=i).getname())] = i
    except Exception: break
def face(name): return next((v for k, v in faces.items() if k.endswith(name)), 0)
def font(name, size): return ImageFont.truetype(AV, int(size), index=face(name))
def logo(size):
    im = Image.open(LOGO).convert("RGB").crop((200, 170, 824, 794)).resize((size, size), Image.LANCZOS)
    m = Image.new("L", (size, size), 0); ImageDraw.Draw(m).ellipse((size * .06, size * .06, size * .94, size * .94), fill=255)
    return im, m.filter(ImageFilter.GaussianBlur(size * .05))
def spaced(d, cx, y, t, f, fill, sp):
    w = sum(d.textlength(c, font=f) for c in t) + sp * (len(t) - 1); x = cx - w / 2
    for c in t: d.text((x, y), c, font=f, fill=fill); x += d.textlength(c, font=f) + sp
def card(W, H, s, top, power, lesson, foot, motto=None):
    img = Image.new("RGBA", (W, H), (8, 10, 7, 222))
    glow = Image.new("RGBA", (W, H), (0, 0, 0, 0)); g = ImageDraw.Draw(glow); cx = W // 2
    r = int(300 * s); g.ellipse((cx - r, top - r // 2, cx + r, top + r * 3 // 2), fill=(40, 70, 14, 120))
    img = Image.alpha_composite(img, glow.filter(ImageFilter.GaussianBlur(140 * s)))
    ls = int(150 * s); li, lm = logo(ls); img.paste(li, (cx - ls // 2, top), lm)
    d = ImageDraw.Draw(img); y = top + ls + int(44 * s)
    spaced(d, cx, y, "ITS LESSON", font("Demi Bold", 30 * s), LIME, int(7 * s)); y += int(58 * s)
    f2 = font("Bold", 92 * s); w = d.textlength(power, font=f2); d.text((cx - w / 2, y), power, font=f2, fill=WHITE); y += int(126 * s)
    d.rectangle((cx - int(40 * s), y, cx + int(40 * s), y + max(2, int(4 * s))), fill=LIME); y += int(34 * s)
    f3 = font("Medium", 50 * s)
    for ln in lesson:
        w = d.textlength(ln, font=f3); d.text((cx - w / 2, y), ln, font=f3, fill=WHITE); y += int(66 * s)
    y += int(24 * s); f4 = font("Medium", 26 * s); w = d.textlength(foot, font=f4); d.text((cx - w / 2, y), foot, font=f4, fill=GREY)
    if motto:  # the brand's motto, the sign-off (owner 12-10)
        y += int(62 * s); f5 = font("Demi Bold", 36 * s); w = d.textlength(motto, font=f5); d.text((cx - w / 2, y), motto, font=f5, fill=LIME)
    return img
def caption(W, H, y, lines, size, accent=False):
    img = Image.new("RGBA", (W, H), (0, 0, 0, 0)); sh = Image.new("RGBA", (W, H), (0, 0, 0, 0))
    f = font("Demi Bold" if not accent else "Heavy", size); d = ImageDraw.Draw(img); ds = ImageDraw.Draw(sh)
    lh = int(size * 1.25)
    for i, ln in enumerate(lines):
        w = d.textlength(ln, font=f); x = (W - w) / 2; yy = y + i * lh
        ds.text((x, yy + size * .05), ln, font=f, fill=(0, 0, 0, 235))
        d.text((x, yy), ln, font=f, fill=LIME if accent else WHITE)
    sh = sh.filter(ImageFilter.GaussianBlur(size * .14))
    return Image.alpha_composite(Image.alpha_composite(Image.new("RGBA", (W, H), (0, 0, 0, 0)), sh), Image.alpha_composite(sh, img))
spec = json.load(open(sys.argv[1]))
# (a spec with "story" writes to edit/gfx/<story>/, which build.py reads for that story's timeline)
OUT = f"{ROOT}/edit/gfx/{spec['story']}" if spec.get("story") else f"{ROOT}/edit/gfx"
os.makedirs(OUT, exist_ok=True)
for fmt, (W, H, s, top, cy, cs) in {"9x16": (1080, 1920, 1.0, 650, 1450, 62), "16x9": (1920, 1080, 0.62, 280, 925, 42)}.items():
    card(W, H, s, top, spec["power"], spec["lesson"], spec["foot"], spec.get("motto")).save(f"{OUT}/card_{fmt}.png")
    for c in spec["captions"]:
        caption(W, H, cy, c["lines"], cs * (1.35 if c.get("accent") else 1), c.get("accent", False)).save(f"{OUT}/cap_{fmt}_{c['id']}.png")
print("ok", faces)
