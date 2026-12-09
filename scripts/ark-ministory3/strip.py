#!/usr/bin/env python3
# strip.py out.jpg width video:t1,t2,... [video:...]  one row per video, frames at those times
import subprocess, sys
out, w = sys.argv[1], sys.argv[2]
rows = []
for k, spec in enumerate(sys.argv[3:]):
    v, ts = spec.rsplit(":", 1)
    files = []
    for i, t in enumerate(ts.split(",")):
        f = f"/tmp/ms3/strip-{k}-{i}.jpg"
        subprocess.run(["ffmpeg", "-hide_banner", "-loglevel", "error", "-y", "-ss", t, "-i", v, "-frames:v", "1", "-vf", f"scale={w}:-2", f], check=True)
        files.append(f)
    r = f"/tmp/ms3/strip-row{k}.jpg"
    args = sum([["-i", f] for f in files], [])
    subprocess.run(["ffmpeg", "-hide_banner", "-loglevel", "error", "-y", *args, "-filter_complex", f"hstack={len(files)}" if len(files) > 1 else "null", r], check=True)
    rows.append(r)
args = sum([["-i", r] for r in rows], [])
subprocess.run(["ffmpeg", "-hide_banner", "-loglevel", "error", "-y", *args, "-filter_complex", f"vstack={len(rows)}" if len(rows) > 1 else "null", out], check=True)
