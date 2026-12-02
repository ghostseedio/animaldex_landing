/**
 * The zoo's barriers, each enclosure type as a real zoo builds it (lane GC; docs/ark/town-island.md §13), always on
 * the plot's own boundary, which stays the hard collider (`obstacles.ts`, decision 149: zoo fences and nets have no
 * gap) and the residents' mask 0.4 m inside it (T3): what changes is only what the visitors see.
 *
 * - **Big cats:** laminated glass viewing panels along the visitors' path on a low plinth, welded mesh above and on the
 *   other sides to 4.5 m, its top cranked inwards (the overhang a leopard cannot climb past).
 * - **Bears and wolves:** a glass front on a stone plinth; rockwork walls with a mesh fence on top along the sides and
 *   back, and hot wires on stand-offs inside the mesh.
 * - **Savanna paddocks:** a dry-stone wall on the path side with a low rail on it (a ha-ha seen from the path);
 *   timber posts with tensioned cables and a mesh skirt on the other sides.
 * - **Hoofstock paddocks:** a four-rail timber post-and-rail fence with stock mesh on its lower half.
 * - **Children's farm:** a low post-and-rail fence with stock mesh, the visitors' side planted.
 * - **Small mammals:** a low brick wall with clear panels on it and an inward lip (a meerkat cannot climb glass).
 * - **Penguin and seal pools:** a glass balustrade on the front (the pool seen through it), rockwork round the rest.
 * - **Aviaries:** green steel posts and a ring beam, an arched roof frame, and fine stainless netting on the walls and
 *   roof that the eye sees through: the birds are seen inside (the net shader's wires are drawn at their real 1.5 mm
 *   on a 25 mm mesh close up, a faint veil far away, `render/index.ts` netMaterial).
 *
 * Signs are plain coloured boards with a simple pictogram shape: no text.
 *
 * Into the zoo's chunks: solids (posts, walls, rails), the net channel (mesh and netting: its `tag` 0 mesh, 1 fine
 * netting, 2 clear glass).
 */

import {corners, hashText, rng, type Box, type Pt} from "@/ark-scene/islands/town/geom";
import {townHeight} from "@/ark-scene/islands/town/ground";
import type {ZooEnclosure} from "@/ark-scene/islands/town/areas";
import {at, Geo, isWoodSurface, tone, woodTag, type Frame, type V3} from "@/ark-scene/islands/town/render/kit";
import {SURFACE} from "@/ark-scene/islands/town/render/buildings";
import {TOWN_V3} from "@/ark-scene/islands/town/layout";

type RGB = [number, number, number];
type Parts = {solid: Geo; net: Geo};

const H = (x: number, z: number) => townHeight(x, z);
const STEEL_GREEN = tone("#2f4a38");
const MESH = tone("#2a2d2f");
const NETTING = tone("#3a3f42");
const GLASS = tone("#c8dde0");
const STONE = tone("#a59c8a");
// (ark-world, decision 447: the rockwork round the predators' areas read as rows of pale eggs; darker and warmer, each boulder its own tone.)
const ROCK = tone("#7b7266");
const ROCK_WARM = tone("#86705a");
const BRICK = tone("#8c5a48");
const TIMBER = tone("#7a5a3e");
const CABLE = tone("#3a3a3a");
const COPING = tone("#c9c0ac");
/** A coping's dressed stone: a pale buff sandstone. */
const COPING_STONE = tone("#bcae92");

/** The net channel's tags: welded mesh, fine aviary netting, clear glass. */
export const NET_MESH = 0;
export const NET_FINE = 1;
export const NET_GLASS = 2;
/**
 * ZOO-GRAPHICS pass 2: galvanised stock (hinge-joint) mesh, its tag 3 + the corner's height up the mesh (m, under 1): the
 * shader lays the line wires by it, so they sag with the panel (`render/index.ts` netMaterial).
 */
export const NET_STOCK = 3;
const GALVANISED = tone("#a7adb0");
const STEEL_DARK = tone("#3c3d3e");

function shade(c: RGB, k: number): RGB {
    return [c[0] * k, c[1] * k, c[2] * k];
}

/** A vertical panel along a ground segment a→b, from `y0` to `y1` over the ground at each end (net channel, tagged). */
function panel(net: Geo, a: Pt, b: Pt, y0: number, y1: number, tag: number, colour: RGB) {
    const ga = H(a.x, a.z);
    const gb = H(b.x, b.z);
    net.tag = tag;
    net.quad([a.x, ga + y0, a.z], [b.x, gb + y0, b.z], [b.x, gb + y1, b.z], [a.x, ga + y1, a.z], colour);
    net.tag = 0;
}

/** A segment's frame at its middle (local z along it). */
function segFrame(a: Pt, b: Pt): Frame & {length: number} {
    const x = (a.x + b.x) / 2;
    const z = (a.z + b.z) / 2;
    return {x, y: H(x, z), z, rot: Math.atan2(-(b.x - a.x), b.z - a.z), length: Math.hypot(b.x - a.x, b.z - a.z)};
}

/**
 * What a barrier's parts are made of (ZOO-GRAPHICS: the building shader's surfaces, `surface-detail.ts`): its colour
 * says which, so every call keeps its colour and gets its material.
 */
function surfaceOf(colour: RGB): number {
    // (A shade of a palette colour is that colour's material: its channels in the same proportions.)
    const like = (base: RGB) => Math.abs(colour[0] / base[0] - colour[1] / base[1]) < 0.02 && Math.abs(colour[0] / base[0] - colour[2] / base[2]) < 0.02;
    if (like(TIMBER)) return SURFACE.sawn;
    if (like(BRICK)) return SURFACE.brick;
    if (like(ROCK) || like(ROCK_WARM)) return SURFACE.rockwork;
    if (like(STEEL_GREEN) || like(CABLE)) return SURFACE.steel;
    return SURFACE.plinth;
}

/** Posts along a segment every `spacing` m (and at its ends); timber ones with a weathering cap, steel ones a cap plate. */
function posts(solid: Geo, a: Pt, b: Pt, spacing: number, height: number, size: number, colour: RGB, kind = surfaceOf(colour)) {
    const length = Math.hypot(b.x - a.x, b.z - a.z);
    const n = Math.max(1, Math.round(length / spacing));
    solid.as(kind, () => {
        for (let k = 0; k <= n; k++) {
            const x = a.x + ((b.x - a.x) * k) / n;
            const z = a.z + ((b.z - a.z) * k) / n;
            const f: Frame = {x, y: H(x, z), z, rot: Math.atan2(-(b.x - a.x), b.z - a.z)};
            solid.box(f, 0, -0.2, 0, size, height + 0.2, size, colour);
            // (Under the cap a hair, so the post's own top never fights it.)
            if (kind === SURFACE.sawn) solid.pyramid(f, 0, height - 0.001, 0, size, size * 0.3, shade(colour, 1.08));
            else if (kind === SURFACE.steel) solid.box(f, 0, height - 0.001, 0, size + 0.02, 0.012, size + 0.02, shade(colour, 0.9));
        }
    });
}

