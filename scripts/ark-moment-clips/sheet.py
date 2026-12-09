"""Contact sheet of Ark moment clips (lane C34R3-CLIPS, development only): for each clip, 6 frames evenly through it in
one row, stamped with the time, the clip's name on the left. Usage: python3 sheet.py <out.jpg> <clip.mp4> [clip.mp4 ...]"""
import os
import subprocess
import sys
import tempfile

from PIL import Image, ImageDraw, ImageFont

out, clips = sys.argv[1], sys.argv[2:]
count, w = 6, 240
try:
    font = ImageFont.truetype("/System/Library/Fonts/Supplemental/Arial Bold.ttf", 18)
except OSError:
    font = ImageFont.load_default()
rows = []
with tempfile.TemporaryDirectory() as tmp:
    for clip in clips:
        dur = float(subprocess.check_output(["ffprobe", "-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", clip]).decode().strip())
        tiles = []
        for i in range(count):
            t = (i + 0.5) * dur / count
            f = os.path.join(tmp, f"{len(rows)}-{i}.jpg")
            subprocess.check_call(["ffmpeg", "-hide_banner", "-loglevel", "error", "-y", "-ss", f"{t:.2f}", "-i", clip, "-frames:v", "1", "-vf", f"scale={w}:-2", f])
            im = Image.open(f).convert("RGB")
            d = ImageDraw.Draw(im)
            d.rectangle([4, 4, 70, 28], fill=(0, 0, 0))
            d.text((8, 6), f"{t:.1f} s", fill=(255, 255, 255), font=font)
            tiles.append(im)
        rows.append((os.path.basename(clip), tiles, dur, os.path.getsize(clip)))
pad, label = 6, 34
h = rows[0][1][0].height
sheet = Image.new("RGB", (count * w + (count + 1) * pad, len(rows) * (h + label + pad) + pad), (16, 16, 16))
d = ImageDraw.Draw(sheet)
for r, (name, tiles, dur, size) in enumerate(rows):
    y = pad + r * (h + label + pad)
    d.text((pad, y + 6), f"{name}  {dur:.1f} s  {size / 1048576:.2f} MB", fill=(255, 255, 255), font=font)
    for c, im in enumerate(tiles):
        sheet.paste(im, (pad + c * (w + pad), y + label))
sheet.save(out, quality=88)
print(out, sheet.size)
