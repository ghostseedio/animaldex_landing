#!/usr/bin/env python3
"""Movie-style cut of one Ark mini story (lane C34-MINISTORY3).

  python3 edit/build.py edit/timeline.json 9x16|16x9 [--captions on|off] [--card on|off] [--inapp] [--out name] [--audio-only]

  MS_ROOT: the lane folder (default round 3's). --inapp: the in-app copy (720 wide, no grain, no words, under 3.8 MB).

timeline.json:
  shots:  [{src, in, out, grade: cool|neutral|warm|golden, speed?}]   cut in order, hard cuts (timeline glow: 0..0.4 haze bloom)
          master (top level, "2560x1920"): every shot filmed once at 4:3 under shots/<story>/; the 9:16 is a 1080x1920
          window at x9 (0..1 across, or [from, to] for a pan), the 16:9 a w16-wide window (default 2560) at x16/y16.
  voice:  [{line, from, to, at, cap?}]                                phrases of voice/<story>/<line>.mp3 placed at film time `at`
  fx:     [{file, at, gain_db}]                                       audio/fx/<file>.wav
  music:  [{file, from, at, dur, gain_db, fade_in, fade_out}]         audio/music/<file>
  beds:   [{file, from, at, dur, gain_db, fade_in, fade_out, dips: [[t0, t1, db]]}]
  card:   {at, fade}                                                  the lesson card over the last shot
  end:    film length (s)
Audio: music and beds are ducked under the voice (sidechain), the whole is loudness-normalised to -14 LUFS, true
peak <= -1 dBTP (two-pass loudnorm). Video: per-shot grade, gentle grain + vignette, burned captions (social cut),
2.39:1 letterbox for 16:9. Encodes go through heavy.sh.
"""
import json, os, subprocess, sys

R = os.environ.get("MS_ROOT", "/Users/lennybeadle/AnimalDex-work/c34-ministory3")
HEAVY = "/Users/lennybeadle/AnimalDex-work/heavy.sh"
tl = json.load(open(sys.argv[1]))
fmt = sys.argv[2]
captions = "--captions" not in sys.argv or sys.argv[sys.argv.index("--captions") + 1] == "on"
with_card = "--card" not in sys.argv or sys.argv[sys.argv.index("--card") + 1] == "on"
inapp = "--inapp" in sys.argv
if inapp:
    captions, with_card = False, False
name = sys.argv[sys.argv.index("--out") + 1] if "--out" in sys.argv else f"{tl['name']}_{fmt}"
W, H = (1080, 1920) if fmt == "9x16" else (1920, 1080)
MASTER = tuple(int(v) for v in tl["master"].split("x")) if tl.get("master") else None
GFX = f"{R}/edit/gfx/{tl['story']}" if os.path.isdir(f"{R}/edit/gfx/{tl['story']}") else f"{R}/edit/gfx"
shotdir = f"{R}/shots/{'v' if fmt == '9x16' else 'h'}"
work = f"{R}/edit/work"
os.makedirs(work, exist_ok=True)
END = tl["end"]

GRADES = {
    # cool morning, neutral, warm payoff: colour temperature + a little contrast/saturation; no LUT, nothing cheesy
    "cool": "colortemperature=temperature=7600:mix=0.35,eq=contrast=1.05:saturation=0.98:gamma=0.98",
    "neutral": "colortemperature=temperature=6500:mix=0.0,eq=contrast=1.06:saturation=1.04",
    "warm": "colortemperature=temperature=5200:mix=0.35,eq=contrast=1.07:saturation=1.08:gamma=1.01",
    # (coordinator 12-12, "dark and muddy": shadows and mids lifted so the subjects read, a warm golden-hour key, a touch
    # more colour; the timeline's "glow" adds the haze)
    "golden": "curves=all='0/0.035 0.22/0.27 0.55/0.63 1/0.99',colortemperature=temperature=4400:mix=0.45,eq=contrast=1.05:saturation=1.14:gamma=1.04",
}


def run(cmd, heavy=False):
    print(" ".join(cmd[:6]), "…")
    subprocess.run((["bash", HEAVY, "nice", "-n", "10"] if heavy else []) + cmd, check=True)  # (12-12 Mac load rule: heavy encodes niced, 4 threads)


