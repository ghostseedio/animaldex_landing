"""ffmpeg for ark_audio: every call is `nice -n 10 ffmpeg ... -threads 4`, one at a time (a file lock shared by every
process on the machine), and through heavy.sh unless ARK_AUDIO_HEAVY=0 (quick probes and the unit tests)."""
import contextlib, fcntl, json, os, re, subprocess

HEAVY = "/Users/lennybeadle/AnimalDex-work/heavy.sh"
LOCK = os.environ.get("ARK_AUDIO_LOCK", "/tmp/ark_audio_ffmpeg.lock")


@contextlib.contextmanager
def one_at_a_time():
    with open(LOCK, "w") as f:
        fcntl.flock(f, fcntl.LOCK_EX)
        try:
            yield
        finally:
            fcntl.flock(f, fcntl.LOCK_UN)


def ffmpeg(args, heavy=None, capture=False):
    """Runs ffmpeg with `args` (no binary name). Returns the CompletedProcess (stderr captured when `capture`)."""
    if heavy is None:
        heavy = os.environ.get("ARK_AUDIO_HEAVY", "1") != "0" and os.path.exists(HEAVY)
    cmd = ["nice", "-n", "10", "ffmpeg", "-hide_banner", "-nostdin", "-threads", "4", *args]
    if heavy:
        cmd = ["bash", HEAVY, *cmd]
    with one_at_a_time():
        r = subprocess.run(cmd, capture_output=True, text=True)
    if r.returncode != 0:
        raise RuntimeError(f"ffmpeg failed ({r.returncode}): {' '.join(args[:12])} ...\n{r.stderr[-2000:]}")
    return r


def probe_duration(path):
    r = subprocess.run(["ffprobe", "-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", path], capture_output=True, text=True)
    return float(r.stdout.strip() or 0)


def decode(path, sr=48000, channels=1, af=None):
    """Decodes any audio file to float32 samples (numpy array, shape (n,) or (n, channels))."""
    import numpy as np
    args = ["-v", "error", "-i", path]
    if af:
        args += ["-af", af]
    args += ["-f", "f32le", "-ac", str(channels), "-ar", str(sr), "-"]
    cmd = ["nice", "-n", "10", "ffmpeg", "-hide_banner", "-nostdin", "-threads", "4", *args]
    with one_at_a_time():
        r = subprocess.run(cmd, capture_output=True)
    if r.returncode != 0:
        raise RuntimeError(f"decode failed: {path}: {r.stderr.decode()[-800:]}")
    x = np.frombuffer(r.stdout, dtype=np.float32).copy()
    return x.reshape(-1, channels) if channels > 1 else x


def loudnorm_two_pass(src, dst, lufs=-14.0, tp=-1.0, lra=20.0):
    """EBU R128 two-pass loudnorm (linear when it can be) to a 48 kHz stereo 24-bit wav. Returns pass-1 and pass-2 stats.
    (LRA 20: a fight's quiet stretches and hits measure past 11, and loudnorm then went dynamic and fell short of the
    target, -15.7 LUFS on a bear fight; the bus limiter has already set the level and the peaks.)"""
    base = f"loudnorm=I={lufs}:TP={tp}:LRA={lra}"
    r1 = ffmpeg(["-y", "-i", src, "-af", base + ":print_format=json", "-f", "null", "-"], capture=True)
    m = _json_tail(r1.stderr)
    second = (f"{base}:measured_I={m['input_i']}:measured_TP={m['input_tp']}:measured_LRA={m['input_lra']}"
              f":measured_thresh={m['input_thresh']}:linear=true:print_format=json")
    r2 = ffmpeg(["-y", "-i", src, "-af", second, "-ar", "48000", "-ac", "2", "-c:a", "pcm_s24le", dst], capture=True)
    s2 = _json_tail(r2.stderr)
    # loudnorm's own estimate can sit ~1 LU off the EBU R128 scanner on short, peaky stems: trim the gain to the
    # scanner's reading (never past the true-peak ceiling).
    got = measure(dst)
    err = lufs - got["lufs"]
    if abs(err) > 0.15 and got["true_peak"] is not None:
        err = min(err, tp - 0.05 - got["true_peak"])
        tmp = dst + ".trim.wav"
        ffmpeg(["-y", "-i", dst, "-af", f"volume={err:.2f}dB", "-ar", "48000", "-ac", "2", "-c:a", "pcm_s24le", tmp])
        os.replace(tmp, dst)
        got = measure(dst)
    s2["measured_i"], s2["measured_tp"] = got["lufs"], got["true_peak"]
    return m, s2


def _json_tail(text):
    i = text.rfind("{")
    j = text.rfind("}")
    return json.loads(text[i:j + 1])


def measure(path):
    """Integrated loudness (LUFS) and true peak (dBTP) by ffmpeg's ebur128 scanner."""
    r = ffmpeg(["-v", "info", "-i", path, "-af", "ebur128=peak=true", "-f", "null", "-"], heavy=False, capture=True)
    tail = r.stderr[r.stderr.rfind("Summary:"):]
    i = float(re.search(r"I:\s+(-?[\d.]+|-inf) LUFS", tail).group(1))
    p = re.search(r"Peak:\s+(-?[\d.]+|-inf) dBFS", tail)
    return {"lufs": i, "true_peak": float(p.group(1)) if p else None}


def mux(video, stem, out, gain_db=0.0):
    """The stem as the video's sound track (video stream copied, AAC 192k, cut to the shorter)."""
    af = ["-af", f"volume={gain_db}dB"] if gain_db else []
    ffmpeg(["-y", "-i", video, "-i", stem, "-map", "0:v:0", "-map", "1:a:0", "-c:v", "copy", *af, "-c:a", "aac", "-b:a", "192k",
            "-ar", "48000", "-shortest", "-movflags", "+faststart", out])
    return out
