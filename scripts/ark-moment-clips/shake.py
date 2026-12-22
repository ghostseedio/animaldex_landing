#!/usr/bin/env python3
"""Camera shake check for a finished clip (CLIP-VOICES, owner 12-20: "ensure no shaking in videos").

LONGFORM-1's check (scripts/ark-story-director/stage.mjs) reads the camera's own numbers: a frame whose view moved with a
second difference over 0.012 rad is a jerk, and more than 4% of frames jerking is a shaking camera. A finished mp4 has no
camera numbers, so this measures the same thing from the picture. The frames are cut to 180x320 grey; a 3x5 grid of blocks
gives each frame pair its shift (phase correlation, sub-pixel); the median shift of the blocks is the camera's pan, the
blocks' spread out from the middle its zoom. A jerk is a frame where the pan's second difference is over the angle
LONGFORM-1 allows (0.012 rad, as a share of the picture's width at the clip's 45 degree vertical lens) or the zoom's second
difference is over 0.012 (relative). A smooth pan, a smooth push-in and a still camera all have no jerks; a camera
bobbing on a slope or a zoom pumping in and out has many. An animal walking through the picture moves a few blocks, not
the median.

  python3 shake.py <clip.mp4> [--json]        prints {"frames", "jerk_share", "pan_jerks", "zoom_jerks", "shaky"}; exit 0
"""
import json
import subprocess
import sys

import numpy as np

W, H = 180, 320
GRID_X, GRID_Y = 3, 5
BLOCK = 48
# LONGFORM-1's limits: 0.012 rad a frame (second difference), more than 4% of frames.
JERK_RAD = 0.012
SHARE = 0.04
# The clip's lens: 45 degrees vertical (clip-entry `fov`), 9:16, so the picture's width spans 2*atan(tan(22.5)*9/16) rad.
H_FOV = 2 * np.arctan(np.tan(np.radians(22.5)) * 9 / 16)
PAN_LIMIT = JERK_RAD / H_FOV * W  # pixels of the 180-wide picture
ZOOM_LIMIT = 0.012


def frames(path):
    cmd = ["ffmpeg", "-v", "error", "-i", path, "-vf", f"scale={W}:{H}:flags=area,format=gray", "-f", "rawvideo", "-"]
    raw = subprocess.run(cmd, capture_output=True, check=True).stdout
    n = len(raw) // (W * H)
    return np.frombuffer(raw[: n * W * H], dtype=np.uint8).reshape(n, H, W).astype(np.float32)


WINDOW = np.outer(np.hanning(BLOCK), np.hanning(BLOCK)).astype(np.float32)


def shift(a, b):
    """b's shift from a (dx, dy), sub-pixel; and how sure (the correlation peak)."""
    fa = np.fft.fft2((a - a.mean()) * WINDOW)
    fb = np.fft.fft2((b - b.mean()) * WINDOW)
    r = fb * np.conj(fa)
    r /= np.abs(r) + 1e-6
    c = np.fft.ifft2(r).real
    y, x = np.unravel_index(np.argmax(c), c.shape)
    peak = c[y, x]

    def sub(cm, c0, cp):
        d = cm - 2 * c0 + cp
        return 0.0 if abs(d) < 1e-9 else 0.5 * (cm - cp) / d

    dx = x + sub(c[y, (x - 1) % BLOCK], peak, c[y, (x + 1) % BLOCK])
    dy = y + sub(c[(y - 1) % BLOCK, x], peak, c[(y + 1) % BLOCK, x])
    if dx > BLOCK / 2:
        dx -= BLOCK
    if dy > BLOCK / 2:
        dy -= BLOCK
    return dx, dy, peak


def blocks():
    """The picture's edges and corners, not its middle: the filmed animal is framed in the middle (30-50% of the picture)
    and its own walk would read as the camera moving. The camera is what moves the background."""
    xs = np.linspace(BLOCK / 2 + 4, W - BLOCK / 2 - 4, GRID_X)
    ys = np.linspace(BLOCK / 2 + 8, H - BLOCK / 2 - 8, GRID_Y)
    out = []
    for j, y in enumerate(ys):
        for i, x in enumerate(xs):
            if i == GRID_X // 2 and 0 < j < GRID_Y - 1:
                continue
            out.append((int(x - BLOCK / 2), int(y - BLOCK / 2), x - W / 2, y - H / 2))
    return out


def measure(path):
    f = frames(path)
    grid = blocks()
    pans, zooms = [], []
    for i in range(1, len(f)):
        a, b = f[i - 1], f[i]
        moves = []
        for x0, y0, cx, cy in grid:
            dx, dy, peak = shift(a[y0:y0 + BLOCK, x0:x0 + BLOCK], b[y0:y0 + BLOCK, x0:x0 + BLOCK])
            if peak > 0.08:
                moves.append((dx, dy, cx, cy))
        if len(moves) < 4:
            pans.append(pans[-1] if pans else (0.0, 0.0))
            zooms.append(zooms[-1] if zooms else 0.0)
            continue
        m = np.array(moves)
        px, py = float(np.median(m[:, 0])), float(np.median(m[:, 1]))
        # zoom: the blocks' shift away from the middle, per pixel of distance from it (least squares, median-centred)
        rx, ry = m[:, 0] - px, m[:, 1] - py
        d2 = m[:, 2] ** 2 + m[:, 3] ** 2
        z = float((rx * m[:, 2] + ry * m[:, 3]).sum() / max(d2.sum(), 1e-6))
        pans.append((px, py))
        zooms.append(z)
    p = np.array(pans)
    z = np.array(zooms)
    if len(p) < 3:
        return {"frames": int(len(f)), "jerk_share": 0.0, "pan_jerks": 0, "zoom_jerks": 0, "shaky": False}
    # second differences of the per-frame motion = the change of velocity
    dp = np.hypot(np.diff(p[:, 0]), np.diff(p[:, 1]))
    dz = np.abs(np.diff(z))
    pan_j = dp > PAN_LIMIT
    zoom_j = dz > ZOOM_LIMIT
    # a hard cut (a frame unlike the one before: a FRIENDS film's beat) is one frame of huge change: not shake
    cut = dp > W * 0.15
    jerks = (pan_j | zoom_j) & ~cut
    share = float(jerks.mean())
    return {"frames": int(len(f)), "jerk_share": round(share, 3), "pan_jerks": int((pan_j & ~cut).sum()), "zoom_jerks": int((zoom_j & ~cut).sum()),
            "pan_p95": round(float(np.percentile(dp, 95)), 3), "zoom_p95": round(float(np.percentile(dz, 95)), 4),
            "pan_limit": round(float(PAN_LIMIT), 3), "shaky": share > SHARE}


if __name__ == "__main__":
    print(json.dumps(measure(sys.argv[1])))
