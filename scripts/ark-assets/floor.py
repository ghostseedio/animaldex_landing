"""Forest floor: fallen logs in three stages of decay (fresh, mossy, rotten), twig sets,
pinecones and leaf-litter patches (decals made of real lying leaves, with a mottled base).
"""

import math

import numpy as np

import plants
import trees
from arkgeo import (UP, Asset, Mesh, attach, fbm, hexc, jitter, leaf_blade, mix, norm, perp, place_frame, rotate,
                    smoothstep, thin, tube, uv_sphere, vertex_normals)

G = lambda *h: [hexc(x) for x in h]


def end_cap(centre, axis, radius, sides, rings, rot, heart, sap, bark, rng, hollow=0.0):
    """A sawn or broken end: concentric growth rings in vertex colour (or a dark hollow). Close up (many rings): a darker
    heartwood, rings that wobble, radial checks (the splits a drying end opens) and a grey weathered band by the bark."""
    axis = norm(axis)
    checks = [(rng.uniform(0, 2 * math.pi), rng.uniform(0.45, 0.85)) for _ in range(3 if rings >= 9 else 0)]
    x = perp(axis)
    z = np.cross(axis, x)
    P = [centre - axis * hollow * radius * 1.5]
    C = [hexc("#140e0a") if hollow else heart]
    for i in range(1, rings + 1):
        t = i / rings
        for j in range(sides):
            a = 2 * math.pi * j / sides
            r = radius * t * (1 + 0.04 * math.sin(a * 3 + i))
            depth = (1 - t) * hollow * radius * 1.5
            P.append(centre + (x * math.cos(a) + z * math.sin(a)) * r - axis * depth)
            if hollow:
                C.append(mix(hexc("#140e0a"), sap, smoothstep(0.55, 1.0, t)))
            else:
                ring = 0.5 + 0.5 * math.sin(t * (46 if rings >= 9 else 22) + 0.35 * math.sin(a * 2 + i) + rng.uniform(0, 0.3))
                col = mix(heart * np.array([0.72, 0.68, 0.64, 1]), sap, smoothstep(0.15, 0.45, t)) if rings >= 9 else mix(heart, sap, t)
                col = col * np.array([0.8 + 0.2 * ring] * 3 + [1])
                if rings >= 9:
                    # The weathered rim (grey), and the checks: dark wedges from the middle outwards.
                    col = mix(col, hexc("#8c857a"), 0.55 * smoothstep(0.8, 0.97, t))
                    for (ca, reach) in checks:
                        da = abs(math.atan2(math.sin(a - ca), math.cos(a - ca)))
                        if da < 0.09 and 0.12 < t < reach:
                            col = col * np.array([0.42, 0.4, 0.38, 1])
                C.append(col)
    C[-sides:] = [bark] * sides
    P = np.array(P)
    F = [[0, 1 + j, 1 + (j + 1) % sides] for j in range(sides)]
    for i in range(rings - 1):
        for j in range(sides):
            a0 = 1 + i * sides + j
            a1 = 1 + i * sides + (j + 1) % sides
            F += [[a0, a0 + sides, a1 + sides], [a0, a1 + sides, a1]]
    N = np.tile(axis, (len(P), 1))
    if hollow:
        N = vertex_normals(P, np.array(F))
        if (N.mean(0) @ axis) < 0:
            N = -N
    return P, np.array(F), N, np.array(C)


LOGS = {
    "fresh": dict(bark=hexc("#8a6e52"), dark=hexc("#4a3a2c"), moss=None, heart=hexc("#c8a070"), sap=hexc("#e2c494"),
                  stubs=6, sag=0.0, hollow=0.0, broken=False, fungi=0, rough=0.1),
    "mossy": dict(bark=hexc("#7a6a56"), dark=hexc("#40342a"), moss=dict(color=hexc("#5e7e34"), lo=0.35, hi=0.8),
                  heart=hexc("#9a7a52"), sap=hexc("#b49268"), stubs=3, sag=0.04, hollow=0.0, broken=False, fungi=6,
                  rough=0.05),
    "rotten": dict(bark=hexc("#6a5644"), dark=hexc("#33281e"), moss=dict(color=hexc("#62803a"), lo=0.3, hi=0.8),
                   heart=hexc("#7a5a3a"), sap=hexc("#8a6a48"), stubs=1, sag=0.12, hollow=0.62, broken=True, fungi=10,
                   rough=0.1, peel=True),
}


