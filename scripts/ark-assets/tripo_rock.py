"""WORLD-LAYOUT stage 3 (docs/ark/world-layout/PLAN.md §3.3, coordinator ruling 4: "the waterfall must look great:
procedural basalt plus Tripo rock dressing round it"): a Tripo rock mesh made into one of the library's rocks.

The library's rocks are procedural (rocks.py); the falls' basalt dressing is Tripo text-to-model meshes (their prompts
and tasks in `<src>.json` beside each GLB, outside the repo). This makes one the library's own kind of file: one mesh,
one primitive, vertex colours (each triangle's corners coloured by their own texel: flat, as the low-poly rocks are,
and no texture), metres with the rock's foot at y = 0 and its middle over the origin, three levels decimated to the
rocks' budgets, meshopt-packed by gltfpack as build.py does.

Run inside Blender, from the repo root:

  blender -b --factory-startup --python scripts/ark-assets/tripo_rock.py -- \
      --src <tripo glb> --id basalt-columns-a --height 6 [--tris 1200,320,90] [--tone 0.9]

Writes public/ark/assets/v1/rocks/<id>.{lod0,lod1,lod2}.glb and prints the manifest entry (JSON) on its last line
(ENTRY ...).
"""

import argparse
import json
import os
import shutil
import subprocess
import sys
import tempfile

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)

import bpy  # noqa: E402
import numpy as np  # noqa: E402

import arkgeo  # noqa: E402

REPO = os.path.abspath(os.path.join(HERE, "..", ".."))
OUT = os.path.join(REPO, "public", "ark", "assets", "v1", "rocks")
GLTFPACK = "gltfpack@1.3.0"
PACK_ARGS = ["-cc", "-vpf", "-kv", "-km"]


def args():
    argv = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
    p = argparse.ArgumentParser()
    p.add_argument("--src", required=True)
    p.add_argument("--id", required=True)
    p.add_argument("--height", type=float, required=True)
    p.add_argument("--tris", default="1200,320,90")
    p.add_argument("--tone", type=float, default=0.9, help="the texture's brightness into the scene's (the rocks' palette)")
    p.add_argument("--smooth", action="store_true", help="shared corners: shaded smooth, coloured per corner (the zoo's rockwork)")
    return p.parse_args(argv)


def load(src):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.ops.import_scene.gltf(filepath=src)
    meshes = [o for o in bpy.context.scene.objects if o.type == "MESH"]
    bpy.ops.object.select_all(action="DESELECT")
    for o in meshes:
        o.select_set(True)
    bpy.context.view_layer.objects.active = meshes[0]
    if len(meshes) > 1:
        bpy.ops.object.join()
    obj = bpy.context.view_layer.objects.active
    bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
    return obj


def weld(obj):
    """The import's corners split at every UV seam welded again, so decimation keeps the surface closed (no cracks) and
    the smooth normals run across the seams (`--smooth`)."""
    import bmesh
    me = obj.data
    P = np.array([v.co[:] for v in me.vertices], float)
    size = float(np.max(P.max(axis=0) - P.min(axis=0)))
    bm = bmesh.new()
    bm.from_mesh(me)
    bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=size * 1e-4)
    # (Tripo's faces are not always wound alike: a bowl's inside came out facing in, drawn black. Made consistent, outward.)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    bm.to_mesh(me)
    bm.free()
    me.update()


def image_of(obj):
    for slot in obj.material_slots:
        mat = slot.material
        if not mat or not mat.use_nodes:
            continue
        for node in mat.node_tree.nodes:
            if node.type == "TEX_IMAGE" and node.image:
                img = node.image
                w, h = img.size
                return np.array(img.pixels[:], dtype=np.float32).reshape(h, w, img.channels)[:, :, :3]
    raise RuntimeError("no base colour texture")


def decimated(obj, target):
    dup = obj.copy()
    dup.data = obj.data.copy()
    bpy.context.scene.collection.objects.link(dup)
    tris = sum(len(p.vertices) - 2 for p in dup.data.polygons)
    if target < tris:
        mod = dup.modifiers.new("dec", "DECIMATE")
        mod.decimate_type = "COLLAPSE"
        mod.ratio = target / tris
        mod.use_collapse_triangulate = True
    dup.modifiers.new("tri", "TRIANGULATE")
    ev = dup.evaluated_get(bpy.context.evaluated_depsgraph_get())
    me = ev.to_mesh()
    me.calc_loop_triangles()
    P = np.array([v.co[:] for v in me.vertices], float)
    F = np.array([t.vertices[:] for t in me.loop_triangles], np.int64)
    L = np.array([t.loops[:] for t in me.loop_triangles], np.int64)
    uv = me.uv_layers.active.data
    UV = np.array([uv[i].uv[:] for i in range(len(uv))], float)
    ev.to_mesh_clear()
    bpy.data.objects.remove(dup, do_unlink=True)
    return P, F, L, UV


