"""Hook media (lane C34-HOOKS): frames, contact sheets, motion energy, the hook's text plate, the 0–5 s render, and the
measurements QC needs. ffmpeg here has no drawtext: text is a PIL plate overlaid as a PNG.

Output of render_hook: picture.mp4 (1080×1920, 30 fps, no audio, text burned in), audio.wav (48 kHz stereo stem of the
hook's own sound: impact/call/whoosh + the spoken line), segment.mp4 (both muxed, for QC and for flows that just
concatenate).
"""
import json, math, os, re, subprocess
from PIL import Image, ImageDraw, ImageFilter, ImageFont

FFMPEG = "/opt/homebrew/bin/ffmpeg"
FFPROBE = "/opt/homebrew/bin/ffprobe"
W, H, FPS = 1080, 1920, 30
REPO = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
FONT_XB = f"{REPO}/public/video-fonts/BarlowCondensed-ExtraBold.ttf"
LIME = (167, 244, 50)
# Safe area on a 9:16 short (TikTok/Reels/Shorts UI): keep text out of the top 220, bottom 380 and right 140 px.
SAFE = {"top": 220, "bottom": 380, "left": 70, "right": 140}
CAPTION_SIZE = 168          # Barlow Condensed ExtraBold: cap height ≈ 0.7 × size ≈ 118 px
MIN_CAP_HEIGHT = 90
MIN_FONT = 136              # cap height ≈ 0.667 × size → 90 px


FF_THREADS = os.environ.get("HOOKS_FF_THREADS", "4")  # coordinator 12-12 (Mac load): every encode -threads 4, niced


def ff_threads(cmd):
    """ffmpeg commands get -filter_complex_threads/-threads N (encoder side, just before the output file)."""
    cmd = [str(c) for c in cmd]
    if cmd and os.path.basename(cmd[0]) == "ffmpeg" and "-threads" not in cmd:
        cmd = cmd[:1] + ["-filter_complex_threads", FF_THREADS] + cmd[1:-1] + ["-threads", FF_THREADS, cmd[-1]]
    return cmd


def run(cmd, check=True):
    cmd = ff_threads(cmd)
    p = subprocess.run(cmd, capture_output=True, text=True)
    if check and p.returncode != 0:
        raise RuntimeError(f"{' '.join(str(c) for c in cmd)[:600]}\n{p.stderr[-1500:]}")
    return p


def probe(path):
    d = json.loads(run([FFPROBE, "-v", "error", "-show_entries", "stream=codec_type,width,height,r_frame_rate:format=duration", "-of", "json", path]).stdout)
    v = next((s for s in d["streams"] if s["codec_type"] == "video"), None)
    return {"dur": float(d["format"].get("duration") or 0), "w": v and v["width"], "h": v and v["height"],
            "audio": any(s["codec_type"] == "audio" for s in d["streams"])}


def is_still(path):
    return path.lower().endswith((".png", ".jpg", ".jpeg", ".webp"))


def frame_at(path, t, out, width=None):
    if is_still(path):
        im = Image.open(path).convert("RGB")
        if width:
            im = im.resize((width, round(im.height * width / im.width)))
        im.save(out)
        return out
    vf = ["-vf", (f"scale={width}:-2," if width else "") + "format=yuvj420p"]
    for back in (0.0, 0.15, 0.4, 1.0):  # (a seek at the very end can return no frame: step back)
        if os.path.exists(out):
            os.remove(out)
        run([FFMPEG, "-v", "error", "-y", "-ss", f"{max(0, t - back):.3f}", "-i", path, "-frames:v", "1"] + vf + ["-q:v", "3", "-update", "1", out])
        if os.path.exists(out):
            return out
    raise RuntimeError(f"no frame at {t} in {path}")