def bark_ridge(a, t, seed):
    """Furrowed bark's ridges (0 in a furrow, 1 on a ridge): about 9 round, wandering slowly along the length."""
    wander = 0.7 * np.sin(t * 9.0 + seed) + 0.35 * np.sin(t * 23.0 + seed * 0.7)
    return np.abs(np.sin(a * 9 + wander)) ** 0.4


def bark_relief(S, seed, k, detail, rng_knots):
    """The log's surface, as tube()'s ring_shape: its old lumps (rough), plus close up (lod0) furrowed bark (long ridges
    that wander along the trunk), a few knots where branches were, and on the rotten logs open splits. lod1 keeps a
    softer version of the same so the hand-over does not pop."""
    knots = [(rng_knots.uniform(0.08, 0.92), rng_knots.uniform(0, 2 * math.pi), rng_knots.uniform(0.07, 0.14))
             for _ in range(5 if detail == 0 else 3)]
    furrow = 0.1 if S["broken"] else 0.085
    soft = 1.0 if detail == 0 else 0.45

    def shape(i, a):
        t = i / max(k - 1, 1)
        m = 1 + S["rough"] * np.cos(a * 5 + i * 2.1 * (26 / max(k, 1))) * 0.8 + 0.03 * np.cos(a * 11)
        # Furrowed bark: ridges about 7 round, wandering slowly along the length.
        ridge = bark_ridge(a, t, seed)
        m = m + soft * furrow * (ridge - 0.65)
        # Knots: a swelling round an old branch's base.
        for (tk, ak, h) in knots:
            da = np.angle(np.exp(1j * (a - ak)))
            m = m + soft * h * math.exp(-((t - tk) / 0.035) ** 2) * np.exp(-(da / 0.32) ** 2)
        # Rotten: open splits along the grain.
        if S["broken"]:
            split = np.sin(a * 3 + 1.3 * math.sin(t * 6 + seed))
            m = m - soft * 0.09 * np.clip((split - 0.9) / 0.1, 0, 1)
        return m
    return shape