/** A horizontal member along a segment at a height (a rail, a cable, a coping). */
function rail(solid: Geo, a: Pt, b: Pt, y: number, w: number, h: number, colour: RGB, kind = surfaceOf(colour)) {
    const f = segFrame(a, b);
    solid.as(kind, () => solid.box(f, 0, y, 0, w, h, f.length + w, colour));
}

/**
 * A wall along a segment (`thick` across, `height` up from below the ground), coping on top: cast concrete unless told
 * (`body`: dry stone, brick), its coping a cast concrete cap with a drip each side.
 */
function wall(solid: Geo, a: Pt, b: Pt, height: number, thick: number, colour: RGB, coping = COPING, body = surfaceOf(colour)) {
    const f = segFrame(a, b);
    solid.as(body, () => solid.box(f, 0, -0.3, 0, thick, height + 0.3, f.length + thick, colour));
    solid.as(SURFACE.plinth, () => {
        solid.box(f, 0, height, 0, thick + 0.08, 0.08, f.length + thick + 0.08, coping);
        // A weathered top: the cap's crown a little raised (a shallow ridge sheds the rain).
        solid.box(f, 0, height + 0.08, 0, thick * 0.55, 0.018, f.length + thick + 0.06, shade(coping, 1.03));
    });
}

/**
 * ZOO-GRAPHICS pass 2 (the coordinator: "the savanna stone is oversized and cartoon-like ... use real scale (20–40 cm
 * stones), mortar lines, irregular coursing, weathering/dirt at the foot, moss in the shade side, a proper coping
 * stone"): a mortared rubble wall (`surface-detail.ts` masonry; the foot's dirt and algae as every wall's) under a
 * saddleback coping of separate dressed stones, 45–75 cm long, 6 cm over each face with a weathered crown, bedded on mortar
 * that shows in the joints between them. Its body and footprint are `wall()`'s.
 */
function rubbleWall(solid: Geo, a: Pt, b: Pt, height: number, thick: number, colour: RGB, seed: number) {
    const f = segFrame(a, b);
    solid.as(SURFACE.masonry, () => solid.box(f, 0, -0.3, 0, thick, height + 0.3, f.length + thick, colour));
    const r = rng(seed);
    const w = thick + 0.12;
    const h = 0.1;
    const rise = 0.06;
    // The mortar bed under the coping (seen in the joints), a little inside its faces.
    solid.as(SURFACE.plinth, () => solid.box(f, 0, height - 0.005, 0, w - 0.05, h - 0.01, f.length + thick, shade(COPING, 0.92)));
    const len = f.length + thick + 0.06;
    let z = -len / 2;
    solid.as(SURFACE.dressed, () => {
        while (z < len / 2 - 0.05) {
            const l = Math.min(0.45 + r() * 0.3, len / 2 - z);
            const k = 0.86 + r() * 0.2;
            const c = shade(COPING_STONE, k);
            copingStone(solid, f, z + 0.006, z + l - 0.006, w, h, rise, height, c, shade(c, 1.04));
            z += l;
        }
    });
}

/** One saddleback coping stone along the wall's z from `z0` to `z1`: square sides `h` high, its top rising `rise` to a ridge. */
function copingStone(solid: Geo, f: Frame, z0: number, z1: number, w: number, h: number, rise: number, y: number, colour: RGB, top: RGB) {
    const P = (x: number, yy: number, zz: number) => at(f, x, y + yy, zz);
    const hw = w / 2;
    const side = (k: number): RGB => [colour[0] * k, colour[1] * k, colour[2] * k];
    // Sides, ends, the two sloping tops (wound outward, as the kit's box).
    solid.quad(P(hw, 0, z1), P(hw, 0, z0), P(hw, h, z0), P(hw, h, z1), side(0.93));
    solid.quad(P(-hw, 0, z0), P(-hw, 0, z1), P(-hw, h, z1), P(-hw, h, z0), side(0.9));
    solid.quad(P(hw, h, z1), P(hw, h, z0), P(0, h + rise, z0), P(0, h + rise, z1), top);
    solid.quad(P(-hw, h, z0), P(-hw, h, z1), P(0, h + rise, z1), P(0, h + rise, z0), shade(top, 0.97));
    for (const [z, flip] of [[z0, true], [z1, false]] as const) {
        const pts = [P(-hw, 0, z), P(hw, 0, z), P(hw, h, z), P(0, h + rise, z), P(-hw, h, z)];
        const o = flip ? [0, 4, 3, 2, 1] : [0, 1, 2, 3, 4];
        solid.tri(pts[o[0]], pts[o[1]], pts[o[2]], side(0.86));
        solid.tri(pts[o[0]], pts[o[2]], pts[o[3]], side(0.86));
        solid.tri(pts[o[0]], pts[o[3]], pts[o[4]], side(0.86));
    }
    // Its drip: the underside of the overhang, darker.
    solid.quad(P(hw, 0, z0), P(hw, 0, z1), P(-hw, 0, z1), P(-hw, 0, z0), side(0.6));
}

/**
 * ZOO-PENGUINS: a dressed stone wall: a darker plinth course, piers every ~2.8 m standing proud of it and over it, a pale
 * coping (boxes only: a few dozen triangles a side).
 */
function stoneWall(solid: Geo, a: Pt, b: Pt, height: number, thick: number, colour: RGB) {
    const f = segFrame(a, b);
    solid.box(f, 0, -0.3, 0, thick, height + 0.3, f.length + thick, colour);
    solid.box(f, 0, -0.3, 0, thick + 0.06, 0.7, f.length + thick + 0.06, shade(colour, 0.78));
    const n = Math.max(1, Math.round(f.length / 2.8));
    for (let i = 0; i <= n; i++) {
        const z = -f.length / 2 + (f.length * i) / n;
        solid.box(f, 0, -0.3, z, thick + 0.14, height + 0.42, 0.42, shade(colour, 0.9 + ((i * 37) % 10) / 100));
        solid.box(f, 0, height + 0.12, z, thick + 0.22, 0.08, 0.5, COPING);
    }
    solid.box(f, 0, height, 0, thick + 0.08, 0.07, f.length + thick + 0.08, shade(COPING, 0.92));
}

/**
 * Rockwork: a wall of lumpy boulders along a segment. ZOO-GRAPHICS (`sculpted`): as a zoo's sculpted rock wall is, a
 * core of rockwork (beds and joints, `surface-detail.ts`) with fewer, broader boulders set into it, low and high in
 * turn, overlapping, so it reads as one outcrop, not a row of eggs. (The penguins' pool keeps the row: ZOO-PENGUINS's.)
 */
