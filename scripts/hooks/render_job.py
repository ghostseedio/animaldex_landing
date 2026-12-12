"""One heavy.sh job for a hook's encodes (lane C34-HOOKS): picture + audio stem + mux.
  python hooks/render_job.py job.json   -> writes job.json's workdir/render.json"""
import json, os, sys

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
from hooks import media as M  # noqa: E402

os.nice(10)  # coordinator 12-12 (Mac load): every encode niced
job = json.load(open(sys.argv[1]))
wd = job["workdir"]
info = M.render_picture(job["src"], job["plan"], f"{wd}/picture.mp4", f"{wd}/r")
M.render_audio(info["dur"], job["layers"], f"{wd}/audio.wav", job.get("amb"))
M.mux(f"{wd}/picture.mp4", f"{wd}/audio.wav", f"{wd}/segment.mp4")
json.dump(info, open(f"{wd}/render.json", "w"))