# ---------- video ----------
# (16:9: 2.39:1 bars drawn under the card and the captions, which may sit across the lower bar)
BAR = round((H - W / 2.39) / 2) if fmt == "16x9" else 0
BARS = f",drawbox=x=0:y=0:w={W}:h={BAR}:color=black:t=fill,drawbox=x=0:y={H - BAR}:w={W}:h={BAR}:color=black:t=fill" if BAR else ""
inputs, chains, labels = [], [], []
for i, s in enumerate(tl["shots"]):
    if MASTER:
        inputs += ["-i", f"{R}/shots/{s.get('dir', tl['story'])}/{s['src']}.mp4"]
    else:
        inputs += ["-i", f"{R}/shots/{s.get('v', 'v') if fmt == '9x16' else 'h'}/{s['src']}.mp4"]
    dur = (s["out"] - s["in"]) / s.get("speed", 1)  # (on screen: a slowed shot lasts longer than its source)
    pts = f"setpts=(PTS-STARTPTS)/{s['speed']}" if s.get("speed") else "setpts=PTS-STARTPTS"
    # (a shot shorter than asked is held on its last frame: never a black gap)
    # (zoom [z0, z1, cx, cy]: a slow digital push-in toward the point (cx, cy) of the frame, which stays where it is on
    # screen; for wide renders where the animal is small. Scaled per frame with lanczos, then cropped back.)
    zoom = ""
    zs = s.get("zoom16") if fmt == "16x9" else s.get("zoom")
    if zs:
        z0, z1, cx, cy = zs
        z = f"({z0}+({z1}-{z0})*min(t/{dur:.3f}\\,1))"
        zoom = f",scale=w='trunc({W}*{z}/2)*2':h='trunc({H}*{z}/2)*2':eval=frame:flags=lanczos,crop={W}:{H}:x='(in_w-{W})*{cx}':y='(in_h-{H})*{cy}',setsar=1"
    window = ""
    if MASTER:
        MW, MH = MASTER
        def at(v):  # a fixed place, or [from, to] eased over the shot
            if isinstance(v, list):
                return f"({v[0]}+({v[1]}-{v[0]})*(3*pow(min(t/{dur:.3f}\\,1)\\,2)-2*pow(min(t/{dur:.3f}\\,1)\\,3)))"
            return str(v)
        if fmt == "9x16":
            cw, ch = round(MH * 1080 / 1920), MH
            window = f",crop={cw}:{ch}:x='({MW}-{cw})*{at(s.get('x9', 0.5))}':y=0"
        else:
            cw = s.get("w16", MW)
            ch = round(cw * 9 / 16)
            window = f",crop={cw}:{ch}:x='({MW}-{cw})*{at(s.get('x16', 0.5))}':y='({MH}-{ch})*{at(s.get('y16', 0.5))}'"
    # (C34-VIRAL: a slow-motion take played faster than it was filmed (`speed` > 1: a speed ramp's real-time part) gets
    # its frames blended, `speed` of them into one: the motion blur a real camera's shutter would have.)
    blur = f"tmix=frames={min(3, round(s['speed'] / 2))}," if s.get("speed", 1) >= 6 else ""  # (12-12 QC: a 4x ramp blended read as smear; only very fast ramps blend, half the speed, at most 3)
    # (`shake`: [[t, px, seconds], ...] from the shot's start: a hand-held jolt on an impact, decaying to nothing.)
    shake = ""
    if s.get("shake"):
        A = max(px for _, px, _ in s["shake"])
        env = "+".join(f"if(between(t\\,{t0}\\,{t0 + d})\\,{px / A:.3f}*pow(1-(t-{t0})/{d}\\,2)\\,0)" for t0, px, d in s["shake"])
        shake = f",scale={W + 2 * A}:{H + 2 * A}:flags=lanczos,crop={W}:{H}:x='{A}+{A}*({env})*sin(t*71)':y='{A}+{A}*({env})*cos(t*53)',setsar=1"
    chains.append(f"[{i}:v]trim=start={s['in']}:end={s['out']},{blur}{pts},fps=30{window},scale={W}:{H}:flags=lanczos,setsar=1{zoom}{shake},{GRADES[s.get('grade', 'neutral')]},tpad=stop_mode=clone:stop_duration=2,trim=duration={dur:.3f},setsar=1[v{i}]")
    labels.append(f"[v{i}]")