def log(stage, variant, seed):
    S = LOGS[stage]
    rng = np.random.default_rng(seed)
    L = rng.uniform(3.0, 4.2) * (1 if variant == "a" else 0.7)
    R0 = rng.uniform(0.26, 0.34) * (1 if variant == "a" else 0.8)
    # The axis: along X, lying on the ground, with a gentle bend and (rotten) a sag in the middle.
    t = np.linspace(0, 1, 16)
    bend = rng.uniform(-0.25, 0.25)
    pieces = [(0.0, 0.58), (0.62, 1.0)] if S["broken"] else [(0.0, 1.0)]
    bark_spec = dict(bark=dict(color=S["bark"], dark=S["dark"], fx=5, fy=5, contrast=1.3, moss=S["moss"]))
    base_fn = trees.bark_color_fn(bark_spec, 1.0)

    groove = {"k": None, "seed": seed}

    def color_fn(P, N, ring, angles):
        C = base_fn(P, N, ring, angles)
        if groove["k"]:
            g = bark_ridge(angles, np.asarray(ring, dtype=float) / max(groove["k"] - 1, 1), groove["seed"])
            C = C.copy()
            C[:, :3] *= (0.55 + 0.45 * g)[:, None]
        if S["moss"] is not None:
            # Moss in patches (it was one soft smear): where the patch noise is low the bark shows through.
            green = np.clip((C[:, 1] - np.maximum(C[:, 0], C[:, 2])) * 9, 0, 1)
            patch = smoothstep(-0.06, 0.08, fbm(P * 3.1, 3, seed=seed * 0.37))
            bare = S["bark"] * np.array([0.8, 0.8, 0.8, 1])
            C = mix(C, bare, green * (1 - patch))
        if S.get("peel"):
            pe = fbm(P * 2.2 + seed, 2)
            C = mix(C, hexc("#9a6a3e"), smoothstep(0.15, 0.3, pe) * (1 - smoothstep(0.3, 0.8, N[:, 1])) * 0.85)
        return C

    lods, pts = [], []
    for detail, (sides, rings_k) in enumerate([(36, 3.0), (14, 0.8), (6, 0.3)]):
        m = Mesh()
        for pi, (t0, t1) in enumerate(pieces):
            k = max(3, int(26 * (t1 - t0) * rings_k) + 1)
            tt = np.linspace(t0, t1, k)
            x = (tt - 0.5) * L
            sag = S["sag"] * np.sin(tt * math.pi) * R0 * 3
            r = R0 * (1 - 0.25 * tt) * (1 + 0.05 * np.sin(tt * 13 + seed))
            y = r - 0.12 * R0 - sag
            z = bend * (tt - 0.5) ** 2 * L * 0.4
            path = np.stack([x, y, z], 1)
            ring_shape = bark_relief(S, seed + pi * 7, k, detail, rng_knots=np.random.default_rng(seed + 31 + pi)) if detail < 2 else None
            groove["k"], groove["seed"] = (k, seed + pi * 7) if detail < 2 else (None, seed)
            P, F, N, C, W = tube(path, r, sides, cap_end=False, color_fn=color_fn, ring_shape=ring_shape)
            m.add(P, F, N, C, np.zeros((len(P), 4)))
            # Ends: sawn rings (fresh), or broken/hollow (rotten).
            for end, idx in ((0, 0), (1, -1)):
                c = path[idx]
                ax = norm(path[1] - path[0]) * (-1 if end == 0 else 1) if end == 0 else norm(path[-1] - path[-2])
                hollow = S["hollow"] if (S["broken"] and ((pi == 0 and end == 1) or (pi == 1 and end == 0))) or \
                    (S["hollow"] and end == 1 and pi == len(pieces) - 1) else 0.0
                EP, EF, EN, EC = end_cap(c, ax, r[idx] * 0.97, sides, [18, 3, 1][detail], 0, S["heart"], S["sap"],
                                         S["bark"], rng, hollow=hollow)
                m.add(EP, EF, EN, EC, np.zeros((len(EP), 4)))
                if detail == 0 and hollow:
                    pts.append(attach("burrow_entrance", c - ax * r[idx] * 0.3 + UP * (-r[idx] * 0.45), ax, -ax,
                                      (0.02, round(float(r[idx]) * 1.1, 3)), lod=0, spot="leaf_litter",
                                      note="into the hollow log"))
            if detail == 0:
                limb = trees.Limb(path, r, 1, 0, 0, 0)
                for tq in np.linspace(0.15, 0.85, 4):
                    p, d, rr = limb.at(tq)
                    pts.append(attach("log_top", p + UP * rr, UP, d, (0.005, round(float(rr) * 2.5, 3)), lod=0,
                                      spot="bark"))
                    side = norm(np.cross(d, UP))
                    pts.append(attach("bark", p + side * rr, side, UP, (0.003, round(float(rr), 3)), lod=0, spot="bark"))
                p, d, rr = limb.at(0.5)
                side = norm(np.cross(d, UP))
                pts.append(attach("burrow_entrance" if stage != "fresh" else "crevice",
                                  p + side * rr * 0.9 - UP * (p[1] - 0.02), side, -side, (0.01, round(float(rr), 3)),
                                  lod=0, spot="leaf_litter", note="the gap under the log"))
        # Branch stubs.
        r2 = np.random.default_rng(seed + 1)
        for s in range(S["stubs"] if detail < 2 else min(2, S["stubs"])):
            tq = r2.uniform(0.15, 0.85)
            x0 = (tq - 0.5) * L
            a = r2.uniform(-0.6, 3.7)
            d = norm(np.array([r2.uniform(-0.3, 0.6), math.sin(a) * 0.9 + 0.3, math.cos(a)]))
            rr = R0 * (1 - 0.25 * tq)
            base = np.array([x0, rr - 0.12 * R0, bend * (tq - 0.5) ** 2 * L * 0.4])
            ln = r2.uniform(0.25, 0.6) * (0.4 if stage == "rotten" else 1)
            sp = np.array([base, base + d * ln * 0.5, base + d * ln])
            P, F, N, C, W = tube(sp, [rr * 0.3, rr * 0.22, rr * 0.18], max(4, sides // 2), cap_end=False,
                                 color_fn=color_fn)
            m.add(P, F, N, C, np.zeros((len(P), 4)))
            EP, EF, EN, EC = end_cap(sp[-1], d, rr * 0.18, max(4, sides // 2), 1, 0, S["heart"], S["sap"], S["bark"], r2)
            m.add(EP, EF, EN, EC, np.zeros((len(EP), 4)))
        # Fungi on the mossy and rotten logs.
        if detail < 2 and S["fungi"]:
            r3 = np.random.default_rng(seed + 2)
            M = plants.MUSHROOMS["mushroom-mycena" if stage == "rotten" else "mushroom-inkcap"]
            for f in range(S["fungi"] if detail == 0 else S["fungi"] // 2):
                tq = r3.uniform(0.1, 0.9)
                ang = r3.uniform(-1.2, 1.2)
                rr = R0 * (1 - 0.25 * tq)
                cen = np.array([(tq - 0.5) * L, rr - 0.12 * R0, bend * (tq - 0.5) ** 2 * L * 0.4])
                n = np.array([0, math.cos(ang), math.sin(ang)])
                plants.mushroom_one(M, cen + n * rr * 0.95, r3.uniform(0.6, 1.0), n - UP, r3, detail, m, r3.uniform())
                if detail == 0 and f < 3:
                    pts.append(attach("fungus_cap", cen + n * (rr + 0.06), UP, [1, 0, 0], (0.002, 0.02), lod=0,
                                      spot="leaf_litter"))
        lods.append(m)
    return Asset("floor", f"log-{stage}", variant, lods, None, thin(pts, 20, rng),
                 dict(height=round(float(lods[0].bounds()[1][1]), 2), length=round(L, 2), group="log",
                      decay=stage, lod_distances=[10.0, 25.0, 60.0], view=dict(elev=25)), double_sided=False)


# MARK: - Twigs, pinecones

def twigs(variant, seed):
    rng = np.random.default_rng(seed)
    sticks = []
    for i in range(14 if variant == "a" else 24):
        a, r = rng.uniform(0, 2 * math.pi), 0.6 * math.sqrt(rng.uniform())
        c = np.array([math.cos(a) * r, 0, math.sin(a) * r])
        d = norm(np.array([math.cos(rng.uniform(0, 6.28)), 0, math.sin(rng.uniform(0, 6.28))]))
        L = rng.uniform(0.15, 0.55)
        R = rng.uniform(0.006, 0.016)
        pts = trees.grow_path(rng, c - d * L / 2, d, L, L / 5, 0, 0.12)
        pts[:, 1] = R + np.abs(rng.normal(0, 0.006, len(pts)))
        kids = []
        for k in range(int(rng.integers(0, 3))):
            tq = rng.uniform(0.3, 0.8)
            limb = trees.Limb(pts, np.full(len(pts), R), 1, 0, 0, 0)
            p, dd, _ = limb.at(tq)
            cd = norm(rotate(dd, UP, rng.choice([-1, 1]) * rng.uniform(0.4, 0.9)))
            kp = np.array([p, p + cd * L * 0.2, p + cd * L * 0.35])
            kp[:, 1] = R * 0.7
            kids.append(kp)
        sticks.append(dict(pts=pts, R=R, kids=kids, col=jitter(G("#6a5038", "#7a6046", "#5a4434", "#8a7a64")[i % 4], rng, 0.1)))
    lods = []
    for detail, sides in enumerate([4, 3, 3]):
        m = Mesh()
        keep = sticks if detail < 2 else sticks[::3]
        for st in keep:
            sp = st["pts"] if detail == 0 else st["pts"][[0, len(st["pts"]) // 2, -1]]
            P, F, N, C, W = tube(sp, np.linspace(st["R"], st["R"] * 0.6, len(sp)) * (1 if detail < 2 else 1.6), sides,
                                 color=st["col"], cap_end=False)
            m.add(P, F, N, C, np.zeros((len(P), 4)))
            if detail == 0:
                for kp in st["kids"]:
                    P, F, N, C, W = tube(kp, [st["R"] * 0.6, st["R"] * 0.45, st["R"] * 0.3], 3, color=st["col"], cap_end=False)
                    m.add(P, F, N, C, np.zeros((len(P), 4)))
        lods.append(m)
    pts = [attach("leaf_litter", st["pts"][len(st["pts"]) // 2] + UP * st["R"], UP, st["pts"][-1] - st["pts"][0],
                  (0.002, 0.05), lod=0, spot="leaf_litter") for st in sticks[:8]]
    return Asset("floor", "twigs", variant, lods, None, pts,
                 dict(height=0.04, group="litter", lod_distances=[4.0, 10.0, 20.0], view=dict(elev=40)),
                 double_sided=False)


def pinecone(m, c, axis, L, R, kind, detail, rng):
    axis = norm(axis)
    x = perp(axis)
    z = np.cross(axis, x)
    col = hexc("#7a5434" if kind == "pine" else "#8a6440")
    tipc = hexc("#a87c50" if kind == "pine" else "#b08a5a")
    if detail == 0:
        n = 44 if kind == "pine" else 56
        golden = math.pi * (3 - math.sqrt(5))
        # Core.
        P, F = uv_sphere(4, 6)
        core = P * np.array([R * 0.45, L * 0.48, R * 0.45])
        core = c + core[:, 0:1] * x + (core[:, 1:2] + L * 0.5) * axis + core[:, 2:3] * z
        m.add(core, F, None, np.tile(col * np.array([0.6, 0.6, 0.6, 1]), (len(core), 1)), np.zeros((len(core), 4)))
        for i in range(n):
            t = (i + 0.5) / n
            a = i * golden
            prof = math.sin(math.pi * min(1.0, 0.1 + t * 0.95)) ** 0.7
            out = x * math.cos(a) + z * math.sin(a)
            base = c + axis * (t * L) + out * R * 0.35 * prof
            sc = R * (0.35 + 0.65 * prof) * (0.9 if kind == "pine" else 0.7)
            tip = base + out * sc + axis * sc * (0.25 if kind == "pine" else 0.5)
            side = np.cross(axis, out) * sc * 0.45
            P = np.array([base - side, base + side, tip + side * 0.3, tip - side * 0.3, base + axis * sc * 0.4])
            F = [[0, 1, 2], [0, 2, 3], [4, 3, 2], [4, 2, 1], [4, 0, 3]]
            C = np.array([col * np.array([0.7, 0.7, 0.7, 1]), col * np.array([0.7, 0.7, 0.7, 1]), tipc, tipc, col])
            m.add(P, F, None, C, np.zeros((5, 4)))
    else:
        sides = 8 if detail == 1 else 5
        t = np.linspace(0, 1, 6 if detail == 1 else 3)
        prof = R * (0.25 + 0.75 * np.sin(np.pi * np.clip(0.1 + t * 0.95, 0, 1)) ** 0.7)
        prof[-1] = R * 0.15
        pts = c + np.outer(t * L, axis)
        P, F, N, C, W = tube(pts, prof, sides, color=col)
        m.add(P, F, N, C, np.zeros((len(P), 4)))


def pinecones(variant, seed):
    rng = np.random.default_rng(seed)
    kind = "pine" if variant == "a" else "spruce"
    items = []
    for i in range(7):
        a, r = rng.uniform(0, 2 * math.pi), 0.45 * math.sqrt(rng.uniform())
        c = np.array([math.cos(a) * r, 0, math.sin(a) * r])
        L = rng.uniform(0.05, 0.07) if kind == "pine" else rng.uniform(0.09, 0.13)
        R = L * (0.38 if kind == "pine" else 0.25)
        ax = norm(np.array([math.cos(rng.uniform(0, 6.28)), rng.uniform(-0.1, 0.25), math.sin(rng.uniform(0, 6.28))]))
        items.append(dict(c=c + UP * R * 0.9 - ax * L * 0.5, ax=ax, L=L, R=R))
    lods = []
    for detail in range(3):
        m = Mesh()
        for it in (items if detail < 2 else items[:3]):
            pinecone(m, it["c"], it["ax"], it["L"], it["R"], kind, detail, rng)
        lods.append(m)
    pts = [attach("leaf_litter", it["c"] + UP * it["R"] * 1.6, UP, it["ax"], (0.002, 0.04), lod=0, spot="leaf_litter")
           for it in items[:4]]
    return Asset("floor", f"pinecones-{kind}", "a", lods, None, pts,
                 dict(height=0.06, group="litter", lod_distances=[3.0, 8.0, 16.0], view=dict(elev=35)),
                 double_sided=False)


# MARK: - Leaf litter

LITTER = {
    "autumn": dict(colors=G("#a8582a", "#c87a2a", "#d8a03a", "#8a4a26", "#b86a30", "#6a4a2a", "#c8b04a", "#7a8a3a"),
                   bits=G("#3e2c1e", "#4e3624", "#5a4028"), shapes=["maple", "oak", "blade"], size=(0.07, 0.12), n=230,
                   n_bits=120),
    "conifer": dict(colors=G("#b07a44", "#c08850", "#9a6a3a", "#c8a068", "#8a5a34"), bits=G("#5a3e26", "#6a4a2e"),
                    shapes=["needle"], size=(0.045, 0.07), n=900, n_bits=60, cones=5),
    "tropical": dict(colors=G("#6a5a2a", "#8a6a30", "#4a5a2a", "#a07a3a", "#5a4a24"), bits=G("#2e2418", "#3a2c1e"),
                     shapes=["blade"], size=(0.2, 0.34), n=95, n_bits=80),
}


def lying_leaf(shape, L, rng):
    if shape == "maple":
        # Five pointed lobes around the stalk end.
        P, F = [[0, 0, 0]], []
        k = 10
        for j in range(k):
            a = -math.pi * 0.95 + 2 * math.pi * 0.95 * j / (k - 1)
            r = L * (1.0 if j % 2 == 0 else 0.45)
            P.append([math.sin(a) * r, 0, math.cos(a) * r * 0.9 + L * 0.2])
        for j in range(k - 1):
            F.append([0, 1 + j, 2 + j])
        P = np.array(P, float)
        fl = np.linalg.norm(P, axis=1) / L
        P[:, 1] = 0.12 * L * (fl ** 2) * rng.uniform(0.3, 1.0)
        return P, np.array(F), fl
    if shape == "oak":
        P, F, fl = plants.toothed_leaf(L, L * 0.3, 3)
        P[:, 1] *= -1
        P[:, 1] += 0.08 * L * fl ** 2
        return P, F, fl
    if shape == "needle":
        w = 0.0035
        P = np.array([[-w, 0, 0], [w, 0, 0], [0, 0, L]])
        return P, np.array([[0, 1, 2]]), np.array([0, 0, 1.0])
    P, F, fl = leaf_blade(L, L * 0.22, -0.2, -0.15, 0.45, 1)
    return P, F, fl


def litter(variant, seed):
    """Fallen leaves, needles or fronds scattered loose on the ground (no base plate: they sit on the
    terrain's own soil), thickest in the middle and thinning out to a ragged edge so the patch has
    no outline, with small dark humus flecks among them. Far LODs keep fewer, larger cards."""
    kind = {"a": "autumn", "b": "conifer", "c": "tropical"}[variant]
    S = LITTER[kind]
    rng = np.random.default_rng(seed)
    R = 1.0

    def place(n, inner=0.55):
        out = []
        while len(out) < n:
            a, r = rng.uniform(0, 2 * math.pi), R * math.sqrt(rng.uniform())
            edge = 1 + 0.25 * fbm(np.array([[math.cos(a) * 2, math.sin(a) * 2, seed]]), 2)[0]
            if r > R * edge or rng.uniform() > 1 - 0.9 * smoothstep(inner, 1.0, r / (R * edge)):
                continue
            out.append((a, r))
        return out

    leaves = []
    for i, (a, r) in enumerate(place(S["n"])):
        c = np.array([math.cos(a) * r, 0.004 + rng.uniform(0, 0.012), math.sin(a) * r])
        fwd = np.array([math.cos(rng.uniform(0, 6.28)), rng.uniform(-0.15, 0.15), math.sin(rng.uniform(0, 6.28))])
        up = norm(UP + rng.normal(0, 0.15, 3))
        col = jitter(S["colors"][int(rng.integers(len(S["colors"])))], rng, 0.1, 0.03)
        col[:3] *= rng.uniform(0.7, 1.0)
        leaves.append(dict(c=c, fwd=fwd, up=up, L=rng.uniform(*S["size"]), shape=S["shapes"][i % len(S["shapes"])],
                           col=col))
    bits = []
    for a, r in place(S["n_bits"], inner=0.3):
        bits.append(dict(c=np.array([math.cos(a) * r, 0.003, math.sin(a) * r]), a=rng.uniform(0, 6.28),
                         s=rng.uniform(0.02, 0.05), col=jitter(S["bits"][int(rng.integers(len(S["bits"])))], rng, 0.08)))
    lods, pts = [], []
    for detail, (keep, scale, bit_keep) in enumerate([(1.0, 1.0, 1.0), (0.32, 1.5, 0.0), (0.1, 2.4, 0.0)]):
        m = Mesh()
        order = np.random.default_rng(seed + 9).permutation(len(leaves))
        for idx in order[: max(6, int(len(leaves) * keep))]:
            l = leaves[idx]
            shape = l["shape"] if detail == 0 else ("needle" if l["shape"] == "needle" else "blade")
            Pl, Fl, fl = lying_leaf(shape, l["L"] * scale, rng)
            if shape == "needle" and detail:
                Pl[:2, 0] *= scale  # far needles stay visible: wider, not only longer
            Pw, x, y, z = place_frame(Pl, l["c"], l["fwd"], l["up"])
            Cl = np.tile(l["col"], (len(Pw), 1))
            Cl[:, :3] *= (0.85 + 0.2 * fl)[:, None]
            m.add(Pw, Fl, np.tile(norm(y + UP), (len(Pw), 1)), Cl, np.zeros((len(Pw), 4)))
        for b in bits[: int(len(bits) * bit_keep)]:
            ang = b["a"] + np.array([0, 2.2, 4.1])
            Pb = b["c"] + np.stack([np.cos(ang), np.zeros(3), np.sin(ang)], 1) * b["s"] * np.array([1.0, 0.7, 0.85])[:, None]
            m.add(Pb, [[0, 2, 1]], np.tile(UP, (3, 1)), np.tile(b["col"], (3, 1)), np.zeros((3, 4)))
        if S.get("cones") and detail < 2:
            for k in range(S["cones"]):
                a, r = rng.uniform(0, 6.28), rng.uniform(0.1, 0.7)
                ax = np.array([math.cos(a + 1), 0.1, math.sin(a + 1)])
                pinecone(m, np.array([math.cos(a) * r, 0.03, math.sin(a) * r]) - ax * 0.05, ax, 0.11, 0.03, "spruce",
                         detail, rng)
        lods.append(m)
    for l in leaves[:: max(1, len(leaves) // 10)]:
        pts.append(attach("leaf_litter", l["c"] + UP * 0.01, UP, l["fwd"], (0.001, 0.12), lod=0, spot="leaf_litter"))
    return Asset("floor", f"litter-{kind}", "a", lods, None, pts,
                 dict(height=0.03, group="litter", decal=True,
                      note="loose leaves, needles or fronds (no base plate), about 1 m across, thinning to a ragged "
                           "edge: lay it on the terrain's soil, scale and rotate freely",
                      lod_distances=[6.0, 15.0, 40.0], view=dict(elev=55)))


def all_floor(only=None):
    jobs = [
        ("log-fresh", lambda: log("fresh", "a", 1101)), ("log-fresh", lambda: log("fresh", "b", 1102)),
        ("log-mossy", lambda: log("mossy", "a", 1111)), ("log-mossy", lambda: log("mossy", "b", 1112)),
        ("log-rotten", lambda: log("rotten", "a", 1121)), ("log-rotten", lambda: log("rotten", "b", 1122)),
        ("twigs", lambda: twigs("a", 1131)), ("twigs", lambda: twigs("b", 1132)),
        ("pinecones-pine", lambda: pinecones("a", 1141)), ("pinecones-spruce", lambda: pinecones("b", 1142)),
        ("litter-autumn", lambda: litter("a", 1151)), ("litter-conifer", lambda: litter("b", 1152)),
        ("litter-tropical", lambda: litter("c", 1153)),
    ]
    for name, job in jobs:
        if only and not any(name.startswith(o) for o in only):
            continue
        yield job
