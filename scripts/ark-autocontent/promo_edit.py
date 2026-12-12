#!/usr/bin/env python3
"""Promo edit engine (from lane C34-PROMO, used by C34-AUTOCONTENT's promo generator): one JSON edit -> a 1080x1920 30 fps mp4 with burned captions, mixed to -14 LUFS / -1.5 dBTP.

  python3 tools/edit.py edits/A.json [--only video|audio|mux] [--draft]

Passes (split because ffmpeg 9 here stalls when PNG overlays + long audio share one graph):
  1. each shot -> work/<name>/shot-NN.mp4 (cover / fit-on-blur / still with push-in), then concat
  2. text PNGs (PIL, Barlow Condensed) overlaid with enable windows -> picture.mp4 (no audio)
  3. audio: voice segments re-timed, music beds with fades, sfx, music ducked under the voice, two-pass loudnorm
  4. mux, strip metadata
Edit format: see edits/*.json. Times are seconds on the output timeline.
"""
import json, os, subprocess, sys, math, re
from PIL import Image, ImageDraw, ImageFont, ImageFilter

ROOT = os.environ.get("PROMO_ROOT", "/Users/lennybeadle/AnimalDex-work/c34-promo")
FONT_XB = os.path.join(os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__)))), "public/video-fonts/BarlowCondensed-ExtraBold.ttf")
FONT_SB = os.path.join(os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__)))), "public/video-fonts/BarlowCondensed-SemiBold.ttf")
LIME = (167, 244, 50)
FFMPEG = "/opt/homebrew/bin/ffmpeg"
W, H, FPS = 1080, 1920, 30


def run(cmd, quiet=True):
    if cmd and os.path.basename(cmd[0]) == "ffmpeg" and "-threads" not in cmd and cmd[-1] != "-":  # coordinator 12-12: -threads 4
        cmd = cmd[:1] + ["-filter_complex_threads", "4"] + cmd[1:-1] + ["-threads", "4", cmd[-1]]
    p = subprocess.run(cmd, capture_output=True, text=True)
    if p.returncode != 0:
        print(" ".join(cmd)[:2000]); print(p.stderr[-3000:]); sys.exit(1)
    return p.stderr


def probe_dur(f):
    return float(subprocess.check_output(["ffprobe", "-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", f]).strip())


def probe_size(f):
    s = subprocess.check_output(["ffprobe", "-v", "error", "-select_streams", "v:0", "-show_entries", "stream=width,height", "-of", "csv=p=0", f]).decode().strip().split(",")
    return int(s[0]), int(s[1])


# ---------------------------------------------------------------- shots