chains.append(f"{''.join(labels)}concat=n={len(labels)}:v=1:a=0[cut]")
# hold the last frame through the card / to the end
grain = "" if inapp else ",noise=alls=6:allf=t"
# (`glow` (0..0.4): a blurred copy screened over the picture: haze, depth, a soft golden bloom on the highlights)
glow = float(tl.get("glow", 0) or 0)
if glow > 0:
    chains.append(f"[cut]split[cutA][cutB];[cutB]scale=iw/4:-2,gblur=sigma=12,scale={W}:{H}[cutG];[cutA][cutG]blend=all_mode=screen:all_opacity={glow:.2f}[cutglow]")
chains.append(f"[{'cutglow' if glow > 0 else 'cut'}]tpad=stop_mode=clone:stop_duration=12,trim=duration={END}{grain},vignette=angle=PI/5:mode=forward{BARS}[graded]")
last = "graded"
n = len(tl["shots"])
# card
card = tl.get("card") if with_card else None
if card:
    inputs += ["-loop", "1", "-t", str(END), "-i", f"{GFX}/card_{fmt}.png"]
    chains.append(f"[{n}:v]format=rgba,fade=t=in:st={card['at']}:d={card['fade']}:alpha=1[card]")
    chains.append(f"[{last}][card]overlay=0:0:format=auto[withcard]")
    last = "withcard"
    n += 1
# captions
if captions:
    for v in tl["voice"]:
        if not v.get("cap"):
            continue
        t0 = v["at"] - 0.05
        t1 = v.get("cap_until", v["at"] + (v["to"] - v["from"]) + 0.35)
        t1 = max(t1, t0 + 0.9)
        inputs += ["-loop", "1", "-t", f"{t1 + 0.2:.2f}", "-i", f"{GFX}/cap_{fmt}_{v['cap']}.png"]
        chains.append(f"[{n}:v]format=rgba,fade=t=in:st={t0:.2f}:d=0.10:alpha=1,fade=t=out:st={t1 - 0.12:.2f}:d=0.12:alpha=1[c{n}]")
        chains.append(f"[{last}][c{n}]overlay=0:0:eof_action=pass:enable='between(t,{t0:.2f},{t1:.2f})'[o{n}]")
        last = f"o{n}"
        n += 1
# timed plates (C34-VIRAL: word-by-word captions, the hook, impact flashes; captions2.py): one RGBA overlay track made
# with the concat demuxer (a transparent frame between plates), so fifty plates are one input, not fifty
if captions and tl.get("plates"):
    from PIL import Image as _Image
    pdir = tl.get("plates_dir", GFX)
    blank = f"{work}/{name}.blank.png"
    _Image.new("RGBA", (W, H), (0, 0, 0, 0)).save(blank)
    lines, t = [], 0.0
    for p in sorted(tl["plates"], key=lambda p: p["t0"]):
        t0, t1 = max(p["t0"], t), min(p["t1"], END)
        if t1 - t0 < 1 / 30:
            continue
        if t0 > t:
            lines += [f"file '{blank}'", f"duration {t0 - t:.4f}"]
        lines += [f"file '{pdir}/{p['file']}'", f"duration {t1 - t0:.4f}"]
        t = t1
    lines += [f"file '{blank}'", f"duration {max(0.04, END - t):.4f}", f"file '{blank}'"]
    lst = f"{work}/{name}.plates.txt"
    open(lst, "w").write("\n".join(lines) + "\n")
    track = f"{work}/{name}.plates.mov"
    run(["ffmpeg", "-hide_banner", "-loglevel", "error", "-y", "-f", "concat", "-safe", "0", "-i", lst, "-vf", f"fps=30,format=rgba", "-t", str(END), "-c:v", "qtrle", track])
    inputs += ["-i", track]
    chains.append(f"[{last}][{n}:v]overlay=0:0:format=auto:eof_action=pass[pl]")
    last = "pl"
    n += 1