function rockwork(solid: Geo, a: Pt, b: Pt, height: number, seed: number, sculpted = false) {
    const f = segFrame(a, b);
    solid.as(SURFACE.rockwork, () => solid.box(f, 0, -0.3, 0, 0.8, height * (sculpted ? 0.72 : 0.6) + 0.3, f.length + 0.6, shade(ROCK, 0.8)));
    const r = rng(seed);
    if (sculpted) {
        for (let t = 0.4 + r() * 0.6; t < f.length; t += 1.5 + r() * 1.2) {
            const p = at(f, (r() - 0.5) * 0.35, 0, -f.length / 2 + t);
            const tall = r() < 0.45;
            const sx = 0.55 + r() * 0.3;
            const sz = 0.9 + r() * 0.7;
            const sy = height * (tall ? 0.8 + r() * 0.25 : 0.45 + r() * 0.2);
            const base = r() < 0.3 ? ROCK_WARM : ROCK;
            const id = hashText(`${seed}:s${t.toFixed(1)}`);
            // (Its long side, its own z, along the wall.)
            solid.rock(p[0], p[1] - 0.2, p[2], sx, sy + 0.2, sz, f.rot + (r() - 0.5) * 0.5, shade(base, 0.6 + r() * 0.22), id, 1, false);
        }
        return;
    }
    for (let t = 0.5; t < f.length; t += 0.9 + r() * 0.7) {
        const p = at(f, (r() - 0.5) * 0.3, 0, -f.length / 2 + t);
        // Weathered boulders, rounder at their tops, set into each other.
        // (p2, town2: the island's weathered boulder, worn round and shaded smooth (`kit.ts` rock, 80 faces as the
        // blob was), not a faceted ball; set 15 cm into the ground, its top where the ball's was.)
        const mid = height * (0.3 + r() * 0.3);
        const sx = 0.6 + r() * 0.35;
        const sy = height * (0.3 + r() * 0.2);
        const sz = 0.55 + r() * 0.3;
        const base = r() < 0.3 ? ROCK_WARM : ROCK;
        const tone = shade(base, 0.8 + r() * 0.34);
        const id = hashText(`${seed}:${t.toFixed(1)}`);
        solid.rock(p[0], p[1] - 0.15, p[2], sx, mid + sy * 0.75 + 0.15, sz, (id % 628) / 100, tone, id, 1);
    }
}

/** Glass viewing panels along a segment between slim frames, on a plinth `plinth` high, `height` tall over the ground. */
function glazing(parts: Parts, a: Pt, b: Pt, plinth: number, height: number, frame: RGB, ownPlinth = true) {
    const length = Math.hypot(b.x - a.x, b.z - a.z);
    const n = Math.max(1, Math.round(length / 2.4));
    for (let k = 0; k < n; k++) {
        const p0 = {x: a.x + ((b.x - a.x) * k) / n, z: a.z + ((b.z - a.z) * k) / n};
        const p1 = {x: a.x + ((b.x - a.x) * (k + 1)) / n, z: a.z + ((b.z - a.z) * (k + 1)) / n};
        panel(parts.net, p0, p1, plinth, height, NET_GLASS, GLASS);
    }
    posts(parts.solid, a, b, length / n, height, 0.1, frame);
    rail(parts.solid, a, b, height - 0.06, 0.12, 0.12, frame);
    // The glazing shoe the panes stand in, on the plinth (ZOO-GRAPHICS).
    rail(parts.solid, a, b, plinth, 0.09, 0.07, shade(frame, 0.85), SURFACE.steel);
    if (plinth > 0 && ownPlinth) wall(parts.solid, a, b, plinth, 0.4, STONE);
}

/** A welded-mesh fence: posts, top and bottom rails, the mesh; `crank`: the top bent `crank` m inwards at 45° (toward `inward`). */
function meshFence(parts: Parts, a: Pt, b: Pt, from: number, height: number, inward: Pt | null, crank = 0, colour = STEEL_GREEN, ownPosts = true) {
    if (ownPosts) posts(parts.solid, a, b, 3, height, 0.12, colour);
    else posts(parts.solid, a, b, Math.hypot(b.x - a.x, b.z - a.z) / Math.max(1, Math.round(Math.hypot(b.x - a.x, b.z - a.z) / 2.4)), height, 0.1, colour);
    rail(parts.solid, a, b, height - 0.05, 0.08, 0.08, colour);
    rail(parts.solid, a, b, from + 0.02, 0.06, 0.06, colour);
    panel(parts.net, a, b, from, height, NET_MESH, MESH);
    if (crank > 0 && inward) {
        // The cranked top: a sloping band of mesh over the residents' side.
        const ga = H(a.x, a.z);
        const gb = H(b.x, b.z);
        const ix = inward.x * crank * 0.7;
        const iz = inward.z * crank * 0.7;
        parts.net.tag = NET_MESH;
        parts.net.quad([a.x, ga + height, a.z], [b.x, gb + height, b.z], [b.x + ix, gb + height + crank * 0.7, b.z + iz], [a.x + ix, ga + height + crank * 0.7, a.z + iz], MESH);
        parts.net.tag = 0;
        rail(parts.solid, {x: a.x + ix, z: a.z + iz}, {x: b.x + ix, z: b.z + iz}, height + crank * 0.7, 0.07, 0.07, colour);
    }
}

/** A triangle wound to face the way its normals do (a face seen from behind is lit as its back). */
function outTri(geo: Geo, a: V3, b: V3, c: V3, na: V3, nb: V3, nc: V3, colour: RGB) {
    const e1: V3 = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
    const e2: V3 = [c[0] - a[0], c[1] - a[1], c[2] - a[2]];
    const n: V3 = [e1[1] * e2[2] - e1[2] * e2[1], e1[2] * e2[0] - e1[0] * e2[2], e1[0] * e2[1] - e1[1] * e2[0]];
    if (n[0] * (na[0] + nb[0] + nc[0]) + n[1] * (na[1] + nb[1] + nc[1]) + n[2] * (na[2] + nb[2] + nc[2]) >= 0) geo.triShaded(a, b, c, na, nb, nc, colour, colour, colour);
    else geo.triShaded(a, c, b, na, nc, nb, colour, colour, colour);
}

/**
 * ZOO-GRAPHICS pass 2 (the coordinator: "round or sawn posts with grain and end checks"): a machine-rounded timber post at
 * (x, z), radius `r`, from 0.25 m under the ground to `height` over it, shaded round, its grain up it (the sawn kind's
 * splits and checks), its top cut on a slope to shed the rain (end grain, rings and radial checks: `surface-detail.ts`).
 */
