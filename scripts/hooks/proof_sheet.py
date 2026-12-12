"""Before/after sheet of the first 5 s (lane C34-HOOKS proofs): before row over after row, frames every 0.5 s.
  python -m hooks.proof_sheet <before.mp4> <after.mp4> <out.jpg> "<title>" "<before label>" "<after label>"
"""
import os, sys
from PIL import Image, ImageDraw, ImageFont

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
from hooks import media as M  # noqa: E402


def sheet(before, after, out, title, lb, la):
    a, b = out + ".b.jpg", out + ".a.jpg"
    M.strip(before, a, label="BEFORE  " + lb)
    M.strip(after, b, label="AFTER  " + la)
    ia, ib = Image.open(a), Image.open(b)
    s = Image.new("RGB", (max(ia.width, ib.width), ia.height + ib.height + 70), (8, 8, 8))
    d = ImageDraw.Draw(s)
    d.text((10, 14), title[:150], font=ImageFont.truetype(M.FONT_XB, 34), fill=(255, 255, 255))
    s.paste(ia, (0, 70)); s.paste(ib, (0, 70 + ia.height))
    s.save(out, quality=86)
    os.remove(a); os.remove(b)
    return out


if __name__ == "__main__":
    sheet(*sys.argv[1:7])