# fade from black at the head, to black at the tail; 2.39:1 bars for 16:9
# (`cold`: a cold open starts on a frame of action, not from black)
tail = (f"fade=t=in:st=0:d=0.8," if not tl.get("cold") else "") + f"fade=t=out:st={END - 0.9}:d=0.9"
small = ",scale=720:-2:flags=lanczos" if inapp else ""
chains.append(f"[{last}]{tail}{small},format=yuv420p[vout]")
video = f"{work}/{name}.video.mp4"
open(f"{work}/{name}.video.filter", "w").write(";\n".join(chains))
# (in-app: about 0.6 Mbit/s, so 45 s stays under the ark-moment-clips bucket's 4 MB a file)
# (social: CRF 18 capped at 12 Mbit/s, about 65 MB for 45 s; the platforms take it)
rate = ["-crf", "24", "-maxrate", "560k", "-bufsize", "1120k"] if inapp else ["-crf", "18", "-maxrate", "12M", "-bufsize", "24M"]
audio_only = "--audio-only" in sys.argv
if not audio_only:
  run(["ffmpeg", "-hide_banner", "-loglevel", "error", "-y", *inputs, "-/filter_complex", f"{work}/{name}.video.filter",
       "-map", "[vout]", "-t", str(END), "-c:v", "libx264", "-threads", "4", "-preset", "slow", *rate, "-r", "30", "-pix_fmt", "yuv420p", video], heavy=True)

# ---------- audio ----------
# (the voice bus is rendered on its own first and read three times below: an asplit of it feeding both the sidechains and
# the final amix ended the mix at the first phrase's start in ffmpeg 9, the thrush 9:16 of 10 Dec 2026 came out 3.3 s)
vin, vch = [], []
k = 0
voice_l, fx_l, music_l, bed_l = [], [], [], []
for v in tl["voice"]:
    vin += ["-i", f"{R}/voice/{tl['story']}/{v['line']}.mp3"]
    d = v["to"] - v["from"]
    vch.append(f"[{k}:a]atrim=start={v['from']}:end={v['to']},asetpts=PTS-STARTPTS,aformat=sample_rates=48000:channel_layouts=stereo,afade=t=in:d=0.02,afade=t=out:st={max(0, d - 0.06):.3f}:d=0.06,volume={v.get('gain_db', 0)}dB,adelay={int(v['at'] * 1000)}:all=1[va{k}]")
    voice_l.append(f"[va{k}]")
    k += 1
vch.append(f"{''.join(voice_l)}amix=inputs={len(voice_l)}:normalize=0:duration=longest,asetpts=N/SR/TB,apad=whole_dur={END},atrim=duration={END}[voice]")
vfilter = f"{work}/{tl['name']}.voice.filter"
open(vfilter, "w").write(";\n".join(vch))
voicebus = f"{work}/{tl['name']}.voice.wav"
run(["ffmpeg", "-hide_banner", "-loglevel", "error", "-y", *vin, "-/filter_complex", vfilter, "-map", "[voice]", "-ar", "48000", voicebus])
ain, ach = ["-i", voicebus, "-i", voicebus, "-i", voicebus], []
k = 3
for f in tl.get("fx", []):
    ain += ["-i", f"{R}/audio/fx/{f['file']}.wav"]
    pan = f",pan=stereo|c0={f.get('l', 1)}*c0|c1={f.get('r', 1)}*c0" if f.get("pan") else ""
    ach.append(f"[{k}:a]aformat=sample_rates=48000:channel_layouts=mono{pan},aformat=channel_layouts=stereo,volume={f.get('gain_db', 0)}dB,adelay={int(f['at'] * 1000)}:all=1[fx{k}]")
    fx_l.append(f"[fx{k}]")
    k += 1


def layered(items, folder, out):
    global k, ain
    for m in items:
        ain += ["-i", f"{R}/audio/{folder}/{m['file']}"]
        vol = f"volume={m.get('gain_db', 0)}dB"
        dips = "".join(f",volume=enable='between(t,{a},{b})':volume={db}dB" for a, b, db in m.get("dips_local", []))
        ach.append(f"[{k}:a]atrim=start={m['from']}:duration={m['dur']},asetpts=PTS-STARTPTS,aformat=sample_rates=48000:channel_layouts=stereo,{vol}{dips},afade=t=in:d={m.get('fade_in', 0.5)},afade=t=out:st={m['dur'] - m.get('fade_out', 1.0):.3f}:d={m.get('fade_out', 1.0)},adelay={int(m['at'] * 1000)}:all=1[{out}{k}]")
        yield f"[{out}{k}]"
        k += 1


for m in tl.get("music", []):
    m["dips_local"] = [[a - m["at"], b - m["at"], db] for a, b, db in m.get("dips", [])]