function roundPost(solid: Geo, x: number, z: number, height: number, r: number, colour: RGB, seed: number) {
    const g = H(x, z);
    const sides = 10;
    const dir = ((seed % 628) / 100);
    const slope = 0.36;
    const before = solid.surface;
    solid.surface = SURFACE.sawn;
    const n: V3[] = [];
    const lo: V3[] = [];
    const hi: V3[] = [];
    for (let i = 0; i < sides; i++) {
        const t = (i / sides) * Math.PI * 2;
        const c = Math.cos(t);
        const sn = Math.sin(t);
        n.push([c, 0, sn]);
        lo.push([x + c * r, g - 0.25, z + sn * r]);
        hi.push([x + c * r, g + height - slope * r * (1 + Math.cos(t - dir)), z + sn * r]);
    }
    for (let i = 0; i < sides; i++) {
        const j = (i + 1) % sides;
        outTri(solid, lo[i], hi[j], lo[j], n[i], n[j], n[j], colour);
        outTri(solid, lo[i], hi[i], hi[j], n[i], n[i], n[j], colour);
    }
    const cn = Math.hypot(slope * Math.cos(dir), 1, slope * Math.sin(dir));
    const capN: V3 = [(slope * Math.cos(dir)) / cn, 1 / cn, (slope * Math.sin(dir)) / cn];
    const centre: V3 = [x, g + height - slope * r, z];
    const end = shade(colour, 1.12);
    for (let i = 0; i < sides; i++) outTri(solid, centre, hi[i], hi[(i + 1) % sides], capN, capN, capN, end);
    solid.surface = before;
}

/** A sawn member `w` wide and `h` deep from `a` to `b` (any pitch: a rail following the ground, a gate's brace), its grain along it. */
function member(solid: Geo, a: V3, b: V3, w: number, h: number, colour: RGB, caps = false) {
    const dx = b[0] - a[0];
    const dy = b[1] - a[1];
    const dz = b[2] - a[2];
    const l = Math.hypot(dx, dy, dz);
    if (l < 1e-4) return;
    const u: V3 = [dx / l, dy / l, dz / l];
    let sx = -u[2];
    let sz = u[0];
    const sl = Math.hypot(sx, sz);
    if (sl < 1e-4) {
        sx = 1;
        sz = 0;
    } else {
        sx /= sl;
        sz /= sl;
    }
    const v: V3 = [-sz * u[1], sz * u[0] - sx * u[2], sx * u[1]];
    const side: V3 = [sx, 0, sz];
    const corner = (p: V3, i: number): V3 => {
        const cs = [[1, 1], [-1, 1], [-1, -1], [1, -1]][i];
        return [p[0] + side[0] * cs[0] * w * 0.5 + v[0] * cs[1] * h * 0.5, p[1] + v[1] * cs[1] * h * 0.5, p[2] + side[2] * cs[0] * w * 0.5 + v[2] * cs[1] * h * 0.5];
    };
    const before = solid.surface;
    solid.surface = woodTag(SURFACE.sawn, u[0], u[1], u[2]);
    const normals: V3[] = [v, side.map((c) => -c) as V3, v.map((c) => -c) as V3, side];
    for (let i = 0; i < 4; i++) {
        const j = (i + 1) % 4;
        const na = normals[i];
        const k = i === 0 ? 1.06 : i === 2 ? 0.8 : 0.92;
        const col = shade(colour, k);
        outTri(solid, corner(a, i), corner(b, i), corner(b, j), na, na, na, col);
        outTri(solid, corner(a, i), corner(b, j), corner(a, j), na, na, na, col);
    }
    if (caps) {
        const back: V3 = [-u[0], -u[1], -u[2]];
        for (const [p, nn] of [[a, back], [b, u]] as const) {
            outTri(solid, corner(p, 0), corner(p, 1), corner(p, 2), nn, nn, nn, shade(colour, 1.1));
            outTri(solid, corner(p, 0), corner(p, 2), corner(p, 3), nn, nn, nn, shade(colour, 1.1));
        }
    }
    solid.surface = before;
}

/** Points every `spacing` m along a segment, its ends included. */
function stations(a: Pt, b: Pt, spacing: number): Pt[] {
    const n = Math.max(1, Math.round(Math.hypot(b.x - a.x, b.z - a.z) / spacing));
    return Array.from({length: n + 1}, (_, k) => ({x: a.x + ((b.x - a.x) * k) / n, z: a.z + ((b.z - a.z) * k) / n}));
}

/**
 * A morticed post-and-rail run along a segment (the coordinator: "rails notched into the posts"): round posts every
 * `spacing` m, each bay's rails sawn, run from post to post into a mortise in each (its dark slot shows round the rail
 * where it enters), each rail a hair off true. `gate`: the bay (index) hung with a field gate instead of rails.
 */
function postAndRail(solid: Geo, a: Pt, b: Pt, spacing: number, height: number, r: number, rails: number[], railW: number, railH: number, seed: number, gate = -1) {
    const pts = stations(a, b, spacing);
    const rr = rng(seed);
    pts.forEach((p, k) => {
        const hanging = gate >= 0 && (k === gate || k === gate + 1);
        roundPost(solid, p.x, p.z, height + (hanging ? 0.12 : 0), hanging ? r * 1.35 : r, shade(TIMBER, 0.9 + rr() * 0.2), hashText(`${seed}:${k}`));
    });
    for (let k = 1; k < pts.length; k++) {
        const p = pts[k - 1];
        const q = pts[k];
        if (k - 1 === gate) {
            fieldGate(solid, p, q, height, r * 1.35, seed);
            continue;
        }
        const along = Math.atan2(-(q.x - p.x), q.z - p.z);
        for (const y of rails) {
            const c = shade(TIMBER, 1.02 + rr() * 0.16);
            const dy0 = (rr() - 0.5) * 0.012;
            const dy1 = (rr() - 0.5) * 0.012;
            member(solid, [p.x, H(p.x, p.z) + y + dy0, p.z], [q.x, H(q.x, q.z) + y + dy1, q.z], railW, railH, c);
        }
        // The mortises: a dark slot a little larger than the rail where it enters each post.
        for (const [post, turn] of [[p, along], [q, along]] as const) {
            for (const y of rails) solid.box({x: post.x, y: H(post.x, post.z), z: post.z, rot: turn}, 0, y - railH / 2 - 0.007, 0, railW + 0.012, railH + 0.014, r * 2 + 0.008, shade(TIMBER, 0.3));
        }
    }
    return pts;
}

/**
 * A field gate hung in the bay from `p` (the hanging post) to `q` (the shutting post): a heavier hanging stile, a lighter
 * shutting stile, five bars (the top one deepest), a brace from the foot of the hanging stile to the top of the shutting
 * one, galvanised strap hinges on the top and bottom bars hooked on pins in the post, a latch and its catch.
 */