def contact_sheet(path, t0, t1, out, n=12, cols=4, width=300, label=""):
    """n frames from [t0, t1] in a labelled grid (the brainstorm's view of a source)."""
    ts = [t0 + (t1 - t0) * i / max(1, n - 1) for i in range(n)] if not is_still(path) else [0.0]
    tiles = []
    tmp = out + ".f.jpg"
    for t in ts:
        frame_at(path, t, tmp, width)
        tiles.append((t, Image.open(tmp).convert("RGB")))
    os.remove(tmp)
    tw, th = tiles[0][1].size
    rows = math.ceil(len(tiles) / cols)
    sheet = Image.new("RGB", (cols * tw, rows * (th + 26) + 34), (16, 16, 16))
    d = ImageDraw.Draw(sheet)
    f = ImageFont.truetype(FONT_XB, 22)
    d.text((8, 4), label[:90], font=f, fill=(255, 255, 255))
    for i, (t, im) in enumerate(tiles):
        x, y = (i % cols) * tw, 34 + (i // cols) * (th + 26)
        sheet.paste(im, (x, y + 26))
        d.text((x + 6, y + 2), f"t={t:.1f}s" if not is_still(path) else "photo", font=f, fill=(167, 244, 50))
    sheet.save(out, quality=82)
    return out, ts


def motion_profile(path, t0=0.0, t1=None, step=0.25, width=270):
    """Mean absolute luma difference between consecutive frames (0–255), per `step` window. Pure measurement."""
    if is_still(path):
        return []
    dur = probe(path)["dur"]
    t1 = min(t1 if t1 is not None else dur, dur)
    p = run([FFMPEG, "-hide_banner", "-nostats", "-ss", f"{t0:.3f}", "-t", f"{max(0.1, t1 - t0):.3f}", "-i", path, "-vf",
             f"scale={width}:-2,format=gray,tblend=all_mode=difference,signalstats,metadata=print:key=lavfi.signalstats.YAVG",
             "-f", "null", "-"], check=False)
    vals = [float(x) for x in re.findall(r"lavfi\.signalstats\.YAVG=([\d.]+)", p.stderr)]
    fps = max(1, round(len(vals) / max(0.1, t1 - t0)))
    per = max(1, round(step * fps))
    return [{"t": round(t0 + i * step, 2), "motion": round(sum(vals[k:k + per]) / max(1, len(vals[k:k + per])), 2)}
            for i, k in enumerate(range(0, len(vals), per))]


def motion_energy(path, t0, t1):
    prof = motion_profile(path, t0, t1, step=max(0.05, t1 - t0))
    return prof[0]["motion"] if prof else 0.0


def luma(path, t=0.0):
    p = run([FFMPEG, "-hide_banner", "-nostats", "-ss", f"{t:.3f}", "-i", path, "-frames:v", "1", "-vf", "signalstats,metadata=print", "-f", "null", "-"], check=False)
    g = lambda k: float((re.search(rf"{k}=([\d.]+)", p.stderr) or [0, 0])[1])
    return {"ymin": g("YMIN"), "ymax": g("YMAX"), "yavg": g("YAVG")}


def audio_head_peak(path, seconds=0.3):
    """Peak level (dBFS) of the first `seconds` of a file's audio; -inf when silent or none."""
    p = run([FFMPEG, "-hide_banner", "-nostats", "-t", f"{seconds}", "-i", path, "-vn", "-af", "astats=metadata=0", "-f", "null", "-"], check=False)
    m = re.findall(r"Peak level dB:\s*(-?[\d.]+|-inf)", p.stderr)
    return max((float(x) for x in m if x != "-inf"), default=float("-inf"))


# ---------------------------------------------------------------- text plate

def caption_plate(text, out, size=CAPTION_SIZE, maxw=None):
    """The hook caption: huge Barlow Condensed ExtraBold, white with a black stroke, *one accent word* in lime, at most 2
    lines. Returns (w, h, cap_height_px, lines)."""
    maxw = maxw or (W - SAFE["left"] - SAFE["right"])
    text = text.strip().upper()
    while True:
        font = ImageFont.truetype(FONT_XB, size)
        lines, cur = [], ""
        for w in text.split():
            trial = (cur + " " + w).strip()
            if font.getlength(trial.replace("*", "")) <= maxw or not cur:
                cur = trial
            else:
                lines.append(cur); cur = w
        lines.append(cur)
        if len(lines) <= 2 or size <= MIN_FONT:   # (never below the 90 px cap height: a third line instead)
            break
        size -= 8
    stroke = max(8, size // 14)
    asc, desc = font.getmetrics()
    lh = int((asc + desc) * 0.92)
    pad = stroke + 18
    tw = int(max(font.getlength(l.replace("*", "")) for l in lines))
    img = Image.new("RGBA", (tw + 2 * pad, lh * len(lines) + 2 * pad), (0, 0, 0, 0))
    d = ImageDraw.Draw(img)
    for i, line in enumerate(lines):
        x = pad + (tw - font.getlength(line.replace("*", ""))) / 2
        y = pad + i * lh
        hl = False
        for part in re.split(r"(\*)", line):
            if part == "*":
                hl = not hl; continue
            if part:
                d.text((x, y), part, font=font, fill=LIME if hl else (255, 255, 255), stroke_width=stroke, stroke_fill=(0, 0, 0, 255))
                x += font.getlength(part)
    sh = Image.new("RGBA", img.size, (0, 0, 0, 0))
    sh.paste((0, 0, 0, 120), mask=img.split()[3].filter(ImageFilter.GaussianBlur(12)))
    sh.alpha_composite(img)
    sh.save(out)
    bbox = font.getbbox("H")
    return sh.size[0], sh.size[1], bbox[3] - bbox[1], lines


def caption_y(h, place="upper"):
    """Top y of the caption plate: upper third (below the platform's top bar) unless the subject needs it lower."""
    if place == "lower":
        return H - SAFE["bottom"] - h - 120
    return SAFE["top"] + 150


# ---------------------------------------------------------------- frame-1 mock (for the judge)

def mock_frame(src_path, t, focus, zoom, caption, out, width=360):
    """What frame 1 would look like: the source at t, cropped 9:16 around focus at zoom, the caption on top. Small."""
    tmp = out + ".src.jpg"
    frame_at(src_path, t, tmp)
    im = Image.open(tmp).convert("RGB")
    os.remove(tmp)
    sw, sh = im.size
    # 9:16 crop of the source at `zoom` around focus
    ch = sh / max(1.0, zoom) if sw / sh >= 9 / 16 else (sw * 16 / 9) / max(1.0, zoom)
    cw = ch * 9 / 16
    if cw > sw:
        cw = sw / max(1.0, zoom); ch = cw * 16 / 9
    fx, fy = focus
    x0 = min(max(0, fx * sw - cw / 2), sw - cw)
    y0 = min(max(0, fy * sh - ch / 2), sh - ch)
    im = im.crop((int(x0), int(y0), int(x0 + cw), int(y0 + ch))).resize((W, H), Image.LANCZOS)
    if caption:
        plate = out + ".cap.png"
        pw, ph, _, _ = caption_plate(caption, plate)
        p = Image.open(plate)
        im.paste(p, ((W - pw) // 2, caption_y(ph)), p)
        os.remove(plate)
    im.resize((width, round(width * H / W))).save(out, quality=85)
    return out


def grid(paths, out, cols=5, label_fn=None):
    ims = [Image.open(p).convert("RGB") for p in paths]
    tw, th = ims[0].size
    rows = math.ceil(len(ims) / cols)
    g = Image.new("RGB", (cols * tw, rows * (th + 30)), (12, 12, 12))
    d = ImageDraw.Draw(g)
    f = ImageFont.truetype(FONT_XB, 26)
    for i, im in enumerate(ims):
        x, y = (i % cols) * tw, (i // cols) * (th + 30)
        g.paste(im, (x, y + 30))
        d.text((x + 6, y + 2), label_fn(i) if label_fn else f"#{i}", font=f, fill=(167, 244, 50))
    g.save(out, quality=82)
    return out


# ---------------------------------------------------------------- render

def _crop_expr(sw, sh, focus, z0, z1, dur, shake_at=None):
    """ffmpeg filters: cover-crop the source to 9:16 on a 2× canvas, then zoompan from z0 to z1 around focus."""
    scale = max(2 * W / sw, 2 * H / sh)
    cw, ch = math.ceil(sw * scale / 2) * 2, math.ceil(sh * scale / 2) * 2
    fx, fy = focus
    cx = int(max(0, min(cw - 2 * W, cw * fx - W)))
    cy = int(max(0, min(ch - 2 * H, ch * fy - H)))
    # (after the cover crop, the subject sits at the crop-relative focus; the zoom centres on it)
    fx = min(1.0, max(0.0, (cw * fx - cx) / (2 * W) if cw > 2 * W else fx))
    fy = min(1.0, max(0.0, (ch * fy - cy) / (2 * H) if ch > 2 * H else fy))
    frames = max(1, round(dur * FPS))
    # ease-out zoom (fast at first): z0 + (z1-z0)*(1-(1-p)^3)
    zexpr = f"{z0}+({z1}-{z0})*(1-pow(1-min(1,on/{frames}),3))"
    xs = f"(iw-iw/zoom)*{fx}"
    ys = f"(ih-ih/zoom)*{fy}"
    if shake_at is not None:
        f0 = round(shake_at * FPS)
        amp = "18*exp(-(on-%d)/5)*gte(on,%d)" % (f0, f0)
        xs = f"{xs}+{amp}*sin(on*2.1)"
        ys = f"{ys}+{amp}*cos(on*2.7)"
    return [f"scale={cw}:{ch}:flags=lanczos", f"crop={2*W}:{2*H}:{cx}:{cy}",
            f"zoompan=z='{zexpr}':x='max(0,{xs})':y='max(0,{ys})':d=1:s={W}x{H}:fps={FPS}"]


def _pw(keys, fps=FPS):
    """A piecewise-linear ffmpeg expression in `on` (output frame) through keys [(t, value)]."""
    keys = sorted(keys)
    if len(keys) == 1:
        return f"{keys[0][1]:.2f}"
    expr = f"{keys[-1][1]:.2f}"
    for (t0, v0), (t1, v1) in reversed(list(zip(keys, keys[1:]))):
        f0, f1 = t0 * fps, max(t0 * fps + 1, t1 * fps)
        expr = f"if(lt(on,{f1:.1f}),{v0:.2f}+({v1 - v0:.2f})*max(0,on-{f0:.1f})/{f1 - f0:.1f},{expr})"
    return expr


ZMAX = 3.2  # beyond this the upscale gets soft


def _track_chain(sw, sh, plan, dur):
    """Cover-crop + zoompan that follow the tracked subject: the target (head for close framings, else the body pulled
    toward the head) sits at 50 % across and 58 % down (clear of the caption), zoom capped so the subject fits."""
    tr = plan["track"]
    keys = tr["keys"]
    if len(keys) >= 3:  # light smoothing of the model's boxes
        sm = []
        for i, k in enumerate(keys):
            nb = keys[max(0, i - 1):i + 2]
            sm.append({**k, **{f: sum(x[f] for x in nb) / len(nb) for f in ("cx", "cy", "hx", "hy")}})
        keys = sm
    scale = max(2 * W / sw, 2 * H / sh)
    cw, ch = math.ceil(sw * scale / 2) * 2, math.ceil(sh * scale / 2) * 2
    close = tr.get("close")
    tgt = [((k["hx"], k["hy"]) if close else (k["cx"] * 0.7 + k["hx"] * 0.3, k["cy"] * 0.7 + k["hy"] * 0.3)) for k in keys]
    mx = sum(x for x, _ in tgt) / len(tgt) * cw
    my = sum(y for _, y in tgt) / len(tgt) * ch
    ox = int(max(0, min(cw - 2 * W, mx - W)))
    oy = int(max(0, min(ch - 2 * H, my - H)))
    z0, z1 = plan["zoom"]
    # The planned move (z0 -> z1, ease-out), clamped per tracked key: floored so the subject is big in EVERY frame
    # (body >= ~62 % of the frame width or >= ~50 % of its height, head for close framings), capped so it still fits.
    # Outlier boxes (one bad vision box) are replaced by the median so they can't yank the zoom.
    med = lambda v: sorted(v)[len(v) // 2]
    caps, needs = [], []
    for k in keys:
        need_h = (k["hh"] * 1.6 if close else k["bh"] * 1.08) * ch   # canvas px that must stay in view
        need_w = (k["hh"] * 1.6 if close else k["bw"] * 1.04) * cw
        caps.append(min(0.95 * 2 * H / max(1.0, need_h), 0.95 * 2 * W / max(1.0, need_w)))
        big_w = 0.62 * 2 * W / max(1.0, (k["hh"] * 2.2 if close else k["bw"]) * cw)
        big_h = 0.50 * 2 * H / max(1.0, (k["hh"] * 2.2 if close else k["bh"]) * ch)
        needs.append(min(big_w, big_h))
    mc, mn = med(caps), med(needs)
    caps = [max(1.0, min(ZMAX, c if c >= 0.6 * mc else mc)) for c in caps]
    floors = [min(c, n if n <= 1.7 * mn else mn) for c, n in zip(caps, needs)]
    z0, z1 = min(max(z0, 1.0), ZMAX), min(max(z1, 1.0), ZMAX)
    # zoom(t) = ideal(t) * move(t): ideal keeps the subject big in every frame, move is the planned push/pull kept to
    # at least 25 % travel (front-loaded: cubic ease over the first ~2 s) so the picture is never static; capped to fit.
    push = z1 >= z0
    mag = min(2.0, max(1.35, (z1 / z0) if push else (z0 / z1)))
    lead = z0 if push else z1
    ideals = [max(1.0, min(max(f, lead), c / mag)) for f, c in zip(floors, caps)]
    if tr.get("debug") is not None:
        tr["debug"].update(caps=[round(c, 2) for c in caps], floors=[round(f, 2) for f in floors], ideals=[round(i, 2) for i in ideals],
                           mag=round(mag, 2), push=push)
    ease = f"(1-pow(1-min(1,on/{max(1, round(min(dur, 2.0) * FPS))}),3))"
    move = f"(1+{mag - 1:.3f}*{ease})" if push else f"({mag:.3f}-{mag - 1:.3f}*{ease})"
    # (ideal <= cap/mag keeps the subject inside the frame whenever there is room; when it already fills the frame the
    # guaranteed move wins over the fit cap: a little crop beats a frozen picture)
    zexpr = f"max(1,min({ZMAX},({_pw([(k['o'], i) for k, i in zip(keys, ideals)])})*{move}))"
    tx = _pw([(k["o"], x * cw - ox) for k, (x, _) in zip(keys, tgt)])
    ty = _pw([(k["o"], y * ch - oy) for k, (_, y) in zip(keys, tgt)])
    xs = f"({tx})-0.5*iw/zoom"
    ys = f"({ty})-0.58*ih/zoom"
    if plan.get("shake_at") is not None:
        f0 = round(plan["shake_at"] * FPS)
        amp = "18*exp(-(on-%d)/5)*gte(on,%d)" % (f0, f0)
        xs = f"{xs}+{amp}*sin(on*2.1)"
        ys = f"{ys}+{amp}*cos(on*2.7)"
    return [f"scale={cw}:{ch}:flags=lanczos", f"crop={2*W}:{2*H}:{ox}:{oy}",
            f"zoompan=z='{zexpr}':x='max(0,min(iw-iw/zoom,{xs}))':y='max(0,min(ih-ih/zoom,{ys}))':d=1:s={W}x{H}:fps={FPS}"]


def render_picture(src, plan, out, workdir):
    """The hook's picture: source steps (each [start, seconds] at a speed), cropped/zoomed, caption burned in.
    plan: {start_s, ramp:[{src_seconds, speed}], focus:[x,y], zoom:[z0,z1], shake:bool, caption, caption_place}."""
    os.makedirs(workdir, exist_ok=True)
    focus, (z0, z1) = plan["focus"], plan["zoom"]
    if is_still(src):
        dur = round(sum(s["src_seconds"] / s["speed"] for s in plan["ramp"]), 3)
        sw, sh = Image.open(src).size
        chain = _track_chain(sw, sh, plan, dur) if plan.get("track") else _crop_expr(sw, sh, focus, z0, z1, dur, shake_at=plan.get("shake_at"))
        run([FFMPEG, "-v", "error", "-y", "-loop", "1", "-framerate", str(FPS), "-t", f"{dur + 0.3}", "-i", src, "-filter_complex",
             f"[0:v]fps={FPS},{','.join(chain)},setsar=1,format=yuv420p[v]", "-map", "[v]", "-t", f"{dur:.3f}", "-an",
             "-c:v", "libx264", "-preset", "medium", "-crf", "16", f"{workdir}/raw.mp4"])
    else:
        info = probe(src)
        sw, sh = info["w"], info["h"]
        need = sum(st["src_seconds"] for st in plan["ramp"])
        t0 = plan["start_s"]
        if info["dur"] and t0 + need > info["dur"] - 0.08:  # the ramp must fit inside the source: slide it earlier
            t0 = max(0.0, info["dur"] - need - 0.08)
        parts, t, total = [], t0, 0.0
        for i, st in enumerate(plan["ramp"]):
            seg = f"{workdir}/step-{i}.mp4"
            sp = st["speed"]
            out_d = st["src_seconds"] / sp
            vf = [f"setpts=PTS/{sp}"]
            if sp < 0.7 and os.environ.get("HOOKS_MINTERP") == "1":  # motion-compensated in-betweens: heavy, off by default (coordinator 12-12)
                vf.append(f"minterpolate=fps={FPS}:mi_mode=mci:mc_mode=aobmc:me_mode=bidir:vsbmc=1")
            vf.append(f"fps={FPS}")
            run([FFMPEG, "-v", "error", "-y", "-ss", f"{t:.3f}", "-t", f"{st['src_seconds'] + 0.05:.3f}", "-i", src,
                 "-vf", ",".join(vf), "-t", f"{out_d:.3f}", "-an", "-c:v", "libx264", "-preset", "veryfast", "-crf", "12", seg])
            parts.append(seg)
            t += st["src_seconds"]
            total += out_d
        lst = f"{workdir}/steps.txt"
        open(lst, "w").write("".join(f"file '{p}'\n" for p in parts))
        run([FFMPEG, "-v", "error", "-y", "-f", "concat", "-safe", "0", "-i", lst, "-c", "copy", f"{workdir}/steps.mp4"])
        dur = round(total, 3)
        chain = _track_chain(sw, sh, plan, dur) if plan.get("track") else _crop_expr(sw, sh, focus, z0, z1, dur, shake_at=plan.get("shake_at"))
        run([FFMPEG, "-v", "error", "-y", "-i", f"{workdir}/steps.mp4", "-filter_complex",
             f"[0:v]fps={FPS},{','.join(chain)},setsar=1,format=yuv420p[v]", "-map", "[v]", "-t", f"{dur:.3f}", "-an",
             "-c:v", "libx264", "-preset", "medium", "-crf", "16", f"{workdir}/raw.mp4"])
    if plan.get("freeze"):  # freeze-burst: frame 1 held under a white flash, then the motion bursts
        fz = float(plan["freeze"])
        run([FFMPEG, "-v", "error", "-y", "-i", f"{workdir}/raw.mp4", "-vf", f"tpad=start_mode=clone:start_duration={fz},fade=t=in:st=0:d=0.14:color=white",
             "-c:v", "libx264", "-preset", "medium", "-crf", "16", f"{workdir}/raw-fz.mp4"])
        os.replace(f"{workdir}/raw-fz.mp4", f"{workdir}/raw.mp4")
        dur = round(dur + fz, 3)
    grade = plan.get("grade", "punch")
    gr = {"punch": "eq=contrast=1.08:saturation=1.12,unsharp=5:5:0.6", "none": "null"}.get(grade, "null")
    if grade == "punch":  # night/dark footage (avg luma < 45) is lifted so the subject reads on a phone
        ya = luma(f"{workdir}/raw.mp4", min(0.5, dur / 2))["yavg"]
        if ya < 45:
            gr = f"eq=gamma={min(1.8, 1.0 + (45 - ya) / 40):.2f}:contrast=1.1:saturation=1.15,unsharp=5:5:0.6"
    cap = plan.get("caption") or ""
    real = probe(f"{workdir}/raw.mp4")["dur"]
    if real and real < dur - 0.1:  # never claim more picture than was rendered
        dur = round(real, 3)
    info = {"dur": dur, "cap_height": 0, "lines": []}
    if cap:
        plate = f"{workdir}/caption.png"
        pw, ph, caph, lines = caption_plate(cap, plate)
        y = caption_y(ph, plan.get("caption_place", "upper"))
        info.update(cap_height=caph, lines=lines, cap_box=[(W - pw) // 2, y, pw, ph])
        run([FFMPEG, "-v", "error", "-y", "-i", f"{workdir}/raw.mp4", "-loop", "1", "-framerate", str(FPS), "-t", f"{dur}", "-i", plate,
             "-filter_complex", f"[0:v]{gr}[b];[b][1:v]overlay={(W - pw) // 2}:{y}:shortest=1,format=yuv420p[v]", "-map", "[v]",
             "-t", f"{dur:.3f}", "-c:v", "libx264", "-preset", "medium", "-crf", "16", "-r", str(FPS), out])
    else:
        run([FFMPEG, "-v", "error", "-y", "-i", f"{workdir}/raw.mp4", "-vf", f"{gr},format=yuv420p", "-c:v", "libx264", "-preset", "medium", "-crf", "16", out])
    return info


def peak_offset(path, within=3.0):
    """Seconds from the start of a sound file to its loudest sample (within the first `within` s)."""
    import array
    raw = subprocess.run([FFMPEG, "-v", "error", "-t", f"{within}", "-i", path, "-ac", "1", "-ar", "8000", "-f", "s16le", "-"], capture_output=True).stdout
    a = array.array("h", raw)
    if not a:
        return 0.0
    i = max(range(len(a)), key=lambda k: abs(a[k]))
    return i / 8000.0


def render_audio(dur, layers, out, src_audio=None):
    """The hook's sound stem: layers [{file, at, from, len, vol}] (impact/call/whoosh/voice), optional source ambience.
    Peak-normalised to about -3 dBFS so frame 1 is never quiet; the flow's own mix sets the final loudness."""
    ins, parts = [], []
    k = 0
    for L in layers:
        ins += ["-i", L["file"]]
        parts.append(f"[{k}:a]atrim={L.get('from', 0):.3f}:{L.get('from', 0) + L.get('len', dur):.3f},asetpts=PTS-STARTPTS,"
                     f"aformat=sample_rates=48000:channel_layouts=stereo,afade=t=out:st={max(0.05, L.get('len', dur) - 0.12):.3f}:d=0.12,"
                     f"volume={L.get('vol', 1.0)},adelay={int(L.get('at', 0) * 1000)}:all=1,apad=whole_dur={dur}[a{k}]")
        k += 1
    if src_audio:
        ins += ["-i", src_audio["file"]]
        parts.append(f"[{k}:a]atrim={src_audio['from']:.3f}:{src_audio['from'] + dur:.3f},asetpts=PTS-STARTPTS,aformat=sample_rates=48000:channel_layouts=stereo,"
                     f"volume={src_audio.get('vol', 0.5)},apad=whole_dur={dur}[a{k}]")
        k += 1
    if not k:
        run([FFMPEG, "-v", "error", "-y", "-f", "lavfi", "-t", f"{dur}", "-i", "anullsrc=r=48000:cl=stereo", out])
        return out
    parts.append(f"{''.join(f'[a{i}]' for i in range(k))}amix=inputs={k}:normalize=0,atrim=0:{dur:.3f}[m]")
    raw = out + ".raw.wav"
    run([FFMPEG, "-v", "error", "-y"] + ins + ["-filter_complex", ";".join(parts), "-map", "[m]", "-ar", "48000", "-c:a", "pcm_s24le", raw])
    p = run([FFMPEG, "-hide_banner", "-nostats", "-i", raw, "-af", "astats=metadata=0", "-f", "null", "-"], check=False)
    pk = max((float(x) for x in re.findall(r"Peak level dB:\s*(-?[\d.]+)", p.stderr)), default=-3.0)
    run([FFMPEG, "-v", "error", "-y", "-i", raw, "-af", f"volume={-3.0 - pk:.2f}dB,alimiter=limit=0.89", "-c:a", "pcm_s24le", out])
    os.remove(raw)
    return out


def mux(picture, audio, out):
    run([FFMPEG, "-v", "error", "-y", "-i", picture, "-i", audio, "-map", "0:v", "-map", "1:a", "-c:v", "copy", "-c:a", "aac", "-b:a", "256k",
         "-shortest", "-map_metadata", "-1", "-movflags", "+faststart", out])
    return out


def strip(path, out, t0=0.0, t1=5.0, step=0.5, width=216, label=""):
    """A horizontal contact strip of a video's first seconds (proof sheets)."""
    ts = [round(t0 + i * step, 2) for i in range(int(round((t1 - t0) / step)) + 1)]
    tiles = []
    for t in ts:
        f = out + f".{t}.jpg"
        frame_at(path, min(t, max(0, probe(path)["dur"] - 0.05)), f, width)
        tiles.append(Image.open(f).convert("RGB")); os.remove(f)
    tw, th = tiles[0].size
    s = Image.new("RGB", (tw * len(tiles), th + 60), (14, 14, 14))
    d = ImageDraw.Draw(s)
    f = ImageFont.truetype(FONT_XB, 24)
    d.text((8, 2), label[:140], font=f, fill=(255, 255, 255))
    for i, (t, im) in enumerate(zip(ts, tiles)):
        s.paste(im, (i * tw, 60))
        d.text((i * tw + 6, 32), f"{t:.1f}s", font=f, fill=LIME)
    s.save(out, quality=85)
    return out