def sample(img, uv):
    h, w, _ = img.shape
    x = np.clip((uv[:, 0] % 1.0) * (w - 1), 0, w - 1).astype(int)
    y = np.clip((uv[:, 1] % 1.0) * (h - 1), 0, h - 1).astype(int)
    return img[y, x]


def frame_of(obj, height):
    P = np.array([v.co[:] for v in obj.data.vertices], float)
    z0, z1 = P[:, 2].min(), P[:, 2].max()
    cx, cy = (P[:, 0].min() + P[:, 0].max()) / 2, (P[:, 1].min() + P[:, 1].max()) / 2
    return height / (z1 - z0), cx, cy, z0


def level(obj, img, target, frame, tone, smooth=False):
    P, F, L, UV = decimated(obj, target)
    s, cx, cy, z0 = frame
    if smooth:
        # WORLD-TOWN (the owner: "big rocks and boulders shouldn't have any sharp polygons"): the corners shared, each
        # shaded by its faces' area-weighted normal and coloured by the mean of its corners' texels.
        Q = np.stack([(P[:, 0] - cx) * s, (P[:, 2] - z0) * s, -(P[:, 1] - cy) * s], axis=1)
        geo = np.cross(Q[F[:, 1]] - Q[F[:, 0]], Q[F[:, 2]] - Q[F[:, 0]])
        N = np.zeros_like(Q)
        for k in range(3):
            np.add.at(N, F[:, k], geo)
        N = arkgeo.norm(N + 1e-12)
        C = np.zeros_like(Q)
        n = np.zeros(len(Q))
        np.add.at(C, F.ravel(), sample(img, UV[L.ravel()]))
        np.add.at(n, F.ravel(), 1)
        C = np.clip(C / np.maximum(n, 1)[:, None] * tone, 0, 1)
        RGBA = np.concatenate([C, np.ones((len(Q), 1))], axis=1)
        return arkgeo.Mesh().add(Q, F, N=N, C=RGBA), Q
    Pc = P[F.ravel()]
    Q = np.stack([(Pc[:, 0] - cx) * s, (Pc[:, 2] - z0) * s, -(Pc[:, 1] - cy) * s], axis=1)
    Fc = np.arange(len(Q), dtype=np.int64).reshape(-1, 3)
    geo = np.cross(Q[Fc[:, 1]] - Q[Fc[:, 0]], Q[Fc[:, 2]] - Q[Fc[:, 0]])
    N = np.repeat(arkgeo.norm(geo + 1e-12), 3, axis=0)
    # One colour per triangle (its corners' texels' mean): the low-poly rocks' facets.
    C = sample(img, UV[L.ravel()]).reshape(-1, 3, 3).mean(axis=1)
    C = np.repeat(np.clip(C * tone, 0, 1), 3, axis=0)
    RGBA = np.concatenate([C, np.ones((len(Q), 1))], axis=1)
    return arkgeo.Mesh().add(Q, Fc, N=N, C=RGBA), Q


def main():
    a = args()
    obj = load(os.path.abspath(a.src))
    if a.smooth:
        weld(obj)
    img = image_of(obj)
    frame = frame_of(obj, a.height)
    os.makedirs(OUT, exist_ok=True)
    work = tempfile.mkdtemp(prefix="tripo-rock-")
    lods, bounds = [], None
    for name, target in zip(["lod0", "lod1", "lod2"], [int(t) for t in a.tris.split(",")]):
        mesh, Q = level(obj, img, target, frame, a.tone, a.smooth)
        if name == "lod0":
            lo, hi = Q.min(axis=0), Q.max(axis=0)
            bounds = {"min": [round(float(v), 3) for v in lo], "max": [round(float(v), 3) for v in hi]}
        file = f"{a.id}.{name}.glb"
        raw = os.path.join(work, file)
        arkgeo.write_glb(raw, mesh, file, double_sided=True, roughness=0.9)
        dst = os.path.join(OUT, file)
        run = subprocess.run(["npx", "--yes", GLTFPACK, "-i", raw, "-o", dst, *PACK_ARGS], capture_output=True, text=True, cwd=REPO)
        if run.returncode != 0 or not os.path.exists(dst):
            raise RuntimeError(f"gltfpack failed: {(run.stderr or run.stdout)[:400]}")
        lods.append({"level": name, "file": f"rocks/{file}", "tris": mesh.tris, "verts": mesh.verts, "bytes": os.path.getsize(dst), "doubleSided": True, "morph": False})
    shutil.rmtree(work, ignore_errors=True)
    kind, variant = a.id.rsplit("-", 1)
    reach = max(abs(v) for v in bounds["min"][::2] + bounds["max"][::2])
    entry = {"set": "rocks", "kind": kind, "variant": variant, "bounds": bounds, "lods": lods, "attach": 0,
             "height": round(bounds["max"][1], 2), "group": "rock",
             "lod_distances": [round(12 + 6 * reach, 1), round(28 + 12 * reach, 1), round(70 + 25 * reach, 1)],
             "source": {"vendor": "tripo", "file": os.path.basename(a.src), "made_by": "scripts/ark-assets/tripo_rock.py"}}
    print("ENTRY " + json.dumps(entry))


main()