function fieldGate(solid: Geo, p: Pt, q: Pt, height: number, postR: number, seed: number) {
    const len = Math.hypot(q.x - p.x, q.z - p.z);
    const ux = (q.x - p.x) / len;
    const uz = (q.z - p.z) / len;
    const g = Math.max(H(p.x, p.z), H(q.x, q.z));
    const x0 = postR + 0.03;
    const x1 = len - postR - 0.02;
    const top = Math.min(height - 0.08, 1.25);
    const bottom = 0.1;
    const P = (s: number, y: number): V3 => [p.x + ux * s, g + y, p.z + uz * s];
    const wood = shade(TIMBER, 1.12);
    // Stiles.
    member(solid, P(x0 + 0.045, bottom - 0.03), P(x0 + 0.045, top + 0.02), 0.09, 0.09, shade(wood, 0.95), true);
    member(solid, P(x1 - 0.035, bottom - 0.03), P(x1 - 0.035, top + 0.02), 0.07, 0.07, shade(wood, 0.95), true);
    // Bars: closer near the foot (to stop lambs and kids), the top bar deepest.
    const ys = [0, 0.18, 0.4, 0.66, 1].map((t) => bottom + (top - bottom) * t);
    ys.forEach((y, i) => member(solid, P(x0, y), P(x1, y), 0.04, i === ys.length - 1 ? 0.11 : 0.07, wood, true));
    // The brace, from the hanging stile's foot to the shutting stile's top.
    member(solid, P(x0 + 0.06, bottom + 0.04), P(x1 - 0.06, top - 0.06), 0.035, 0.07, shade(wood, 1.04), true);
    // Strap hinges and their pins (galvanised), the latch and its catch.
    solid.as(SURFACE.steel, () => {
        for (const y of [ys[0], ys[ys.length - 1]]) {
            for (const side of [-1, 1]) {
                const off: [number, number] = [-uz * side * 0.024, ux * side * 0.024];
                const a = P(postR * 0.2, y);
                const b = P(x0 + 0.42, y);
                member(solid, [a[0] + off[0], a[1], a[2] + off[1]], [b[0] + off[0], b[1], b[2] + off[1]], 0.006, 0.045, GALVANISED, true);
            }
            const pin = P(0, y);
            solid.cylinder({x: pin[0], y: pin[1] - 0.06, z: pin[2], rot: 0}, 0, 0, 0, 0.016, 0.016, 0.12, GALVANISED, 8);
            for (const k of [0.15, 0.3]) {
                const bolt = P(x0 + k, y);
                for (const side of [-1, 1]) solid.cylinder({x: bolt[0] - uz * side * 0.03, y: bolt[1] - 0.008, z: bolt[2] + ux * side * 0.03, rot: 0}, 0, 0, 0, 0.012, 0.012, 0.016, shade(GALVANISED, 0.85), 6);
            }
        }
        const latchY = ys[3];
        member(solid, P(x1 - 0.2, latchY + 0.05), P(len - postR * 0.3, latchY + 0.05), 0.012, 0.03, GALVANISED, true);
        const cpost = P(len, latchY);
        solid.box({x: cpost[0], y: cpost[1], z: cpost[2], rot: Math.atan2(-ux, uz)}, 0, 0, -postR - 0.01, 0.06, 0.12, 0.03, STEEL_DARK);
    });
    void seed;
}

/**
 * Galvanised stock mesh (hinge-joint: line wires closer near the foot, stays every 15 cm, a knot at each crossing) on the
 * fence's own posts from `y0` to `y1` over the ground, sagging between each two posts (its top `sag` m low at the middle
 * and its wires with it).
 */
function stockMesh(net: Geo, pts: Pt[], y0: number, y1: number, sag = 0.035, skip = -1) {
    const h = Math.min(y1 - y0, 0.95);
    const steps = 4;
    for (let k = 1; k < pts.length; k++) {
        if (k - 1 === skip) continue;
        const p = pts[k - 1];
        const q = pts[k];
        const at2 = (t: number, top: boolean): V3 => {
            const x = p.x + (q.x - p.x) * t;
            const z = p.z + (q.z - p.z) * t;
            const drop = Math.sin(Math.PI * t) * (top ? sag : sag * 0.3);
            return [x, H(x, z) + (top ? y0 + h : y0) - drop, z];
        };
        for (let i = 0; i < steps; i++) {
            const t0 = i / steps;
            const t1 = (i + 1) / steps;
            const a = at2(t0, false);
            const b = at2(t1, false);
            const c = at2(t1, true);
            const d = at2(t0, true);
            netTri(net, a, b, c, NET_STOCK, NET_STOCK, NET_STOCK + h, GALVANISED);
            netTri(net, a, c, d, NET_STOCK, NET_STOCK + h, NET_STOCK + h, GALVANISED);
        }
    }
}

/** A net triangle with its own tag at each corner (the stock mesh's height up it). */
function netTri(net: Geo, a: V3, b: V3, c: V3, ta: number, tb: number, tc: number, colour: RGB) {
    net.tri(a, b, c, colour);
    const n = net.extra.length;
    net.extra[n - 3] = ta;
    net.extra[n - 2] = tb;
    net.extra[n - 1] = tc;
}

/** A plain sign board by the path: a coloured panel on two posts with a simple round pictogram, no lettering. */
function sign(solid: Geo, p: Pt, rot: number, colour: RGB) {
    const f: Frame = {x: p.x, y: H(p.x, p.z), z: p.z, rot};
    solid.as(SURFACE.sawn, () => {
        for (const lx of [-0.55, 0.55]) solid.box(f, lx, 0, 0, 0.08, 1.5, 0.08, shade(TIMBER, 0.8));
    });
    solid.as(SURFACE.paint, () => {
        solid.box(f, 0, 0.9, 0.05, 1.3, 0.75, 0.05, colour);
        solid.box(f, 0, 0.9, 0.05, 1.36, 0.06, 0.06, shade(colour, 0.6));
    });
    solid.cylinder({...f, rot: rot}, -0.3, 1.1, 0.085, 0.16, 0.16, 0.01, tone("#f2ecd8"), 10);
}

/**
 * The barrier round one open enclosure (house types are lane TB's: their walls are their bounds). The front (local +z)
 * is on the visitors' path.
 */
