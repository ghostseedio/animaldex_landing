#!/usr/bin/env python3
"""STAGED-SCENES: a contact sheet of a story film, one tile per shot (its middle frame from the finished film), with the
shot's kind, who it is on, its time, the line(s) spoken over it and the shot's check result.

    python3 contact.py <render dir> <out.jpg>
"""
import json
import os
import subprocess
import sys

from PIL import Image, ImageDraw, ImageFont

FONT = "/System/Library/Fonts/Supplemental/Arial Rounded Bold.ttf"


def main(rd, out):
    staged = os.path.join(rd, "staged")
    shots = json.load(open(os.path.join(staged, "shots.json")))
    qc = {s["i"]: s for s in json.load(open(os.path.join(staged, "stage-qc.json")))["shots"]} if os.path.exists(os.path.join(staged, "stage-qc.json")) else {}
    plan = json.load(open(os.path.join(rd, "scene-plan.json")))
    cut = json.load(open(os.path.join(rd, "cut.json")))
    names = {c["key"]: c["name"] for c in cut["cast"]}
    texts = [l for b in cut["beats"] for l in b["lines"]]
    lines = [dict(l, t0=l["at"], t1=l["at"] + l["seconds"]) for b in plan["beats"] for l in b["lines"]]
    film = os.path.join(rd, "story.mp4")
    # (LONGFORM-1: a widescreen film's tiles are 16:9)
    wide = cut.get("aspect") == "16:9"
    tw, th = (400, 225) if wide else (270, 480)
    cols = 5 if wide else 6
    tiles = []
    for s in shots:
        t = (s["t0"] + s["t1"]) / 2
        raw = subprocess.run(["ffmpeg", "-v", "error", "-ss", f"{t:.3f}", "-i", film, "-frames:v", "1", "-vf", f"scale={tw}:{th}", "-f", "rawvideo", "-pix_fmt", "rgb24", "-"], capture_output=True).stdout
        img = Image.frombytes("RGB", (tw, th), raw) if len(raw) == tw * th * 3 else Image.new("RGB", (tw, th))
        spoken = [l for l in lines if l["t0"] < s["t1"] and l["t1"] > s["t0"]]
        cap = Image.new("RGB", (tw, 150), (12, 14, 20))
        d = ImageDraw.Draw(cap)
        on = s["on"] if isinstance(s["on"], str) else "+".join(s["on"])
        ok = qc.get(s["i"], {}).get("ok")
        d.text((6, 4), f"{s['i']:02d} {s['kind'].upper()} {on}  {s['t0']:.1f}-{s['t1']:.1f}s", font=ImageFont.truetype(FONT, 15), fill=(255, 214, 102))
        d.text((tw - 40, 4), "ok" if ok else ("—" if ok is None else "fix"), font=ImageFont.truetype(FONT, 15), fill=(140, 230, 140) if ok else (255, 140, 120))
        y = 26
        f = ImageFont.truetype(FONT, 14)
        for l in spoken or [None]:
            txt = "(no words)" if l is None else f"{names.get(l['speaker'], l['speaker'])}: “{texts[l['k']]['text']}”"
            words, row = txt.split(), ""
            for w in words:
                if d.textlength(row + " " + w, font=f) > tw - 12:
                    d.text((6, y), row.strip(), font=f, fill=(235, 235, 235))
                    y += 17
                    row = ""
                row += " " + w
            d.text((6, y), row.strip(), font=f, fill=(235, 235, 235))
            y += 21
        tile = Image.new("RGB", (tw, th + 150))
        tile.paste(img, (0, 0))
        tile.paste(cap, (0, th))
        tiles.append(tile)
    rows = (len(tiles) + cols - 1) // cols
    sheet = Image.new("RGB", (cols * tw + (cols + 1) * 6, rows * (th + 150) + (rows + 1) * 6), (0, 0, 0))
    for i, tile in enumerate(tiles):
        sheet.paste(tile, (6 + (i % cols) * (tw + 6), 6 + (i // cols) * (th + 156)))
    sheet.save(out, quality=88)
    print(out)


if __name__ == "__main__":
    main(sys.argv[1], sys.argv[2])
