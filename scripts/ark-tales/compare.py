#!/usr/bin/env python3
"""Round-to-round stills for the owner: frames from the earlier cut (top row) and the new one (bottom row), labelled.

    python3 scripts/ark-tales/compare.py <before.mp4> <after.mp4> <out.jpg> "label|before_s|after_s" ...

Each pair is one column: what was wrong (before) and how it reads now (after). Frames are pulled with the encode rule
(nice -n 10, -threads 4), one at a time.
"""
import os
import subprocess
import sys
import tempfile

from PIL import Image, ImageDraw, ImageFont

FFMPEG = "/opt/homebrew/bin/ffmpeg"
W = 420  # (each frame's width in the sheet; 9:16)
# (the two rows' names: COMPARE_TAGS="v2,v3", round 1 and round 2 by default)
TAGS = os.environ.get("COMPARE_TAGS", "round 1,round 2").split(",")


def grab(video, t, out):
    subprocess.run(["nice", "-n", "10", FFMPEG, "-v", "error", "-y", "-threads", "4", "-ss", str(t), "-i", video, "-frames:v", "1", out], check=True)
    return Image.open(out).convert("RGB").resize((W, int(W * 16 / 9)))


def font(size):
    for f in ("/System/Library/Fonts/Supplemental/Arial Bold.ttf", "/System/Library/Fonts/Helvetica.ttc"):
        if os.path.exists(f):
            return ImageFont.truetype(f, size)
    return ImageFont.load_default()


def main():
    before, after, out, *pairs = sys.argv[1:]
    cols = [p.split("|") for p in pairs]
    H = int(W * 16 / 9)
    head, gap = 70, 8
    sheet = Image.new("RGB", (len(cols) * (W + gap) + gap, head + 2 * (H + 44) + gap), (18, 18, 20))
    d = ImageDraw.Draw(sheet)
    with tempfile.TemporaryDirectory() as td:
        for i, (label, tb, ta) in enumerate(cols):
            x = gap + i * (W + gap)
            d.text((x + 6, 14), label, fill=(240, 240, 240), font=font(26))
            for r, (video, t, tag) in enumerate(((before, tb, TAGS[0]), (after, ta, TAGS[1]))):
                y = head + r * (H + 44)
                d.text((x + 6, y + 6), f"{tag}  {float(t):.1f} s", fill=(200, 200, 120) if r == 0 else (140, 220, 160), font=font(22))
                sheet.paste(grab(video, t, f"{td}/{i}-{r}.jpg"), (x, y + 38))
    sheet.save(out, quality=88)
    print(out)


if __name__ == "__main__":
    main()