export function zooBarrier(parts: Parts, e: ZooEnclosure) {
    const s: Box = e.slot.at;
    const k = corners(s);
    // corners(): k[0] (-w/2, -d/2), k[1] (+w/2, -d/2), k[2] (+w/2, +d/2), k[3] (-w/2, +d/2) in the box's frame.
    const front: [Pt, Pt] = [k[3], k[2]];
    const others: Array<[Pt, Pt]> = [[k[2], k[1]], [k[1], k[0]], [k[0], k[3]]];
    const middle = {x: s.x, z: s.z};
    const inwardOf = (a: Pt, b: Pt) => {
        const m = {x: (a.x + b.x) / 2, z: (a.z + b.z) / 2};
        const l = Math.hypot(middle.x - m.x, middle.z - m.z) || 1;
        return {x: (middle.x - m.x) / l, z: (middle.z - m.z) / l};
    };
    const seed = e.slot.seed;
    const signAt = (lx: number) => {
        const c = Math.cos(s.rot);
        const sn = Math.sin(s.rot);
        const lz = s.d / 2 + 1.2;
        return {x: s.x + lx * c - lz * sn, z: s.z + lx * sn + lz * c};
    };
    switch (e.type) {
        case "big_cats":
            if (TOWN_V3) {
                // WORLD-TOWN v3 (the coordinator: "the black mesh fence dominates every eye-level view ... keep mesh only
                // for aviaries and primates"): glass at the path, and round the rest a ha-ha: a dry-stone wall with
                // round posts and taut cables on it, seen over. (The room and its colliders are unchanged.)
                glazing(parts, front[0], front[1], 0.5, 2.8, STEEL_GREEN);
                others.forEach(([a, b], i) => {
                    rubbleWall(parts.solid, a, b, 1.3, 0.7, tone("#a39a86"), hashText(`${seed}:ha-ha${i}`));
                    postAndRail(parts.solid, a, b, 3, 2.6, 0.08, [2.5], 0.1, 0.1, hashText(`${seed}:cats${i}`));
                    for (const y of [1.7, 2.1]) rail(parts.solid, a, b, y, 0.02, 0.02, CABLE);
                });
                sign(parts.solid, signAt(-s.w / 2 + 2), s.rot, tone("#c8862a"));
                break;
            }
            glazing(parts, front[0], front[1], 0.5, 3.0, STEEL_GREEN);
            meshFence(parts, front[0], front[1], 3.0, 4.5, inwardOf(front[0], front[1]), 1.4, STEEL_GREEN, false);
            for (const [a, b] of others) meshFence(parts, a, b, 0, 4.5, inwardOf(a, b), 1.4);
            sign(parts.solid, signAt(-s.w / 2 + 2), s.rot, tone("#c8862a"));
            break;
        case "bears_wolves":
            glazing(parts, front[0], front[1], 0.6, 2.6, STEEL_GREEN);
            for (const [a, b] of others) {
                rockwork(parts.solid, a, b, 1.8, hashText(`${seed}:${a.x.toFixed(1)}`), true);
                // (WORLD-TOWN v3: no mesh over the rockwork, the hot wires alone.)
                if (!TOWN_V3) meshFence(parts, a, b, 1.6, 3.2, inwardOf(a, b), 0.8);
                // Hot wires on stand-offs, a hand inside the mesh.
                const i = inwardOf(a, b);
                for (const y of [2.1, 2.7]) rail(parts.solid, {x: a.x + i.x * 0.2, z: a.z + i.z * 0.2}, {x: b.x + i.x * 0.2, z: b.z + i.z * 0.2}, y, 0.02, 0.02, CABLE);
            }
            sign(parts.solid, signAt(-s.w / 2 + 2), s.rot, tone("#6a5a3a"));
            break;
        case "savanna_paddocks": {
            // The path side: a dry-stone wall, a low rail on it; elsewhere timber posts and tensioned cables.
            rubbleWall(parts.solid, front[0], front[1], 1.1, 0.6, tone("#a39a86"), hashText(`${seed}:ha-ha`));
            // (ZOO-GRAPHICS pass 2: round posts set into the wall, the rail morticed into them; round strainer posts and
            // stock mesh round the rest.)
            postAndRail(parts.solid, front[0], front[1], 3, 1.6, 0.075, [1.5], 0.1, 0.1, hashText(`${seed}:front`));
            others.forEach(([a, b], i) => {
                const pts = postAndRail(parts.solid, a, b, 3, 2.4, 0.085, [2.3], 0.12, 0.14, hashText(`${seed}:side${i}`));
                for (const y of [0.9, 1.35, 1.8]) rail(parts.solid, a, b, y, 0.025, 0.025, CABLE);
                // (WORLD-TOWN v3: post and wire, no stock mesh.)
                if (!TOWN_V3) stockMesh(parts.net, pts, 0.02, 0.85);
            });
            sign(parts.solid, signAt(-s.w / 2 + 3), s.rot, tone("#b8862e"));
            break;
        }
        case "hoofstock_paddocks":
        case "childrens_farm": {
            const tall = e.type === "childrens_farm" ? 1.15 : 1.6;
            const rails = e.type === "childrens_farm" ? 3 : 4;
            // (ZOO-GRAPHICS pass 2: round posts, morticed rails, galvanised stock mesh sagging between the posts; a field gate
            // hung on strap hinges in one bay: the children's farm's on its front, where visitors come in; the paddock's at
            // the side, for the keepers.)
            const railYs = Array.from({length: rails}, (_, i) => 0.3 + (i * (tall - 0.4)) / (rails - 1));
            [front, ...others].forEach(([a, b], side) => {
                const bays = Math.max(1, Math.round(Math.hypot(b.x - a.x, b.z - a.z) / 2.4));
                const gate = side === (e.type === "childrens_farm" ? 0 : 1) && bays >= 3 ? Math.floor(bays / 2) : -1;
                const pts = postAndRail(parts.solid, a, b, 2.4, tall, 0.07, railYs, 0.05, 0.11, hashText(`${seed}:pr${side}`), gate);
                if (!TOWN_V3) stockMesh(parts.net, pts, 0.03, tall * 0.55, 0.035, gate);
            });
            sign(parts.solid, signAt(-s.w / 2 + 2), s.rot, tone(e.type === "childrens_farm" ? "#3a7a4a" : "#5a6a3a"));
            break;
        }
        case "small_mammals":
            for (const [a, b] of [front, ...others]) {
                // (ZOO-GRAPHICS pass 2: the brick plinth shows; the glazing's own concrete one was drawn over it.)
                wall(parts.solid, a, b, 0.6, 0.3, BRICK, COPING, SURFACE.brick);
                glazing(parts, a, b, 0.6, 1.5, STEEL_GREEN, false);
                // The inward lip on top of the glass.
                const i = inwardOf(a, b);
                rail(parts.solid, {x: a.x + i.x * 0.15, z: a.z + i.z * 0.15}, {x: b.x + i.x * 0.15, z: b.z + i.z * 0.15}, 1.5, 0.3, 0.04, STEEL_GREEN);
            }
            sign(parts.solid, signAt(-s.w / 2 + 1.5), s.rot, tone("#8a6a3a"));
            break;
        case "penguin_seal_pools":
            // ZOO-PENGUINS: frameless-looking glass on a low stone plinth at the front; round the rest a plain dark backing
            // wall the exhibit's crag cliff stands against (`render/penguin-pool.ts`: the cliff, the sign at the deck). The
            // egg-row rockwork (`rockwork`) is the bears' and wolves' only.
            if (e.pool && e.pool.length === 4) {
                glazing(parts, front[0], front[1], 0.3, 1.15, tone("#5d6468"));
                for (const [a, b] of others) stoneWall(parts.solid, a, b, 1.35, 0.45, shade(ROCK, 0.66));
                break;
            }
            glazing(parts, front[0], front[1], 0.25, 1.25, STEEL_GREEN);
            for (const [a, b] of others) rockwork(parts.solid, a, b, 1.9, hashText(`${seed}:${a.x.toFixed(1)}`));
            sign(parts.solid, signAt(-s.w / 2 + 2), s.rot, tone("#2f6a8a"));
            break;
        default:
            if (e.type === "aviaries") aviary(parts, s, seed, signAt(-s.w / 2 + 2));
    }
}