for b in tl.get("beds", []):
    b["dips_local"] = [[a - b["at"], c - b["at"], db] for a, c, db in b.get("dips", [])]
music_l = list(layered(tl.get("music", []), "music", "mu"))
bed_l = list(layered(tl.get("beds", []), "dl", "bd"))
ach.append("[0:a]anull[voice];[1:a]anull[vkey1];[2:a]anull[vkey2]")
ach.append(f"{''.join(music_l)}amix=inputs={len(music_l)}:normalize=0:duration=longest,apad=whole_dur={END}[music]")
ach.append(f"{''.join(bed_l)}amix=inputs={len(bed_l)}:normalize=0:duration=longest,apad=whole_dur={END}[beds]")
ach.append(f"{''.join(fx_l)}amix=inputs={len(fx_l)}:normalize=0:duration=longest,apad=whole_dur={END}[fxs]")
# ducking: music about -9 dB under the voice, the beds about -5 dB
ach.append("[music][vkey1]sidechaincompress=threshold=0.02:ratio=6:attack=40:release=450:makeup=1[mduck]")
ach.append("[beds][vkey2]sidechaincompress=threshold=0.03:ratio=3:attack=60:release=600:makeup=1[bduck]")
# (asetpts: an atrim after the amix of delayed phrases cut at the first phrase's start in ffmpeg 9; samples renumbered first)
ach.append(f"[voice][mduck][bduck][fxs]amix=inputs=4:normalize=0:duration=longest,asetpts=N/SR/TB,atrim=duration={END},afade=t=out:st={END - 1.2}:d=1.2[mix]")
afilter = f"{work}/{tl['name']}.audio.filter"
open(afilter, "w").write(";\n".join(ach))
premaster = f"{work}/{tl['name']}.premaster.wav"
run(["ffmpeg", "-hide_banner", "-loglevel", "error", "-y", *ain, "-/filter_complex", afilter, "-map", "[mix]", "-ar", "48000", premaster])
# two-pass loudnorm to -14 LUFS / -1.5 dBTP (headroom for the AAC encode to stay <= -1 dBTP; the in-app 96k AAC overshoots
# more: -0.4 dBTP on the heron at -1.5; at -2.5, 96k still gave -0.5 and 128k gives -1.2, so the in-app copy is 128k)
TP = -2.5 if inapp else -1.5
p = subprocess.run(["ffmpeg", "-hide_banner", "-nostats", "-i", premaster, "-af", f"loudnorm=I=-14:TP={TP}:LRA=11:print_format=json", "-f", "null", "-"], capture_output=True, text=True)
js = json.loads(p.stderr[p.stderr.rindex("{"):p.stderr.rindex("}") + 1])
master = f"{work}/{tl['name']}.master.wav"
run(["ffmpeg", "-hide_banner", "-loglevel", "error", "-y", "-i", premaster, "-af",
     f"loudnorm=I=-14:TP={TP}:LRA=11:measured_I={js['input_i']}:measured_TP={js['input_tp']}:measured_LRA={js['input_lra']}:measured_thresh={js['input_thresh']}:offset={js['target_offset']}:linear=true,aresample=48000",
     "-ar", "48000", master])
if audio_only:
    e = subprocess.run(["ffmpeg", "-hide_banner", "-nostats", "-i", master, "-af", "ebur128=peak=true", "-f", "null", "-"], capture_output=True, text=True).stderr
    print(master, " ".join(e[e.rindex("Summary:"):].split()))
    sys.exit(0)
out = f"{R}/edit/out/{name}.mp4"
os.makedirs(os.path.dirname(out), exist_ok=True)
run(["ffmpeg", "-hide_banner", "-loglevel", "error", "-y", "-i", video, "-i", master, "-map", "0:v", "-map", "1:a", "-c:v", "copy", "-c:a", "aac", "-b:a", "128k" if inapp else "256k", "-movflags", "+faststart", "-shortest", out])
os.remove(video)  # (the silent intermediate: the final carries the same stream)
m = subprocess.run(["ffmpeg", "-hide_banner", "-nostats", "-i", out, "-af", "ebur128=peak=true", "-f", "null", "-"], capture_output=True, text=True).stderr
summary = m[m.rindex("Summary:"):]
print(out)
print(" ".join(summary.split()))
