#!/usr/bin/env python3
"""contact.py out.jpg film_9x16.mp4 [...]: the for-approval contact sheet (from lane C34-MINISTORY4; used for the C34-AUTOCONTENT first batch). One row per film: its title, then a 9:16 frame
every N s (N = duration / 10), each labelled with its time, so the owner can scan all films at a glance."""
import os, subprocess, sys, tempfile
from PIL import Image, ImageDraw, ImageFont

out, films = sys.argv[1], sys.argv[2:]
COLS, TW, TH, HEAD = 10, 216, 384, 34
font = ImageFont.truetype("/System/Library/Fonts/Supplemental/Arial Bold.ttf", 20)
small = ImageFont.truetype("/System/Library/Fonts/Supplemental/Arial.ttf", 16)
sheet = Image.new("RGB", (COLS * TW, len(films) * (TH + HEAD)), (12, 12, 12))
d = ImageDraw.Draw(sheet)
with tempfile.TemporaryDirectory() as tmp:
    for r, f in enumerate(films):
        dur = float(subprocess.check_output(["/opt/homebrew/bin/ffprobe", "-v", "error", "-show_entries", "format=duration", "-of",
                                             "csv=p=0", f]).decode())
        y = r * (TH + HEAD)
        d.text((8, y + 6), f"{os.path.basename(f)}  ·  {dur:.1f} s", font=font, fill=(214, 240, 120))
        for c in range(COLS):
            t = (c + 0.5) * dur / COLS
            jpg = os.path.join(tmp, f"{r}-{c}.jpg")
            subprocess.run(["/opt/homebrew/bin/ffmpeg", "-v", "error", "-y", "-ss", f"{t:.2f}", "-i", f, "-frames:v", "1",
                            "-vf", f"scale={TW}:{TH}", jpg], check=True)
            sheet.paste(Image.open(jpg), (c * TW, y + HEAD))
            d.rectangle([c * TW, y + HEAD, c * TW + 58, y + HEAD + 22], fill=(0, 0, 0))
            d.text((c * TW + 4, y + HEAD + 2), f"{t:.1f}s", font=small, fill=(255, 255, 255))
sheet.save(out, quality=86)
print(out, sheet.size)