/**
 * A square steel tube from `a` to `b` (`size` across), any pitch: a member of a frame that follows a curve (an aviary's
 * arch rib, a purlin between two ribs, a brace). Four faces, no caps (its ends meet other members).
 */
export function strut(geo: Geo, a: V3, b: V3, size: number, colour: RGB) {
    const dx = b[0] - a[0];
    const dy = b[1] - a[1];
    const dz = b[2] - a[2];
    const l = Math.hypot(dx, dy, dz);
    if (l < 1e-4) return;
    const ux = dx / l;
    const uy = dy / l;
    const uz = dz / l;
    // A side vector across the member (level), and the member's own up.
    let sx = -uz;
    let sz = ux;
    let sy = 0;
    const sl = Math.hypot(sx, sz);
    if (sl < 1e-4) {
        sx = 1;
        sz = 0;
    } else {
        sx /= sl;
        sz /= sl;
    }
    const vx = sy * uz - sz * uy;
    const vy = sz * ux - sx * uz;
    const vz = sx * uy - sy * ux;
    const h = size / 2;
    const ring = (p: V3): V3[] => [
        [p[0] + (sx + vx) * h, p[1] + (sy + vy) * h, p[2] + (sz + vz) * h],
        [p[0] + (-sx + vx) * h, p[1] + (-sy + vy) * h, p[2] + (-sz + vz) * h],
        [p[0] + (-sx - vx) * h, p[1] + (-sy - vy) * h, p[2] + (-sz - vz) * h],
        [p[0] + (sx - vx) * h, p[1] + (sy - vy) * h, p[2] + (sz - vz) * h]
    ];
    const r0 = ring(a);
    const r1 = ring(b);
    // (ZOO-GRAPHICS: timber's grain along the member, `kit.ts` woodTag.)
    const wood = isWoodSurface(geo.surface) ? geo.surface : 0;
    if (wood) geo.surface = woodTag(wood, ux, uy, uz);
    for (let i = 0; i < 4; i++) {
        const j = (i + 1) % 4;
        const k = i === 0 ? 1.06 : i === 2 ? 0.78 : 0.9;
        geo.quad(r0[i], r0[j], r1[j], r1[i], [colour[0] * k, colour[1] * k, colour[2] * k]);
    }
    if (wood) geo.surface = wood;
}

/** The aviary's frame, its shape for the checks (`ark-zoo-aviary.test.ts`): wall height, the roof's rise, bay spacing. */
export const AVIARY = {height: 6.5, rise: 1.8, bay: 2.9, segments: 12} as const;

/**
 * The aviary's frame as points (pure, for the drawing and the tests). A barrel-vaulted flight aviary as zoos build
 * them: green steel posts on every side at one bay spacing, a ring beam on their tops, arched ribs across the SHORT
 * span springing from the post tops of the long sides (one rib per post pair, so every rib lands on a post), purlins
 * along the vault joining the ribs, the netting on the walls and laid on the vault exactly over the ribs.
 *
 * (The owner, 2026-11-16: "the aviary roof needs fixing looks like random bars". The old roof's ribs were level boxes
 * stepped along the arch, eight separate dashes per rib with gaps between, running down the long side at their own
 * 3 m spacing that matched no post, and floating at the plot's middle ground height while the posts followed the
 * ground: from above a field of loose bars.)
 */
export function aviaryFrame(s: Box) {
    const {height, rise, bay, segments} = AVIARY;
    // Span across the short side; stations along the long side.
    const spanX = s.w <= s.d;
    const span = spanX ? s.w : s.d;
    const long = spanX ? s.d : s.w;
    const f: Frame = {x: s.x, y: 0, z: s.z, rot: s.rot};
    const ground = (u: number, v: number): V3 => {
        const p = spanX ? at(f, u, 0, v) : at(f, v, 0, u);
        return [p[0], H(p[0], p[2]), p[2]];
    };
    const lift = (p: V3, y: number): V3 => [p[0], p[1] + y, p[2]];
    const bays = Math.max(2, Math.round(long / bay));
    const spanBays = Math.max(2, Math.round(span / bay));
    const stations = Array.from({length: bays + 1}, (_, j) => -long / 2 + (long * j) / bays);
    // Each rib: from the left post's top to the right one's, the arch's rise over the straight line between them.
    const ribs = stations.map((v) => {
        const left = lift(ground(-span / 2, v), height);
        const right = lift(ground(span / 2, v), height);
        return Array.from({length: segments + 1}, (_, i) => {
            const t = i / segments;
            const p = spanX ? at(f, -span / 2 + span * t, 0, v) : at(f, v, 0, -span / 2 + span * t);
            return [p[0], left[1] + (right[1] - left[1]) * t + Math.sin(Math.PI * t) * rise, p[2]] as V3;
        });
    });
    // The posts round the walls: the long sides' at the stations, the short sides' at their own bays.
    const longSide = (u: number) => stations.map((v) => ground(u, v));
    const shortSide = (v: number) => Array.from({length: spanBays + 1}, (_, i) => ground(-span / 2 + (span * i) / spanBays, v));
    // The walls as closed runs of post feet (in order round the plot).
    const walls: V3[][] = [longSide(-span / 2), longSide(span / 2), shortSide(-long / 2), shortSide(long / 2)];
    return {spanX, span, long, ribs, walls, stations, top: (p: V3) => lift(p, height)};
}

/**
 * ZOO-FIX: the aviary's roof over a point (m, the town's frame): its netting laid on the vault (`aviaryFrame`): the
 * posts' tops either side of the short span, the arch's rise over the line between them. Pure: its kept flyers' flight
 * room (`islands/town/placement.ts` flightRoomOf).
 */
export function aviaryRoof(s: Box, x: number, z: number): number {
    const {height, rise} = AVIARY;
    const spanX = s.w <= s.d;
    const span = spanX ? s.w : s.d;
    const c = Math.cos(s.rot);
    const n = Math.sin(s.rot);
    const lx = (x - s.x) * c + (z - s.z) * n;
    const lz = -(x - s.x) * n + (z - s.z) * c;
    const u = spanX ? lx : lz;
    const v = spanX ? lz : lx;
    const f: Frame = {x: s.x, y: 0, z: s.z, rot: s.rot};
    const post = (side: number) => {
        const p = spanX ? at(f, side * span / 2, 0, v) : at(f, v, 0, side * span / 2);
        return H(p[0], p[2]) + height;
    };
    const t = Math.min(Math.max(u / span + 0.5, 0), 1);
    const left = post(-1);
    return left + (post(1) - left) * t + Math.sin(Math.PI * t) * rise;
}