def shot_filter(s, sw, sh, dur):
    """Filter chain that turns the source into 1080x1920 for `dur` seconds."""
    fit = s.get("fit", "cover")
    z0, z1 = s.get("zoom", [1.0, 1.0])
    fx, fy = s.get("focus", [0.5, 0.5])
    grade = s.get("grade", "")
    speed = s.get("speed", 1.0)
    pre = []
    if speed != 1.0:
        pre.append(f"setpts=PTS/{speed}")
    pre.append(f"fps={FPS}")
    if s.get("src_crop"):  # [x,y,w,h] in source pixels
        x, y, w, h = s["src_crop"]; pre.append(f"crop={w}:{h}:{x}:{y}"); sw, sh = w, h
    frames = max(1, round(dur * FPS))
    # zoompan works on a 2x canvas so slow pushes don't jitter
    zexpr = f"{z0}+({z1}-{z0})*on/{frames}"
    def zp(cw, ch, ow, oh):
        return (f"zoompan=z='{zexpr}':x='({cw}-{cw}/zoom)*{fx}':y='({ch}-{ch}/zoom)*{fy}':d=1:s={ow}x{oh}:fps={FPS}")
    if fit == "cover":
        scale = max(2 * W / sw, 2 * H / sh)
        cw, ch = math.ceil(sw * scale / 2) * 2, math.ceil(sh * scale / 2) * 2
        cx = f"({cw}-{2*W})*{fx}"; cy = f"({ch}-{2*H})*{fy}"
        chain = pre + [f"scale={cw}:{ch}:flags=lanczos", f"crop={2*W}:{2*H}:{cx}:{cy}", zp(2 * W, 2 * H, W, H)]
        main = ",".join(chain)
    else:  # fit: the whole frame on a blurred, darkened copy of itself
        box = s.get("box", 0.92)
        scale = min(W * box / sw, H * box / sh)
        fw, fh = int(sw * scale) // 2 * 2, int(sh * scale) // 2 * 2
        bg = f"scale={W*2}:{H*2}:force_original_aspect_ratio=increase,crop={W*2}:{H*2},scale={W//4}:{H//4},boxblur=12:2,scale={W}:{H},eq=brightness=-0.18:saturation=0.8"
        fg = f"scale={fw}:{fh}:flags=lanczos"
        oy = s.get("fit_y", (H - fh) // 2)
        main = f"{','.join(pre)},split[a][b];[a]{bg}[bg];[b]{fg}[fg];[bg][fg]overlay={(W-fw)//2}:{oy},{zp(W, H, W, H)}"
    post = []
    if grade == "old":
        post += ["eq=saturation=0.78:contrast=0.96:gamma=1.04", "colorbalance=rs=0.06:gs=0.02:bs=-0.06:rm=0.04:bm=-0.04",
                 "noise=alls=9:allf=t", "vignette=PI/4.2"]
    elif grade == "moody":
        post += ["eq=saturation=0.72:contrast=1.08:brightness=-0.04", "colorbalance=rs=-0.03:bs=0.04:rh=0.03:bh=-0.02", "vignette=PI/4.5"]
    elif grade == "warm":
        post += ["eq=saturation=1.08:contrast=1.02", "colorbalance=rm=0.03:bm=-0.03"]
    elif grade == "dim":
        post += ["eq=brightness=-0.25:saturation=0.7"]
    if s.get("fade_in"):
        post.append(f"fade=t=in:st=0:d={s['fade_in']}")
    if s.get("fade_out"):
        post.append(f"fade=t=out:st={dur - s['fade_out']:.3f}:d={s['fade_out']}")
    post += ["setsar=1", "format=yuv420p"]
    return main + "," + ",".join(post)


def render_shot(s, out, draft):
    src = s["src"]
    dur = s["dur"]
    if src.endswith((".png", ".jpg", ".jpeg")):
        sw, sh = Image.open(src).size
        inp = ["-loop", "1", "-framerate", str(FPS), "-t", f"{dur + 0.5}", "-i", src]
    else:
        sw, sh = probe_size(src)
        sp = s.get("speed", 1.0)
        need = dur * sp
        inp = ["-ss", f"{s.get('in', 0)}", "-t", f"{need + 0.3}", "-i", src]
        if s.get("loop"):
            inp = ["-stream_loop", "-1"] + inp
    vf = shot_filter(s, sw, sh, dur)
    if s.get("freeze_after") is not None:  # hold the last frame
        vf += f",tpad=stop_mode=clone:stop_duration={dur}"
    cmd = [FFMPEG, "-v", "error", "-y"] + inp + ["-filter_complex", f"[0:v]{vf}[v]", "-map", "[v]", "-t", f"{dur:.3f}", "-an",
           "-c:v", "libx264", "-preset", "veryfast" if draft else "medium", "-crf", "20" if draft else "16", "-r", str(FPS), out]
    run(cmd)


# ---------------------------------------------------------------- text

def text_png(t, out):
    style = t.get("style", "cap")
    size = {"hook": 100, "cap": 74, "label": 54, "small": 40, "big": 132, "num": 230}[style]
    font = ImageFont.truetype(FONT_SB if style in ("small",) else FONT_XB, t.get("size", size))
    text = t["text"].upper() if t.get("upper") else t["text"]
    maxw = t.get("maxw", 900)
    # wrap
    lines = []
    for para in text.split("\n"):
        words, cur = para.split(" "), ""
        for w in words:
            trial = (cur + " " + w).strip()
            if font.getlength(trial.replace("*", "")) <= maxw or not cur:
                cur = trial
            else:
                lines.append(cur); cur = w
        lines.append(cur)
    stroke = t.get("stroke", {"hook": 9, "cap": 8, "label": 6, "small": 4, "big": 10, "num": 12}[style])
    asc, desc = font.getmetrics()
    lh = int((asc + desc) * t.get("leading", 1.0))
    pad = stroke + 16
    tw = int(max(font.getlength(l.replace("*", "")) for l in lines))
    img = Image.new("RGBA", (tw + 2 * pad, lh * len(lines) + 2 * pad), (0, 0, 0, 0))
    d = ImageDraw.Draw(img)
    color = tuple(t.get("color", (255, 255, 255)))
    boxed = t.get("box")
    if boxed:
        img = Image.new("RGBA", img.size, (0, 0, 0, 0)); d = ImageDraw.Draw(img)
        d.rectangle([0, 0, img.size[0], img.size[1]], fill=tuple(boxed))
        stroke = 0
    for i, line in enumerate(lines):
        lw = font.getlength(line.replace("*", ""))
        x = pad + (tw - lw) / 2 if t.get("align", "center") == "center" else pad
        y = pad + i * lh
        # *word* = lime
        hl = False
        for part in re.split(r"(\*)", line):
            if part == "*":
                hl = not hl; continue
            if not part: continue
            c = LIME if hl else color
            if stroke:
                d.text((x, y), part, font=font, fill=c, stroke_width=stroke, stroke_fill=(0, 0, 0, 255))
            else:
                d.text((x, y), part, font=font, fill=c)
            x += font.getlength(part)
    if t.get("shadow", style in ("hook", "big", "num")):
        sh = Image.new("RGBA", img.size, (0, 0, 0, 0))
        sh.paste((0, 0, 0, 110), mask=img.split()[3].filter(ImageFilter.GaussianBlur(10)))
        sh.alpha_composite(img); img = sh
    img.save(out)
    return img.size


def caption_chunks(words, max_words=3, max_chars=18, gap_break=0.35):
    """Group (word, start, end) into short caption chunks; break at punctuation and pauses."""
    chunks, cur = [], []
    for i, (w, s, e) in enumerate(words):
        if w in ("...",):
            if cur: chunks.append(cur); cur = []
            continue
        cur.append((w, s, e))
        txt = " ".join(x[0] for x in cur)
        nxt = words[i + 1] if i + 1 < len(words) else None
        brk = (len(cur) >= max_words or len(txt) >= max_chars or re.search(r"[.,!?…]$", w)
               or (nxt and nxt[1] - e > gap_break))
        if brk:
            chunks.append(cur); cur = []
    if cur: chunks.append(cur)
    return chunks


def retime(t, segs):
    for sg in segs:
        if sg["from"] - 0.02 <= t <= sg["to"] + 0.02:
            return sg["at"] + (t - sg["from"])
    return None


# ---------------------------------------------------------------- main

def main():
    edit = json.load(open(sys.argv[1]))
    only = sys.argv[sys.argv.index("--only") + 1] if "--only" in sys.argv else None
    draft = "--draft" in sys.argv
    name = edit["name"]
    wd = f"{ROOT}/work/{name}"; os.makedirs(wd, exist_ok=True)
    total = edit["dur"]
    segs = edit["audio"].get("voice", [])

    # ---- 1+2 picture
    if only in (None, "video"):
        files = []
        t = 0.0
        for i, s in enumerate(edit["shots"]):
            out = f"{wd}/shot-{i:02d}.mp4"
            render_shot(s, out, draft)
            files.append(out); t += s["dur"]
        if abs(t - total) > 0.05:
            print(f"warning: shots sum {t:.2f} vs dur {total}")
        lst = f"{wd}/concat.txt"
        open(lst, "w").write("".join(f"file '{f}'\n" for f in files))
        run([FFMPEG, "-v", "error", "-y", "-f", "concat", "-safe", "0", "-i", lst, "-c", "copy", f"{wd}/cut.mp4"])
        # text layers
        texts = list(edit.get("texts", []))
        cap = edit.get("captions")
        if cap:
            words = [tuple(w) for w in json.load(open(cap["words"]))]
            for w0 in cap.get("hide_words", []):
                pass
            for ch in caption_chunks(words, cap.get("max_words", 3), cap.get("max_chars", 18)):
                s0 = retime(ch[0][1], segs) if segs else ch[0][1]
                e0 = retime(ch[-1][2], segs) if segs else ch[-1][2]
                if s0 is None or e0 is None: continue
                txt = " ".join(x[0] for x in ch).replace("...", "…")
                for k, v in cap.get("replace", {}).items():
                    txt = txt.replace(k, v)
                if any(s0 < x[1] and s0 >= x[0] for x in cap.get("mute", [])):
                    continue
                texts.append({"text": txt, "start": s0 - 0.05, "end": e0 + 0.12, "style": "cap", "y": cap.get("y", 1300),
                              "upper": cap.get("upper", False), "color": cap.get("color", [255, 255, 255])})
            # no two captions at once: cut each at the next one's start
            capt = sorted([x for x in texts if x.get("style") == "cap"], key=lambda x: x["start"])
            for a, b in zip(capt, capt[1:]):
                if a["end"] > b["start"]: a["end"] = b["start"]
            for a, b in zip(capt, capt[1:]):  # bridge tiny gaps so captions don't flicker
                if 0 < b["start"] - a["end"] < 0.25: a["end"] = b["start"]
        ins, chain = [], []
        last = "[0:v]"
        for k, tx in enumerate(texts):
            png = f"{wd}/text-{k:03d}.png"
            tw, th = text_png(tx, png)
            x = tx.get("x", (W - tw) // 2)
            y = int(tx.get("y", 300) - th / 2)
            ins += ["-i", png]
            pop = tx.get("pop", tx.get("style") in ("hook", "big", "num"))
            lbl = f"[t{k}]"
            if pop:  # quick scale-in: 115% -> 100% over 0.14 s, via a scaled copy for the first frames
                chain.append(f"[{k+1}:v]format=rgba,fade=t=in:st={tx['start']:.3f}:d=0.08:alpha=1{lbl}")
            else:
                chain.append(f"[{k+1}:v]format=rgba{lbl}")
            nxt = f"[v{k}]"
            chain.append(f"{last}{lbl}overlay={x}:{y}:enable='between(t,{tx['start']:.3f},{tx['end']:.3f})'{nxt}")
            last = nxt
        # PNG inputs need a timeline for fades: loop them
        ins2 = []
        for j in range(0, len(ins), 2):
            ins2 += ["-loop", "1", "-framerate", str(FPS), "-t", f"{total}", "-i", ins[j + 1]]
        fc = ";".join(chain) if chain else "[0:v]null[v0]"
        if not chain: last = "[v0]"
        open(f"{wd}/overlay.fc", "w").write(fc)
        run([FFMPEG, "-v", "error", "-y", "-i", f"{wd}/cut.mp4"] + ins2 + ["-/filter_complex", f"{wd}/overlay.fc", "-map", last,
             "-t", f"{total}", "-c:v", "libx264", "-preset", "veryfast" if draft else "slow", "-crf", "20" if draft else "17",
             "-pix_fmt", "yuv420p", "-r", str(FPS), f"{wd}/picture.mp4"])

    # ---- 3 audio
    if only in (None, "audio"):
        a = edit["audio"]
        ins, parts, k = [], [], 0
        voice_labels = []
        for sg in segs:
            ins += ["-i", sg.get("file", a["voice_file"])]
            vol = sg.get("vol", 1.0)
            parts.append(f"[{k}:a]atrim={sg['from']:.3f}:{sg['to']:.3f},asetpts=PTS-STARTPTS,afade=t=in:d=0.02,afade=t=out:st={max(0, sg['to']-sg['from']-0.04):.3f}:d=0.04,volume={vol},adelay={int(sg['at']*1000)}:all=1,apad=whole_dur={total}[vo{k}]")
            voice_labels.append(f"[vo{k}]"); k += 1
        music_labels = []
        for m in a.get("music", []):
            ins += ["-i", m["file"]]
            d = m["dur"]
            f = f"[{k}:a]atrim={m.get('from',0):.3f}:{m.get('from',0)+d:.3f},asetpts=PTS-STARTPTS,volume={m.get('vol',0.3)}"
            if m.get("fadein"): f += f",afade=t=in:d={m['fadein']}"
            if m.get("fadeout"): f += f",afade=t=out:st={d - m['fadeout']:.3f}:d={m['fadeout']}"
            f += f",adelay={int(m['at']*1000)}:all=1,apad=whole_dur={total}[mu{k}]"
            parts.append(f); music_labels.append(f"[mu{k}]"); k += 1
        sfx_labels = []
        for s in a.get("sfx", []):
            if s["file"].startswith("synth:"):
                kind = s["file"][6:]
                if kind == "tap":
                    ins += ["-f", "lavfi", "-t", "0.06", "-i", "sine=f=2400:r=48000"]
                    ff = f"[{k}:a]afade=t=out:st=0.005:d=0.05,volume=0.5"
                elif kind == "pop":
                    ins += ["-f", "lavfi", "-t", "0.12", "-i", "sine=f=880:r=48000"]
                    ff = f"[{k}:a]afade=t=in:d=0.005,afade=t=out:st=0.01:d=0.1,volume=0.4"
                elif kind == "riser":
                    ins += ["-f", "lavfi", "-t", f"{s.get('len',1.5)}", "-i", "anoisesrc=c=pink:r=48000:a=0.5"]
                    ff = f"[{k}:a]highpass=f=800,afade=t=in:d={s.get('len',1.5)*0.9},afade=t=out:st={s.get('len',1.5)-0.05}:d=0.05"
                else:
                    raise SystemExit("unknown synth " + kind)
            else:
                ins += ["-i", s["file"]]
                ff = f"[{k}:a]atrim={s.get('from',0)}:{s.get('from',0)+s.get('len',30)},asetpts=PTS-STARTPTS"
                if s.get("fadein"): ff += f",afade=t=in:d={s['fadein']}"
                if s.get("fadeout"): ff += f",afade=t=out:st={s.get('len',30)-s['fadeout']:.3f}:d={s['fadeout']}"
            parts.append(f"{ff},aformat=sample_rates=48000:channel_layouts=stereo,volume={s.get('vol',0.6)},adelay={int(s['at']*1000)}:all=1,apad=whole_dur={total}[fx{k}]")
            sfx_labels.append(f"[fx{k}]"); k += 1
        # normalise formats
        def fmt(lbls, tag):
            out = []
            for i, l in enumerate(lbls):
                parts.append(f"{l}aformat=sample_rates=48000:channel_layouts=stereo[{tag}{i}]"); out.append(f"[{tag}{i}]")
            return out
        vl, ml, sl = fmt(voice_labels, "V"), fmt(music_labels, "M"), fmt(sfx_labels, "S")
        if vl:
            parts.append(f"{''.join(vl)}amix=inputs={len(vl)}:normalize=0,atrim=0:{total}[voice]")
        if ml:
            parts.append(f"{''.join(ml)}amix=inputs={len(ml)}:normalize=0,atrim=0:{total}[music]")
            if vl:
                parts.append("[voice]asplit[voice][sc]")
                parts.append(f"[music][sc]sidechaincompress=threshold=0.03:ratio={a.get('duck_ratio',5)}:attack=20:release=350[music]")
        mixin = (["[voice]"] if vl else []) + (["[music]"] if ml else []) + sl
        parts.append(f"{''.join(mixin)}amix=inputs={len(mixin)}:normalize=0,atrim=0:{total},afade=t=out:st={total-0.6:.3f}:d=0.6[mix]")
        fc = ";".join(parts)
        open(f"{wd}/audio.fc", "w").write(fc)
        run([FFMPEG, "-v", "error", "-y"] + ins + ["-/filter_complex", f"{wd}/audio.fc", "-map", "[mix]", "-ar", "48000", "-c:a", "pcm_s24le", f"{wd}/mix.wav"])
        # two-pass loudnorm
        st = run([FFMPEG, "-hide_banner", "-y", "-i", f"{wd}/mix.wav", "-af", "loudnorm=I=-14:TP=-1.5:LRA=11:print_format=json", "-f", "null", "-"])
        js = json.loads(st[st.rindex("{"):st.rindex("}") + 1])
        ln = (f"loudnorm=I=-14:TP=-1.5:LRA=11:measured_I={js['input_i']}:measured_TP={js['input_tp']}:measured_LRA={js['input_lra']}"
              f":measured_thresh={js['input_thresh']}:offset={js['target_offset']}:linear=true")
        run([FFMPEG, "-v", "error", "-y", "-i", f"{wd}/mix.wav", "-af", ln + ",aresample=48000", "-c:a", "pcm_s24le", f"{wd}/master.wav"])

    # ---- 4 mux
    if only in (None, "mux", "audio", "video"):
        if os.path.exists(f"{wd}/picture.mp4") and os.path.exists(f"{wd}/master.wav"):
            out = edit.get("out", f"{ROOT}/out/{name}.mp4"); os.makedirs(os.path.dirname(out), exist_ok=True)
            run([FFMPEG, "-v", "error", "-y", "-i", f"{wd}/picture.mp4", "-i", f"{wd}/master.wav", "-map", "0:v", "-map", "1:a",
                 "-c:v", "copy", "-c:a", "aac", "-b:a", "256k", "-ar", "48000", "-shortest", "-map_metadata", "-1",
                 "-metadata:s:v", "handler_name=", "-metadata:s:a", "handler_name=", "-movflags", "+faststart", out])
            st = run([FFMPEG, "-hide_banner", "-i", out, "-af", "ebur128=peak=true", "-f", "null", "-"])
            summ = st[st.rfind("Summary:"):]
            I = re.search(r"I:\s+(-?[\d.]+) LUFS", summ); P = re.search(r"Peak:\s+(-?[\d.]+) dBFS", summ)
            print(f"{out}: {probe_dur(out):.2f}s  I={I.group(1) if I else '?'} LUFS  truePeak={P.group(1) if P else '?'} dBTP")


if __name__ == "__main__":
    main()
