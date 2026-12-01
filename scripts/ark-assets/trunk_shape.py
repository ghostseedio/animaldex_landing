"""WORLD-LAYOUT stage 3 → PRACTICE-PEN: a tree's collision shape measured from its raw lod0 GLB (build.py's
`<work>/raw/trees/<id>.lod0.glb`, before gltfpack): the trunk's radius above its buttresses and each buttress fin as a
box (src/ark-scene/trunk-shapes.ts reads `src/ark-scene/trunk-shapes/<id>.json`).

  blender -b --factory-startup --python scripts/ark-assets/trunk_shape.py -- <raw lod0 glb> <id> [--fins 7]
  (or any python3 with numpy: python3 scripts/ark-assets/trunk_shape.py <raw lod0 glb> <id>)

Wood is told from leaves by the wind weights (COLOR_1: a leaf flutters, z or w set; manifest `attributes`).
"""

import json
import math
import os
import struct
import sys

import numpy as np

REPO = os.path.abspath(os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", ".."))


def read_glb(path):
    data = open(path, "rb").read()
    _, _, _ = struct.unpack_from("<III", data, 0)
    jlen, _ = struct.unpack_from("<II", data, 12)
    gltf = json.loads(data[20:20 + jlen])
    off = 20 + jlen
    blen, _ = struct.unpack_from("<II", data, off)
    binary = data[off + 8:off + 8 + blen]

    def accessor(i):
        a = gltf["accessors"][i]
        v = gltf["bufferViews"][a["bufferView"]]
        comps = {"SCALAR": 1, "VEC2": 2, "VEC3": 3, "VEC4": 4}[a["type"]]
        dtype = {5126: np.float32, 5121: np.uint8, 5123: np.uint16, 5125: np.uint32}[a["componentType"]]
        start = v.get("byteOffset", 0) + a.get("byteOffset", 0)
        arr = np.frombuffer(binary, dtype=dtype, count=a["count"] * comps, offset=start).reshape(a["count"], comps)
        if a.get("normalized"):
            arr = arr.astype(np.float64) / np.iinfo(dtype).max
        return np.asarray(arr, float)

    prim = gltf["meshes"][0]["primitives"][0]
    P = accessor(prim["attributes"]["POSITION"])
    W = accessor(prim["attributes"]["COLOR_1"])
    return P, W


def main():
    argv = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else sys.argv[1:]
    src, aid = argv[0], argv[1]
    fins_n = int(argv[argv.index("--fins") + 1]) if "--fins" in argv else 7
    P, W = read_glb(src)
    wood = P[(W[:, 2] < 0.01) & (W[:, 3] < 0.01)]
    height = float(P[:, 1].max())
    d = np.hypot(wood[:, 0], wood[:, 2])
    above = wood[(wood[:, 1] > 6) & (wood[:, 1] < 10) & (d < 3)]
    r = float(np.percentile(np.hypot(above[:, 0], above[:, 2]), 90))
    foot = wood[(wood[:, 1] < 5) & (d < 8)]
    fd = np.hypot(foot[:, 0], foot[:, 2])
    fa = np.arctan2(foot[:, 2], foot[:, 0])
    # The fins: the foot's wood far out from the trunk, clustered by angle (the most-out wood's angles, k means on the circle).
    out = foot[fd > r * 1.6]
    oa = np.arctan2(out[:, 2], out[:, 0])
    centres = np.linspace(-math.pi, math.pi, fins_n, endpoint=False) + math.pi / fins_n
    for _ in range(20):
        lab = np.argmin(np.abs(np.angle(np.exp(1j * (oa[:, None] - centres[None, :])))), axis=1)
        for k in range(fins_n):
            sel = oa[lab == k]
            if len(sel):
                centres[k] = np.angle(np.exp(1j * sel).mean())
    fins = []
    for k in range(fins_n):
        sel = np.abs(np.angle(np.exp(1j * (fa - centres[k])))) < math.pi / fins_n * 0.6
        if sel.sum() < 6:
            continue
        reach = float(np.percentile(fd[sel], 97))
        if reach < r * 1.5:
            continue
        near = sel & (fd < r * 1.4)
        top = float(np.percentile(foot[near][:, 1], 95)) if near.sum() > 3 else 1.0
        # Its thickness: the spread across the fin's line, at half its reach.
        mid = sel & (fd > reach * 0.35) & (fd < reach * 0.65)
        across = np.abs(np.sin(fa[mid] - centres[k]) * fd[mid]) if mid.sum() > 3 else np.array([0.15])
        fins.append({"angle": round(float(centres[k]), 4), "from": round(r * 0.8, 3), "to": round(reach, 3),
                     "width": round(max(0.12, 2 * float(np.percentile(across, 90))), 3), "height": round(top, 3)})
    shape = {"trunk_radius": round(r, 3), "trunk_height": round(0.62 * height, 2), "fins": fins,
             "source": f"scripts/ark-assets/trunk_shape.py on {aid}.lod0 (raw)"}
    dst = os.path.join(REPO, "src", "ark-scene", "trunk-shapes", f"{aid}.json")
    with open(dst, "w") as f:
        json.dump(shape, f, indent=1)
    print(json.dumps({"id": aid, "r": shape["trunk_radius"], "fins": len(fins), "reach": [f["to"] for f in fins]}))


main()