/**
 * An aviary: a barrel-vaulted steel frame (`aviaryFrame`), fine stainless netting on the walls and over the vault, a
 * low plinth round the foot, the keepers' netted double-door porch, the sign.
 */
function aviary(parts: Parts, s: Box, seed: number, signPoint: Pt) {
    // (ZOO-GRAPHICS: its frame painted steel, its kerb cast concrete.)
    parts.solid.as(SURFACE.steel, () => aviaryParts(parts, s, seed, signPoint));
}

function aviaryParts(parts: Parts, s: Box, seed: number, signPoint: Pt) {
    const frame = aviaryFrame(s);
    const {ribs, walls} = frame;
    const n = AVIARY.segments;
    const post = 0.14;
    // The walls: a post at every foot, the ring beam and a mid rail between their tops, a plinth, the netting per bay.
    for (const feet of walls) {
        for (let k = 0; k < feet.length; k++) {
            const g = feet[k];
            strut(parts.solid, [g[0], g[1] - 0.2, g[2]], frame.top(g), post, STEEL_GREEN);
            if (k === 0) continue;
            const a = feet[k - 1];
            const ta = frame.top(a);
            const tb = frame.top(g);
            strut(parts.solid, [ta[0], ta[1] - 0.06, ta[2]], [tb[0], tb[1] - 0.06, tb[2]], 0.13, STEEL_GREEN);
            strut(parts.solid, [a[0], a[1] + 2.4, a[2]], [g[0], g[1] + 2.4, g[2]], 0.07, STEEL_GREEN);
            // The plinth: a low concrete kerb the netting is clamped to.
            parts.solid.as(SURFACE.plinth, () => strut(parts.solid, [a[0], a[1] + 0.05, a[2]], [g[0], g[1] + 0.05, g[2]], 0.22, COPING));
            parts.net.tag = NET_FINE;
            parts.net.quad([a[0], a[1] - 0.1, a[2]], [g[0], g[1] - 0.1, g[2]], tb, ta, NETTING);
            parts.net.tag = 0;
        }
    }
    // The vault: each rib a run of tubes on the arch, purlins along it at the quarter points and the crown.
    for (const rib of ribs) for (let i = 0; i < n; i++) strut(parts.solid, rib[i], rib[i + 1], 0.12, STEEL_GREEN);
    const purlins = [Math.round(n / 4), Math.round(n / 2), Math.round((3 * n) / 4)];
    for (let j = 1; j < ribs.length; j++) for (const i of purlins) strut(parts.solid, ribs[j - 1][i], ribs[j][i], 0.08, STEEL_GREEN);
    // The netting laid over the vault (on the ribs, a hair above them) and the two gable ends under the end ribs.
    parts.net.tag = NET_FINE;
    const up = (p: V3): V3 => [p[0], p[1] + 0.07, p[2]];
    for (let j = 1; j < ribs.length; j++) for (let i = 0; i < n; i++) parts.net.quad(up(ribs[j - 1][i]), up(ribs[j - 1][i + 1]), up(ribs[j][i + 1]), up(ribs[j][i]), NETTING);
    for (const rib of [ribs[0], ribs[ribs.length - 1]]) {
        const a = rib[0];
        const b = rib[n];
        for (let i = 0; i < n; i++) {
            const t0 = i / n;
            const t1 = (i + 1) / n;
            const e0: V3 = [rib[i][0], a[1] + (b[1] - a[1]) * t0, rib[i][2]];
            const e1: V3 = [rib[i + 1][0], a[1] + (b[1] - a[1]) * t1, rib[i + 1][2]];
            // (The first and last pieces are triangles: their eave point is the rib's foot. No zero-area triangle.)
            if (i < n - 1) parts.net.tri(e0, e1, rib[i + 1], NETTING);
            if (i > 0) parts.net.tri(e0, rib[i + 1], rib[i], NETTING);
        }
    }
    parts.net.tag = 0;
    // The keepers' double-door porch on the front, its own small netted frame with a netted top.
    const f: Frame = {x: s.x, y: 0, z: s.z, rot: s.rot};
    const pc = at(f, s.w / 2 - 2.2, 0, s.d / 2 + 0.95);
    const pf: Frame = {x: pc[0], y: 0, z: pc[2], rot: s.rot};
    const foot = (lx: number, lz: number): V3 => {
        const p = at(pf, lx, 0, lz);
        return [p[0], H(p[0], p[2]), p[2]];
    };
    const ring = [foot(-0.9, -0.95), foot(0.9, -0.95), foot(0.9, 0.95), foot(-0.9, 0.95)];
    const roofY = Math.max(...ring.map((p) => p[1])) + 2.4;
    const topOf = (p: V3): V3 => [p[0], roofY, p[2]];
    for (const g of ring) strut(parts.solid, [g[0], g[1] - 0.2, g[2]], topOf(g), 0.1, STEEL_GREEN);
    for (let i = 0; i < 4; i++) strut(parts.solid, topOf(ring[i]), topOf(ring[(i + 1) % 4]), 0.09, STEEL_GREEN);
    parts.net.tag = NET_FINE;
    for (const [i, j] of [[1, 2], [2, 3], [3, 0]] as const) parts.net.quad([ring[i][0], ring[i][1] - 0.1, ring[i][2]], [ring[j][0], ring[j][1] - 0.1, ring[j][2]], topOf(ring[j]), topOf(ring[i]), NETTING);
    parts.net.quad(topOf(ring[0]), topOf(ring[1]), topOf(ring[2]), topOf(ring[3]), NETTING);
    parts.net.tag = 0;
    // The door in the porch's front: a frame and a kick plate.
    const d0 = foot(-0.45, 0.95);
    const d1 = foot(0.45, 0.95);
    strut(parts.solid, [d0[0], d0[1], d0[2]], [d0[0], roofY - 0.25, d0[2]], 0.06, STEEL_GREEN);
    strut(parts.solid, [d1[0], d1[1], d1[2]], [d1[0], roofY - 0.25, d1[2]], 0.06, STEEL_GREEN);
    strut(parts.solid, [d0[0], roofY - 0.25, d0[2]], [d1[0], roofY - 0.25, d1[2]], 0.06, STEEL_GREEN);
    strut(parts.solid, [d0[0], d0[1] + 0.25, d0[2]], [d1[0], d1[1] + 0.25, d1[2]], 0.4, STEEL_GREEN);
    void seed;
    sign(parts.solid, signPoint, s.rot, tone("#4a7a3a"));
}
