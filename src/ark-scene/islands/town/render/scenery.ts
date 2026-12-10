/**
 * The town's static scenery as geometry, chunk by chunk (docs/ark/town-island.md): the streets (carriageway,
 * pavements and kerbs, markings), paths, the square's setts, drives, the canal's walls and towpaths, the bridges, the
 * harbour's quays and breakwaters, the boundaries (hedges, walls, fences, railings, paddock rails, the zoo's fences
 * and aviary nets), the fields and allotments, the zoo's enclosures, the farms' yards, the street furniture.
 */

import {bandstandAt} from "@/ark-scene/islands/town/scenery-solids";
import {spreadPt} from "@/ark-scene/islands/town/spread";
import {centroid, corners, hashText, inBox, local, toLocal, polylineAt, polylineLength, polylineNearest, polylineWithin, rng, sub, type Box, type Poly, type Pt} from "@/ark-scene/islands/town/geom";
import {sampleTownGround, townHeight} from "@/ark-scene/islands/town/ground";
import {TOWN_V3} from "@/ark-scene/islands/town/layout";
import {inTownSolid} from "@/ark-scene/islands/town/tanks";
import {townTileHeight} from "@/ark-scene/islands/town/drawn-ground";
import {tractor} from "@/ark-scene/islands/town/render/farm-machines";
import {townDeadwood} from "@/ark-scene/islands/town/deadwood";
import {drawDeadwood, drawLeafPatch} from "@/ark-scene/islands/town/render/deadwood";
import {BREAKWATER_TOP, CANAL, CANAL_LEVEL, CANAL_WIDTH, HARBOUR_ARMS, HARBOUR_BASIN, inland, MILLPOND, millpondAt, TOWN_HALF, TOWN_LEVEL, TOWPATH, townPlan, type Hedge, type Street, type TownPlan} from "@/ark-scene/islands/town/plan";
import {zooSpotsOf, type ZooEnclosure, type ZooLayout} from "@/ark-scene/islands/town/areas";
import {ZOO_TYPES} from "@/ark-scene/islands/town/zoo-types";
import {at, Geo, tone, type Frame, type V3} from "@/ark-scene/islands/town/render/kit";
import {buildingFrame, SURFACE} from "@/ark-scene/islands/town/render/buildings";
import {clipStreets, keptPieces, onAnyStreet} from "@/ark-scene/islands/town/street-clip";
import {streetSurfaces} from "@/ark-scene/islands/town/render/streets";
import {treePits} from "@/ark-scene/islands/town/render/tree-pits";
import {footOnPavement, LAMP_FOOT, nearPit, type TreePit} from "@/ark-scene/islands/town/pavement-overlap";
import {streetFurniture, type FurnitureOut} from "@/ark-scene/islands/town/render/furniture";
import {downtownScenery} from "@/ark-scene/islands/town/render/downtown";
import {alongZ, SURF, tagged} from "@/ark-scene/islands/town/render/surface-tags";
import {townChunkOf} from "@/ark-scene/islands/town/chunks";
import {cropRows, farmProp, fiveBarGate, flowerBed, hedgeAlong} from "@/ark-scene/islands/town/render/nature";
import {surfaceTag} from "@/ark-scene/islands/town/render/surface-tags";
import {townFarmGates, townFarmProps, type FarmGate} from "@/ark-scene/islands/town/farm";
import {strut, zooBarrier} from "@/ark-scene/islands/town/render/zoo-barriers";
import {clipSheet, dressPaddock, FLOOR_LIFT, paddockWaters, waterKeep, zooFloor} from "@/ark-scene/islands/town/render/zoo-habitat";
import {keeperShed} from "@/ark-scene/islands/town/render/sheds";
import {townFlowerBeds, zooScatter} from "@/ark-scene/islands/town/solids";
import {townTrees} from "@/ark-scene/islands/town/trees";
import {clearOfDoors, PATH_WIDTH, pathOpenings, townDoorWays} from "@/ark-scene/islands/town/doors";
import {boundaryBodies, madeHere} from "@/ark-scene/islands/town/render/fences";
import {parkBench} from "@/ark-scene/islands/town/render/bench";
import {safariBarrier, safariScenery} from "@/ark-scene/islands/town/render/safari";
import {ruralEdge, ruralProps} from "@/ark-scene/islands/town/render/rural-edges";
import {RURAL_PENS} from "@/ark-scene/islands/town/rural";
import {domeScenery} from "@/ark-scene/islands/town/render/dome";
import {safariArea} from "@/ark-scene/islands/town/safari";
import {RAISED_POOL_WATER} from "@/ark-scene/islands/town/raised-pool";
import {FRESH_DEPTH_SCALE} from "@/ark-scene/islands/town/fresh-depth";
import {isPenguinPool} from "@/ark-scene/islands/town/penguin-pool";
import {drawPenguinPool} from "@/ark-scene/islands/town/render/penguin-pool";
import {bridgeAt, bridgeHeight, canalBridges, canalCulverts, overCulvert, PARAPET} from "@/ark-scene/islands/town/canal-bridges";
import {canalOutfall, WING_ANGLE} from "@/ark-scene/islands/town/outfall";
import {LEAF_FOOT, LEAF_HEIGHT, LEAF_THICK, lockGateLeaves, WALKWAY_THICK, WALKWAY_WIDTH} from "@/ark-scene/islands/town/lock-gates";
import {drawCanalBridge, drawCanalCulvert} from "@/ark-scene/islands/town/render/canal-bridges";

/** A chunk's merged geometry by material; `foliage`: hedges, flower beds and crops (lane GC, `render/nature.ts`). */
export type SceneryChunk = {
    decal: Geo;
    solid: Geo;
    glass: Geo;
    net: Geo;
    foliage: Geo;
    /** LOOK (12-05): the zoo's broad leaves (`zoo-leaves.ts`), near and far, drawn as a level of detail (`render/index.ts`). */
    leaves?: Geo;
    leavesFar?: Geo;
};
export type SceneryOut = {chunks: Map<number, SceneryChunk>; fresh: Geo; /** Lane SEAT: the millpond's edge stones by chunk once more, for the seat pass (the chunks' solid batch lets its arrays go). */ stones?: Map<number, Geo>; /** p3 (zoofix): the zoo habitats' ground cover, walked on (`drawn-ground.ts` walk surfaces; drawn in `solid`). */ cover?: Geo; trees: Array<{x: number; z: number; kind: string; scale: number; seed: number}>; lamps: Array<{x: number; y: number; z: number}>; bridges: Array<{street: string; at: Box}>; /** The street furniture and lamps (`furniture.ts`, lane GA): its lights, lamp heads and lamp map. */ furniture?: FurnitureOut};

const H = (x: number, z: number) => townHeight(x, z);

/**
 * The towpath's ground: the bank's level, never the bank's slope down into the canal's bed under the walls' coping
 * (`ground.ts`: from 0.55 m behind the walls' face). Lane SURFACES, coordinator 70's canal item, 12-06: the path's inner
 * edge, 3.85 m from the canal's line, lay on that slope, 0.5 to 1 m under the coping's top: the coping hovered over it.
 */
function towpathHeight(x: number, z: number): number {
    const bank = CANAL_WIDTH / 2 + 0.6;
    const n = polylineNearest(CANAL, x, z);
    if (n.distance >= bank || n.distance < 1e-3) return H(x, z);
    const k = bank / n.distance;
    return H(n.point.x + (x - n.point.x) * k, n.point.z + (z - n.point.z) * k);
}

const PATH = tone("#c4b48f");
const STONE = tone("#a59c8a");
const COPING = tone("#c9c0ac");
const BRICK = tone("#8c5a48");
const FENCE = tone("#86684a");
const IRON = tone("#2b2e31");
const RAIL = tone("#e8e4da");
const ZOO_GREEN = tone("#2f4a38");
const BENCH_ENDS = tone("#26302a");
const BENCH_WOOD = tone("#8a6644");

function chunkFor(out: SceneryOut, x: number, z: number): SceneryChunk {
    const key = townChunkOf(x, z);
    let c = out.chunks.get(key);
    if (!c) {
        c = {decal: new Geo(), solid: new Geo(), glass: new Geo(), net: new Geo(), foliage: new Geo()};
        // p3 (zoofix): the zoo's (the one with a ground cover) boulders drawn as instances (`rock-instances.ts`).
        if (out.cover) c.solid.rocks = [];
        // SIG4: and its ground-cover patches marked as ground for the seat pass (`Geo.sheets`).
        if (out.cover) c.solid.sheets = [];
        // LOOK (12-05): and its plants' broad leaves in a layer of their own (`Geo.leaves`), not in the solids.
        if (out.cover) {
            c.leaves = new Geo();
            c.leavesFar = new Geo();
            c.solid.leaves = {near: c.leaves, far: c.leavesFar};
        }
        out.chunks.set(key, c);
    }
    return c;
}

/** Splits a polyline into pieces of about `piece` m so each lands in its own chunk. */
function pieces(line: Poly, piece = 24): Poly[] {
    const length = polylineLength(line);
    const n = Math.max(1, Math.ceil(length / piece));
    const out: Poly[] = [];
    for (let k = 0; k < n; k++) {
        const a = (length * k) / n;
        const b = (length * (k + 1)) / n;
        const part: Poly = [polylineAt(line, a).point];
        let walked = 0;
        for (let i = 1; i < line.length; i++) {
            walked += Math.hypot(line[i].x - line[i - 1].x, line[i].z - line[i - 1].z);
            if (walked > a + 0.01 && walked < b - 0.01) part.push(line[i]);
        }
        part.push(polylineAt(line, b).point);
        out.push(part);
    }
    return out;
}

/** Whether a point is over the canal's water (bridges carry the street there at the bank's level). */
function overCanal(x: number, z: number): boolean {
    return polylineWithin(CANAL, x, z, CANAL_WIDTH / 2 + 0.6);
}

/** The street's surface height: the ground's, but held at the bank's level over the canal (a bridge deck). */
export function streetHeight(x: number, z: number): number {
    // p4 (townfix): the humpbacked canal bridges' deck (`canal-bridges.ts`): the street rises over the canal and back.
    const deck = bridgeHeight(x, z, H);
    if (deck !== null) return deck;
    if (overCanal(x, z)) return TOWN_LEVEL;
    if (inBox(HARBOUR_BASIN, x, z, -0.2)) return TOWN_LEVEL;
    return H(x, z);
}

// MARK: - Streets

function streets(out: SceneryOut, plan: TownPlan) {
    // Carriageways, pavements, kerbs, markings, crossings and the iron in the road: `streets.ts` (lane GA).
    streetSurfaces(plan, {chunkAt: (x, z) => chunkFor(out, x, z), heightAt: streetHeight});
    // The towpaths either side of the canal (gravel), its walls and coping.
    // (Graphics pass 1: a towpath stops at the street that crosses the canal on its bridge: drawn on, it was a pale band
    // of gravel across the high street's asphalt, in one plane with it.)
    const clip = clipStreets(plan.streets);
    for (const part of pieces(CANAL, 20)) {
        const mid = part[Math.floor(part.length / 2)];
        const c = chunkFor(out, mid.x, mid.z);
        for (const side of [-1, 1]) {
            const offset = side * (CANAL_WIDTH / 2 + 0.35 + TOWPATH / 2);
            const rowsZ = Math.abs(part[part.length - 1].z - part[0].z) > Math.abs(part[part.length - 1].x - part[0].x);
            for (const path of keptPieces(part, [offset - TOWPATH / 2, offset + TOWPATH / 2], (x, z) => onAnyStreet(clip, x, z))) {
                tagged(c.decal, SURF.gravel, rowsZ, () => c.decal.ribbon(path, TOWPATH, (x, z) => (overCanal(x, z) ? TOWN_LEVEL : towpathHeight(x, z)), 0.07, PATH, 2, offset));
            }
            // (Lane GC: the face 0.15 m inside the channel's edge, the coping 0.55 m wide to the towpath: the bank's ground,
            // sloping down into the bed between the 1.1 m grid's vertices, poked up through the water along the walls.)
            // (The owner, 2026-12-02, "fix this broken bridge by the dock": a wall stops at a culvert's headwall, never across
            // the street over it; `canal-bridges.ts` canalCulverts.)
            for (const wall of canalWallLines(part, side as 1 | -1)) wallAlong(c.solid, wall, side * CANAL_WALL_FACE, CANAL_LEVEL - 1.8, canalCopingTop, CANAL_COPING_THICK, STONE, COPING, townTileHeight);
        }
    }
    // The fresh water: the canal, the millpond, the farm pond, the fountain.
    // (Not under a culvert's street: the water ends at its headwall.)
    // (LOOK, coordinator 70, 12-05: the water's depth in the vertex colour's green, `FRESH_DEPTH_SCALE` m to 1, for the
    // fresh water's look by the light's path in it, as the wild island's: the canal's 1.5 m between its walls; a pond's
    // from its bed under the middle to its rim's. Red stays 0: a zoo pool's flag.)
    for (const water of canalWaterLines()) out.fresh.ribbon(water, CANAL_WIDTH + 0.2, () => CANAL_LEVEL, 0, [0, 1.5 / FRESH_DEPTH_SCALE, 0], 2);
    // The canal's outfall into the millpond: its mouth's water, edge to edge with the pond's sheet, and its wing walls
    // (lane SURFACES, coordinator 70's canal item, 12-05: `outfall.ts`).
    const millpond = plan.waters.find((w) => w.kind === "millpond");
    const mouth = millpond ? outfallWater(millpond.poly) : null;
    if (mouth) {
        const g = (x: number, z: number) => Math.min(Math.max(CANAL_LEVEL - H(x, z), 0.05), FRESH_DEPTH_SCALE) / FRESH_DEPTH_SCALE;
        for (let i = 2; i < mouth.length; i++) {
            const [a, b, c] = [mouth[0], mouth[i - 1], mouth[i]];
            out.fresh.tri([a.x, CANAL_LEVEL, a.z], [c.x, CANAL_LEVEL, c.z], [b.x, CANAL_LEVEL, b.z], tone("#000000"));
            if (!Array.isArray(out.fresh.col)) continue;
            const at = out.fresh.col.length - 9;
            out.fresh.col[at + 1] = 1.5 / FRESH_DEPTH_SCALE;
            // (The canal's end's two corners as the canal's water there, the rest by its depth, as the pond's.)
            out.fresh.col[at + 4] = g(c.x, c.z);
            out.fresh.col[at + 7] = i === 2 ? 1.5 / FRESH_DEPTH_SCALE : g(b.x, b.z);
        }
    }
    for (const wing of outfallWings()) {
        const c = chunkFor(out, wing.line[0].x, wing.line[0].z);
        for (const q of wing.quads) c.solid.quad(q[0], q[1], q[2], q[3], q[4] === 1 ? COPING : STONE);
    }
    for (const w of plan.waters) {
        if (w.kind === "harbour") continue;
        const centre = centroid(w.poly);
        // (p5 (rural): the duck pond's water at its own level, its bed's middle plus its depth, as `drawn-ground.ts` has it.)
        const level = w.id === "rural_pond" ? H(centre.x, centre.z) + w.depth : w.kind === "farm_pond" ? Math.min(...w.poly.map((p) => H(p.x, p.z))) - 0.25 : w.level;
        // (The millpond with a ring 2.5 m in from its shore at the canal's depth, so its water reads as the canal's it joins
        // at the outfall, a shallow margin only at the shore: from its coved rim straight to the 2 m middle, its outer half
        // read as a shallow silt-brown against the canal's teal. Coordinator 70, 12-05.)
        fan(out.fresh, w.poly, centre, level, (x, z) => level - H(x, z), w.kind === "millpond" ? {inset: 2.5, depth: 1.5} : undefined);
    }
}

/** The canal walls' water face from the canal's line (m), and their coping's top. */
export const CANAL_WALL_FACE = CANAL_WIDTH / 2 - 0.15;
export const CANAL_COPING_TOP = TOWN_LEVEL + 0.18;
/**
 * The canal walls' coping's top at a point by them (m): 18 cm over the bank's ground behind it, never over
 * `CANAL_COPING_TOP` nor under 30 cm over the water. Lane SURFACES, coordinator 70's canal item, 12-06: where the bank
 * falls to the millpond, its first 20 m, the coping stood level at the town's height, up to 0.85 m over the towpath.
 */
export function canalCopingTop(x: number, z: number): number {
    return Math.min(CANAL_COPING_TOP, Math.max(towpathHeight(x, z) + 0.18, CANAL_LEVEL + 0.3));
}

/** The stretches of a piece of the canal's line along which its wall on `side` is drawn: not on a culvert's street. */
export function canalWallLines(part: Poly = CANAL, side: 1 | -1 = 1): Poly[] {
    return keptPieces(part, [side * CANAL_WALL_FACE, side * (CANAL_WIDTH / 2 + 0.4)], overCulvert);
}

/** The stretches of the canal's line its water is drawn along: it ends at a culvert's headwall. */
export function canalWaterLines(): Poly[] {
    return keptPieces(CANAL, [-(CANAL_WIDTH / 2 + 0.1), 0, CANAL_WIDTH / 2 + 0.1], overCulvert);
}

/**
 * The outfall's mouth's water (`outfall.ts`): a fan from the canal's end, between its wing walls (under them, as the
 * canal's water runs under its walls), to the millpond's sheet's own edge, so the two never overlap: the canal's end's
 * two corners first, then round. Null without an outfall or where its edges miss the pond's sheet.
 */
export function outfallWater(pond: Poly): Pt[] | null {
    const o = canalOutfall();
    if (!o) return null;
    const under = CANAL_WIDTH / 2 + 0.1;
    const hit = (side: -1 | 1) => {
        const ox = o.x + o.nx * side * under;
        const oz = o.z + o.nz * side * under;
        const wx = o.dx * Math.cos(WING_ANGLE) + o.nx * side * Math.sin(WING_ANGLE);
        const wz = o.dz * Math.cos(WING_ANGLE) + o.nz * side * Math.sin(WING_ANGLE);
        let best: {t: number; i: number; p: Pt} | null = null;
        for (let i = 0; i < pond.length; i++) {
            const a = pond[i];
            const b = pond[(i + 1) % pond.length];
            const ex = b.x - a.x;
            const ez = b.z - a.z;
            const den = wx * ez - wz * ex;
            if (Math.abs(den) < 1e-9) continue;
            const t = ((a.x - ox) * ez - (a.z - oz) * ex) / den;
            const u = ((a.x - ox) * wz - (a.z - oz) * wx) / den;
            if (t > 0 && u >= 0 && u <= 1 && (!best || t < best.t)) best = {t, i, p: {x: ox + wx * t, z: oz + wz * t}};
        }
        return best ? {...best, start: {x: ox, z: oz}} : null;
    };
    const left = hit(1);
    const right = hit(-1);
    if (!left || !right) return null;
    // The pond's edge between the two hits on the mouth's side: the shorter way round its sheet's corners.
    const n = pond.length;
    const forward = (right.i - left.i + n) % n;
    const arc: Pt[] = [];
    if (forward <= n / 2) for (let k = 1; k <= forward; k++) arc.push(pond[(left.i + k) % n]);
    else for (let k = 0; k < n - forward; k++) arc.push(pond[(left.i - k + n) % n]);
    return [right.start, left.start, left.p, ...arc, right.p];
}

/** The outfall's wing walls as drawn (`outfall.ts`): each its face, coping, end and back as quads (5th: 1 coping). */
export function outfallWings(): Array<{line: Array<Pt & {top: number}>; quads: Array<[V3, V3, V3, V3, number]>; coping: number[]}> {
    const o = canalOutfall();
    if (!o) return [];
    const out: Array<{line: Array<Pt & {top: number}>; quads: Array<[V3, V3, V3, V3, number]>; coping: number[]}> = [];
    const foot = CANAL_LEVEL - 1.8;
    for (const w of o.wings) {
        const len = Math.hypot(w.bx - w.ax, w.bz - w.az);
        const wx = (w.bx - w.ax) / len;
        const wz = (w.bz - w.az) / len;
        // Away from the water: the wing's left for the canal's left wall, its right for the right.
        const mx = -wz * w.side;
        const mz = wx * w.side;
        const k = Math.max(2, Math.ceil(len / 0.25));
        // (From the canal's coping's own top where they meet: it follows the bank's fall to the pond, `canalCopingTop`.)
        const start = canalCopingTop(o.x + o.nx * w.side * (CANAL_WALL_FACE + CANAL_COPING_THICK), o.z + o.nz * w.side * (CANAL_WALL_FACE + CANAL_COPING_THICK));
        const pts = Array.from({length: k + 1}, (_, i) => {
            const t = (len * i) / k;
            const x = w.ax + wx * t;
            const z = w.az + wz * t;
            // (Its top over the bank behind it, down the bank to the water as the bank comes down, from the canal's
            // coping's height at its start, never steeper than 1 in 2.)
            const behind = H(x + mx * CANAL_COPING_THICK, z + mz * CANAL_COPING_THICK);
            const top = Math.min(start, Math.max(behind + 0.15, CANAL_LEVEL + 0.3, start - 0.5 * t));
            return {x, z, top, bx: x + mx * CANAL_COPING_THICK, bz: z + mz * CANAL_COPING_THICK, back: Math.min(behind, top) - 0.3};
        });
        const quads: Array<[V3, V3, V3, V3, number]> = [];
        const coping: number[] = [];
        const flip = w.side > 0;
        const q = (a: V3, b: V3, c: V3, d: V3, kind: number) => quads.push(flip ? [a, b, c, d, kind] : [d, c, b, a, kind]);
        for (let i = 1; i < pts.length; i++) {
            const a = pts[i - 1];
            const b = pts[i];
            q([b.x, foot, b.z], [a.x, foot, a.z], [a.x, a.top, a.z], [b.x, b.top, b.z], 0);
            q([a.x, a.top, a.z], [a.bx, a.top, a.bz], [b.bx, b.top, b.bz], [b.x, b.top, b.z], 1);
            q([a.bx, a.back, a.bz], [b.bx, b.back, b.bz], [b.bx, b.top, b.bz], [a.bx, a.top, a.bz], 0);
            coping.push(a.x, a.top, a.z, a.bx, a.top, a.bz, b.bx, b.top, b.bz, a.x, a.top, a.z, b.bx, b.top, b.bz, b.x, b.top, b.z);
        }
        // Its end in the water, and the wedge between the canal's coping and its own at the turn.
        const e = pts[pts.length - 1];
        q([e.x, foot, e.z], [e.bx, foot, e.bz], [e.bx, e.top, e.bz], [e.x, e.top, e.z], 0);
        const s0 = pts[0];
        const cx = o.x + o.nx * w.side * (CANAL_WALL_FACE + CANAL_COPING_THICK);
        const cz = o.z + o.nz * w.side * (CANAL_WALL_FACE + CANAL_COPING_THICK);
        q([s0.x, s0.top, s0.z], [cx, s0.top, cz], [s0.bx, s0.top, s0.bz], [s0.x, s0.top, s0.z], 1);
        coping.push(s0.x, s0.top, s0.z, cx, s0.top, cz, s0.bx, s0.top, s0.bz);
        out.push({line: pts, quads, coping});
    }
    return out;
}

/** A vertical wall along a polyline at `offset` from it, from y0 to y1, with coping. */
function wallAlong(geo: Geo, line: Poly, offset: number, y0: number, top: number | ((x: number, z: number) => number), thick: number, colour: [number, number, number], coping: [number, number, number], footing?: (x: number, z: number) => number) {
    const side = Math.sign(offset) || 1;
    for (const [ax, az, bx, bz, cx, cz, ex, ez] of wallSegments(line, offset, thick)) {
        // (Its top at each end of the piece: a coping that follows the bank's fall, `canalCopingTop`; front and back alike.)
        const ya = typeof top === "number" ? top : top(cx, cz);
        const yb = typeof top === "number" ? top : top(ex, ez);
        // The face towards the water (inward of the offset), then the coping on top.
        if (side > 0) geo.quad([bx, y0, bz], [ax, y0, az], [ax, ya, az], [bx, yb, bz], colour);
        else geo.quad([ax, y0, az], [bx, y0, bz], [bx, yb, bz], [ax, ya, az], colour);
        if (side > 0) geo.quad([ax, ya, az], [cx, ya, cz], [ex, yb, ez], [bx, yb, bz], coping);
        else geo.quad([bx, yb, bz], [ex, yb, ez], [cx, ya, cz], [ax, ya, az], coping);
        // Its back, from the coping down into the ground behind it (lane SURFACES, coordinator 70's canal item, 12-06:
        // "canal coping and walls hover above the path"): drawn without it, the coping was a slab in the air over the
        // bank's ground, which slopes down into the bed under it, up to 2 m of void under its back edge.
        if (!footing) continue;
        const fc = Math.min(footing(cx, cz), ya) - 0.15;
        const fe = Math.min(footing(ex, ez), yb) - 0.15;
        if (side > 0) geo.quad([cx, fc, cz], [ex, fe, ez], [ex, yb, ez], [cx, ya, cz], colour);
        else geo.quad([ex, fe, ez], [cx, fc, cz], [cx, ya, cz], [ex, yb, ez], colour);
    }
}

/** A wall along a line in 2 m pieces: each piece's water face's two ends (a, b) and its coping's back edge's (c, e). */
function wallSegments(line: Poly, offset: number, thick: number): Array<[number, number, number, number, number, number, number, number]> {
    const step = 2;
    const pts: Pt[] = [];
    for (let i = 1; i < line.length; i++) {
        const a = line[i - 1];
        const b = line[i];
        const n = Math.max(1, Math.ceil(Math.hypot(b.x - a.x, b.z - a.z) / step));
        for (let k = 0; k < n; k++) pts.push({x: a.x + ((b.x - a.x) * k) / n, z: a.z + ((b.z - a.z) * k) / n});
    }
    pts.push(line[line.length - 1]);
    const side = Math.sign(offset) || 1;
    const out: Array<[number, number, number, number, number, number, number, number]> = [];
    for (let i = 1; i < pts.length; i++) {
        const a = pts[i - 1];
        const b = pts[i];
        const dx = b.x - a.x;
        const dz = b.z - a.z;
        const l = Math.hypot(dx, dz) || 1;
        const nx = -dz / l;
        const nz = dx / l;
        const inner = (p: Pt, extra: number) => [p.x + nx * (offset - side * extra), p.z + nz * (offset - side * extra)] as [number, number];
        out.push([...inner(a, 0), ...inner(b, 0), ...inner(a, -thick), ...inner(b, -thick)]);
    }
    return out;
}

/** The canal walls' coping tops as drawn (`wallAlong`), triangles (nine numbers each): the walkers stand on them. */
export function canalCopingTris(): number[] {
    const out: number[] = [];
    for (const part of pieces(CANAL, 20)) {
        for (const side of [-1, 1] as const) {
            for (const wall of canalWallLines(part, side)) {
                for (const [ax, az, bx, bz, cx, cz, ex, ez] of wallSegments(wall, side * CANAL_WALL_FACE, CANAL_COPING_THICK)) {
                    // (Its top as drawn: following the bank's fall, `canalCopingTop`.)
                    const ya = canalCopingTop(cx, cz);
                    const yb = canalCopingTop(ex, ez);
                    out.push(ax, ya, az, cx, ya, cz, ex, yb, ez, ax, ya, az, ex, yb, ez, bx, yb, bz);
                }
            }
        }
    }
    // (And the outfall's wing walls' coping, down the bank to the millpond: `outfallWings`.)
    for (const w of outfallWings()) out.push(...w.coping);
    return out;
}
/** The canal walls' coping's width (m). */
const CANAL_COPING_THICK = 0.55;

function fan(geo: Geo, poly: Poly, centre: Pt, y: number, depthAt?: (x: number, z: number) => number, ring?: {inset: number; depth: number}) {
    const g = (x: number, z: number) => Math.min(Math.max(depthAt!(x, z), 0.05), FRESH_DEPTH_SCALE) / FRESH_DEPTH_SCALE;
    // (The middle's at least 2 m, as a millpond or a duck pond is dug: the ground under it is drawn shallower, and at
    // a metre the water from above was its pale bed in a brown wash, no pond. The rim's is its own.)
    // (With a ring, its depth is the middle's too: the millpond one water with the canal, 1.5 m, as it reads.)
    const middle = depthAt ? Math.max(g(centre.x, centre.z), (ring ? ring.depth : 2) / FRESH_DEPTH_SCALE) : 0;
    if (ring && depthAt) {
        // (A ring `inset` m in from each rim corner towards the middle at `depth` m (or its ground's, if deeper): the shore's
        // shallows a band, the rest of the pond its own deep water.)
        const inner = poly.map((p) => {
            const l = Math.hypot(centre.x - p.x, centre.z - p.z) || 1;
            const k = Math.min(ring.inset / l, 0.5);
            return {x: p.x + (centre.x - p.x) * k, z: p.z + (centre.z - p.z) * k};
        });
        const deep = (q: Pt) => Math.max(g(q.x, q.z), ring.depth / FRESH_DEPTH_SCALE);
        const put = (p: Pt, q: Pt, r: Pt, gp: number, gq: number, gr: number) => {
            geo.tri([p.x, y, p.z], [q.x, y, q.z], [r.x, y, r.z], tone("#000000"));
            if (!Array.isArray(geo.col)) return;
            const c = geo.col.length - 9;
            geo.col[c + 1] = gp;
            geo.col[c + 4] = gq;
            geo.col[c + 7] = gr;
        };
        for (let i = 0; i < poly.length; i++) {
            const j = (i + 1) % poly.length;
            const [a, b, ia, ib] = [poly[i], poly[j], inner[i], inner[j]];
            put(centre, ib, ia, middle, deep(ib), deep(ia));
            put(ia, ib, b, deep(ia), deep(ib), g(b.x, b.z));
            put(ia, b, a, deep(ia), g(b.x, b.z), g(a.x, a.z));
        }
        return;
    }
    for (let i = 0; i < poly.length; i++) {
        const a = poly[i];
        const b = poly[(i + 1) % poly.length];
        geo.tri([centre.x, y, centre.z], [b.x, y, b.z], [a.x, y, a.z], tone("#000000"));
        if (!depthAt || !Array.isArray(geo.col)) continue;
        // (Each corner's own depth: the middle's over its bed, the rim's where the bank comes down to the water.)
        const at = geo.col.length - 9;
        geo.col[at + 1] = middle;
        geo.col[at + 4] = g(b.x, b.z);
        geo.col[at + 7] = g(a.x, a.z);
    }
}

// MARK: - Bridges, the harbour, the square

function bridges(out: SceneryOut, plan: TownPlan) {
    // p4 (townfix): humpbacked brick-and-stone arch bridges (`render/canal-bridges.ts`), replacing flat decks.
    void plan;
    for (const b of canalBridges()) {
        drawCanalBridge(chunkFor(out, b.x, b.z).solid, b, H);
        out.bridges.push({street: b.street, at: {x: b.x, z: b.z, w: 2 * (b.band + PARAPET.thick), d: 2 * b.reach, rot: Math.atan2(-b.dx, b.dz)}});
    }
    // The streets over the canal with no bridge of their own (the quay over the lock's tail): a culvert, its headwall and mouth.
    for (const c of canalCulverts()) drawCanalCulvert(chunkFor(out, c.x, c.z).solid, c);
}

// The lock's gates: one model for the page and the server (`lock-gates.ts`).
export {LOCK_BEAM_REACH, lockGatePairs, lockPairOnStreet} from "@/ark-scene/islands/town/lock-gates";

function lock(out: SceneryOut, plan: TownPlan) {
    const timber = tone("#5a4632");
    const beam = tone("#e8e4da");
    for (const {pair, side, hx, hz, mx, mz} of lockGateLeaves(plan)) {
        const {nx, nz} = pair;
        const c = chunkFor(out, pair.cx, pair.cz);
        // A leaf from the wall to the middle, angled a little upstream (the mitre), its walkway on top.
        const len = Math.hypot(mx - hx, mz - hz);
        const f: Frame = {x: (hx + mx) / 2, y: LEAF_FOOT, z: (hz + mz) / 2, rot: Math.atan2(-(mx - hx), mz - hz)};
        c.solid.box(f, 0, 0, 0, LEAF_THICK, LEAF_HEIGHT, len, timber);
        c.solid.box(f, 0, LEAF_HEIGHT, 0, WALKWAY_WIDTH, WALKWAY_THICK, len, tone("#7a6248"));
        // The balance beam out over the towpath, white-tipped.
        const bf: Frame = {x: hx + nx * side * 2.3, y: TOWN_LEVEL + 0.55, z: hz + nz * side * 2.3, rot: Math.atan2(-nx, nz)};
        c.solid.box(bf, 0, 0, 0, 0.3, 0.3, 4.6, timber);
        c.solid.box({...bf, x: hx + nx * side * 4.4, z: hz + nz * side * 4.4}, 0, 0, 0, 0.32, 0.32, 0.5, beam);
    }
}

function harbour(out: SceneryOut) {
    const b = HARBOUR_BASIN;
    // Quay walls on the basin's west, north and east sides (the south is open to the sea).
    const edges: Array<[Pt, Pt, number]> = [
        [local(b, -b.w / 2, b.d / 2), local(b, -b.w / 2, -b.d / 2), -1],
        [local(b, -b.w / 2, -b.d / 2), local(b, b.w / 2, -b.d / 2), -1],
        [local(b, b.w / 2, -b.d / 2), local(b, b.w / 2, b.d / 2), -1]
    ];
    for (const [a, e, side] of edges) {
        for (const part of pieces([a, e], 20)) {
            const mid = part[0];
            const c = chunkFor(out, mid.x, mid.z);
            wallAlong(c.solid, part, side * 0.0 - 0.15, -4.2, TOWN_LEVEL + 0.2, 0.5, tone("#8f897e"), tone("#b9b2a2"), townTileHeight);
        }
    }
    // Breakwaters: two stone arms out from the basin's mouth, the lighthouse on the east one's end.
    for (const [a, e] of HARBOUR_ARMS) {
        const length = Math.hypot(e.x - a.x, e.z - a.z);
        const n = Math.ceil(length / 6);
        for (let k = 0; k < n; k++) {
            const t0 = k / n;
            const t1 = (k + 1) / n;
            const p = {x: a.x + (e.x - a.x) * (t0 + t1) / 2, z: a.z + (e.z - a.z) * (t0 + t1) / 2};
            const c = chunkFor(out, p.x, p.z);
            const f: Frame = {x: p.x, y: -6, z: p.z, rot: Math.atan2(-(e.x - a.x), e.z - a.z)};
            c.solid.box(f, 0, 0, 0, 6.5, 6 + TOWN_LEVEL, length / n + 0.1, tone("#8a847a"));
            c.solid.box(f, 0, 6 + TOWN_LEVEL, 0, BREAKWATER_TOP, 0.3, length / n + 0.1, tone("#a8a194"));
            // Armour stones on the sea side.
            const r = rng(hashText(`${p.x}|${p.z}`));
            for (let s = 0; s < 3; s++) c.solid.blob(at(f, 3.6, 0, 0)[0] + (r() - 0.5) * 3, -0.2 + r() * 1.5, at(f, 3.6, 0, 0)[2] + (r() - 0.5) * 3, 1.4, 1.0, 1.3, tone("#7d786e"), hashText(`${p.x}|${s}`), 0);
        }
    }
    // Bollards along the quays, a slipway.
    for (let z = b.z - b.d / 2 + 4; z < b.z + b.d / 2 - 2; z += 7) {
        for (const x of [b.x - b.w / 2 - 0.9, b.x + b.w / 2 + 0.9]) {
            const c = chunkFor(out, x, z);
            c.solid.cylinder({x, y: TOWN_LEVEL + 0.1, z, rot: 0}, 0, 0, 0, 0.22, 0.22, 0.6, IRON, 8);
        }
    }
}

function square(out: SceneryOut, plan: TownPlan) {
    const s = plan.square;
    const c = chunkFor(out, s.x, s.z);
    const f: Frame = {x: s.x, y: 0, z: s.z, rot: s.rot};
    // Setts: a draped patch, the granite setts' texture laid at true size (lane GA; flat-coloured cells drew giant pixels).
    tagged(c.decal, SURF.setts, alongZ(s.rot), () => c.decal.drape(f, s.w, s.d, H, 0.12, () => tone("#a39a8b"), 1.6));
    // The fountain: a stone basin with a column.
    // (WORLD-TOWN v3: the Tripo fountain instead, `render/landmarks.ts`; its water the same.)
    const ff: Frame = {x: s.x, y: H(s.x, s.z) + 0.12, z: s.z, rot: 0};
    if (!TOWN_V3) {
        c.solid.cylinder(ff, 0, 0, 0, 3.0, 3.0, 0.55, STONE, 16, false);
        c.solid.cylinder(ff, 0, 0, 0, 2.7, 2.7, 0.56, tone("#7d766a"), 16);
        c.solid.cylinder(ff, 0, 0.5, 0, 0.45, 0.35, 1.8, COPING, 8);
        c.solid.cylinder(ff, 0, 2.3, 0, 1.0, 0.2, 0.3, COPING, 10);
    }
    // A war memorial at the square's east end, benches, a red phone box and a post box.
    const memorial = local(s, s.w / 2 - 4, -2);
    const m: Frame = {x: memorial.x, y: H(memorial.x, memorial.z) + 0.12, z: memorial.z, rot: s.rot};
    c.solid.box(m, 0, 0, 0, 2.6, 0.4, 2.6, STONE);
    c.solid.box(m, 0, 0.4, 0, 1.2, 3.6, 1.2, COPING);
    c.solid.pyramid(m, 0, 4.0, 0, 1.2, 0.6, COPING);
    for (const [lx, lz, turn] of [[-8, -s.d / 2 + 2, 0], [8, -s.d / 2 + 2, 0], [-s.w / 2 + 2, 4, Math.PI / 2]] as const) bench(c.solid, local(s, lx, lz), s.rot + turn);
    const phone = local(s, -s.w / 2 + 1.5, s.d / 2 - 2);
    const pf: Frame = {x: phone.x, y: H(phone.x, phone.z) + 0.12, z: phone.z, rot: s.rot};
    c.solid.box(pf, 0, 0, 0, 0.95, 2.5, 0.95, tone("#b3201f"));
    c.solid.box(pf, 0, 2.5, 0, 1.05, 0.2, 1.05, tone("#b3201f"));
    const post = local(s, -s.w / 2 + 3.2, s.d / 2 - 1.6);
    c.solid.cylinder({x: post.x, y: H(post.x, post.z) + 0.12, z: post.z, rot: 0}, 0, 0, 0, 0.3, 0.3, 1.5, tone("#b3201f"), 10);
}

/**
 * The park's benches round the millpond, facing the water (gfx (props): one of the four stood in the pond). On a ring
 * 7 m out from the water's edge (the pond's ellipse), just past the lamps' ring where the bank has levelled out (its
 * four feet within 0.2 m), at four places round it (degrees from the pond's east), the north-west one clear of the
 * bandstand's beds.
 */
export const PARK_BENCH_RING = 7;
export function parkBenchSpots(): Array<{x: number; z: number; rot: number}> {
    return [165, 70, 215, 298].map((deg) => {
        const a = (deg * Math.PI) / 180;
        const x = MILLPOND.x + Math.cos(a) * (MILLPOND.rx + PARK_BENCH_RING);
        const z = MILLPOND.z + Math.sin(a) * (MILLPOND.rz + PARK_BENCH_RING);
        return {x, z, rot: Math.atan2(MILLPOND.x - x, MILLPOND.z - z)};
    });
}

function bench(geo: Geo, p: Pt, rot: number) {
    // gfx (props): a park bench made as one is (`bench.ts`): cast ends, armrests, slats (it was a board, a back board and
    // two blocks). Its feet on the lower of its ground's corners, so none floats.
    let y = H(p.x, p.z);
    for (const [lx, lz] of [[-0.85, 0.22], [0.85, 0.22], [-0.85, -0.26], [0.85, -0.26]]) {
        const q = at({x: p.x, y: 0, z: p.z, rot}, lx, 0, lz);
        y = Math.min(y, H(q[0], q[2]));
    }
    parkBench(geo, {x: p.x, y: y + 0.1, z: p.z, rot}, BENCH_ENDS, BENCH_WOOD);
}

// MARK: - Boundaries

function boundaries(out: SceneryOut, plan: TownPlan) {
    // The farms' gates stand in their hedges and rails (lane GC, `farm.ts`).
    const gates = townFarmGates(plan);
    for (const h of plan.hedges) boundary(out, h, gates);
    // gfx (props): the gardens' fences, walls, railings and gates, their far bodies (the near detail: `BuildingDetail`).
    boundaryBodies(plan, (_, mid) => chunkFor(out, mid.x, mid.z).solid);
    for (const g of gates) fiveBarGate(chunkFor(out, g.x, g.z).solid, g);
}

/** Whether a point is in a gate's opening (with `margin` m either side). */
function inGate(gates: readonly FarmGate[], x: number, z: number, margin = 0): boolean {
    return gates.some((g) => Math.hypot(x - g.x, z - g.z) < g.width / 2 + margin);
}

function boundary(out: SceneryOut, h: Hedge, gates: readonly FarmGate[] = []) {
    const r = rng(hashText(h.id));
    // gfx (props): a front hedge opens where a home's front path crosses it (its gate: `render/fences.ts`).
    const paths = h.kind === "hedge" && h.id.endsWith("-front") ? pathOpenings(h.line) : [];
    if (h.kind === "hedge") {
        // Leafy hedges (lane GC, `render/nature.ts`): a field's or a farm's boundary a shaggy hedgerow, a garden's
        // clipped; each ~24 m piece into the chunk it lies in; open where a gate stands.
        const hedgerow = h.id.startsWith("field") || h.id.startsWith("rural") || h.id.includes("smallholding") || h.id.includes("farmstead");
        const open = [...gates.map((g) => ({x: g.x, z: g.z, half: g.width / 2})), ...paths];
        for (const part of pieces(h.line, 24)) {
            const mid = part[Math.floor(part.length / 2)];
            hedgeAlong(chunkFor(out, mid.x, mid.z).foliage, part, h.height, hashText(h.id), hedgerow, open);
        }
        return;
    }
    // gfx (props): the gardens' fences, walls and railings are `render/fences.ts` (drawn in `boundaries`).
    if (madeHere(h)) return;
    // p5 (rural): the countryside's dry-stone walls, poultry netting and pig wire (`render/rural-edges.ts`).
    if (h.kind === "drystone" || h.kind === "poultry_net" || h.kind === "pig_wire") {
        ruralEdge(h, gates, (x, z) => chunkFor(out, x, z));
        return;
    }
    for (let i = 1; i < h.line.length; i++) {
        const a = h.line[i - 1];
        const b = h.line[i];
        const length = Math.hypot(b.x - a.x, b.z - a.z);
        if (length < 0.2) continue;
        const rot = Math.atan2(-(b.x - a.x), b.z - a.z);
        const n = Math.max(1, Math.ceil(length / 6));
        for (let k = 0; k < n; k++) {
            const t = (k + 0.5) / n;
            const x = a.x + (b.x - a.x) * t;
            const z = a.z + (b.z - a.z) * t;
            const seg = length / n;
            const c = chunkFor(out, x, z);
            const f: Frame = {x, y: H(x, z), z, rot};
            // ZOO-GRAPHICS: each boundary drawn in its material (`surface-detail.ts`; restored after the switch).
            const surfaceBefore = c.solid.surface;
            c.solid.surface = h.kind === "wall" ? SURFACE.brick : h.kind === "fence" || h.kind === "paddock_rail" || h.kind === "picket" ? SURFACE.sawn : h.kind === "railing" || h.kind === "net" ? SURFACE.steel : 0;
            switch (h.kind) {
                case "wall":
                    c.solid.box(f, 0, -0.3, 0, 0.3, h.height + 0.3, seg + 0.02, BRICK);
                    c.solid.as(SURFACE.plinth, () => c.solid.box(f, 0, h.height, 0, 0.38, 0.1, seg + 0.04, COPING));
                    break;
                case "fence":
                    c.solid.box(f, 0, 0, 0, 0.05, h.height, seg, FENCE);
                    c.solid.box(f, 0, 0, -seg / 2, 0.12, h.height + 0.08, 0.12, FENCE.map((v) => v * 0.8) as [number, number, number]);
                    break;
                case "railing":
                    c.solid.box(f, 0, 0.1, 0, 0.05, 0.05, seg, IRON);
                    c.solid.box(f, 0, h.height - 0.05, 0, 0.05, 0.05, seg, IRON);
                    for (let q = 0; q < Math.floor(seg / 0.6); q++) c.solid.box(f, 0, 0, -seg / 2 + 0.3 + q * 0.6, 0.03, h.height, 0.03, IRON);
                    break;
                case "paddock_rail":
                    // (A gate hangs in its own opening: no rails there, lane GC.)
                    if (inGate(gates, x, z, seg / 2 - 0.2)) {
                        if (!inGate(gates, at(f, 0, 0, -seg / 2)[0], at(f, 0, 0, -seg / 2)[2])) c.solid.box(f, 0, 0, -seg / 2, 0.14, h.height + 0.1, 0.14, FENCE);
                        break;
                    }
                    c.solid.box(f, 0, 0, -seg / 2, 0.14, h.height + 0.1, 0.14, FENCE);
                    for (const yy of [0.45, 0.95]) c.solid.box(f, 0, yy, 0, 0.06, 0.12, seg, RAIL);
                    break;
                case "picket":
                    for (let q = 0; q < Math.floor(seg / 0.25); q++) c.solid.box(f, 0, 0, -seg / 2 + 0.12 + q * 0.25, 0.03, h.height, 0.08, RAIL);
                    c.solid.box(f, 0, h.height * 0.6, 0, 0.04, 0.08, seg, RAIL);
                    break;
                case "zoo_fence":
                    c.solid.as(SURFACE.plinth, () => c.solid.box(f, 0, -0.2, 0, 0.35, 0.8, seg + 0.02, STONE));
                    c.solid.surface = SURFACE.steel;
                    c.solid.box(f, 0, 0, -seg / 2, 0.12, h.height, 0.12, ZOO_GREEN);
                    for (const yy of [1.1, h.height - 0.1]) c.solid.box(f, 0, yy, 0, 0.06, 0.08, seg, ZOO_GREEN);
                    break;
                case "net":
                    c.net.quad(at(f, 0, 0, -seg / 2), at(f, 0, 0, seg / 2), at(f, 0, h.height, seg / 2), at(f, 0, h.height, -seg / 2), IRON);
                    c.solid.box(f, 0, 0, -seg / 2, 0.14, h.height, 0.14, ZOO_GREEN);
                    break;
            }
            c.solid.surface = surfaceBefore;
        }
    }
}

// MARK: - Fields, gardens, allotments, the farms

const CROP: Record<string, [string, string, number]> = {
    cereal: ["#c9b36a", "#b7a056", 0.35],
    pasture: ["#86a957", "#7da150", 3],
    maize: ["#5f8a38", "#5a4630", 0.75],
    cabbage: ["#7fa158", "#5d4834", 0.6],
    tilled: ["#6c5438", "#5c4630", 0.5],
    sprouts: ["#8fb05e", "#5d4834", 0.55],
    orchard: ["#7aa04e", "#86a957", 3],
    // p5 (rural): a hay meadow cut and baled: pale stubble in the mower's swathes.
    stubble: ["#cdb978", "#b8a462", 1.6]
};

function fields(out: SceneryOut, plan: TownPlan) {
    for (const g of plan.greens) {
        if (g.kind !== "field" && g.kind !== "orchard" && g.kind !== "allotments") continue;
        const c4 = g.poly;
        const w = Math.hypot(c4[1].x - c4[0].x, c4[1].z - c4[0].z);
        const d = Math.hypot(c4[3].x - c4[0].x, c4[3].z - c4[0].z);
        const centre = centroid(c4);
        const rot = Math.atan2(c4[1].z - c4[0].z, c4[1].x - c4[0].x);
        const f: Frame = {x: centre.x, y: 0, z: centre.z, rot};
        const c = chunkFor(out, centre.x, centre.z);
        if (g.kind === "allotments") {
            // p2 (town2): the plots' beds are raised, timber-edged and planted (`allotmentBeds`), on mown grass paths;
            // they were stripes of colour draped 8 cm over the ground (the owner: "the allotments / strips of soil have
            // glitch patches in them").
            allotmentBeds(c, {x: centre.x, z: centre.z, w, d, rot}, hashText(g.id));
            // (The sheds' places are `allotments.ts` allotmentShedsOf's: solid there too, `scenery-solids.ts`.)
            allotmentShedsOf(g).sheds.forEach((p, k) => {
                const sf: Frame = {x: p.x, y: H(p.x, p.z), z: p.z, rot: p.rot};
                c.solid.box(sf, 0, 0, 0, 2.0, 1.9, 1.6, tone(["#5a7a5a", "#7a5a3a", "#3a5a6a"][k]));
                c.solid.gable(sf, 0, 1.9, 0, 2.0, 1.6, 0.5, 0.12, tone("#3a3a3a"), tone(["#5a7a5a", "#7a5a3a", "#3a5a6a"][k]));
                c.solid.cylinder(sf, 1.4, 0, 0.3, 0.35, 0.35, 0.9, tone("#2f4a38"), 8);
            });
            continue;
        }
        const crop = CROP[g.crop ?? "pasture"] ?? CROP.pasture;
        const [on, off, spacing] = crop;
        // (Lane GA: no per-cell shade; the crop and soil textures carry the variety.)
        tagged(c.decal, SURF.crop, alongZ(rot), () => c.decal.drape(f, w, d, H, 0.05, (_lx, lz) => tone(Math.floor((lz + d) / spacing) % 2 === 0 ? on : off), Math.min(spacing, 1.2)));
        // Standing crops in their rows (lane GC, `render/nature.ts`): cereal, maize, cabbages, sprouts.
        cropRows(c.foliage, {x: centre.x, z: centre.z, w, d, rot}, g.crop ?? "pasture", hashText(g.id));
    }
    // The farms' bales, troughs and hay shelters (lane GC, `farm.ts`: they are colliders too); a tractor at each farmstead.
    for (const p of townFarmProps(plan)) farmProp(chunkFor(out, p.at.x, p.at.z).solid, p);
    // p5 (rural): the poultry farm's dust baths, feeders and drinkers; the arena's jumps.
    ruralProps(RURAL_PENS, (x, z) => chunkFor(out, x, z));
    for (const farm of plan.farms) {
        const c = chunkFor(out, farm.at.x, farm.at.z);
        if (farm.kind === "farmstead") {
            // p2 (town2): the tractor made as one (`render/farm-machines.ts`; the owner: "the tractor looks awful").
            const p = local(farm.yard, -farm.yard.w / 2 + 2.5, 0);
            tractor(c.solid, c.glass, p.x, H(p.x, p.z), p.z, farm.at.rot + 0.4);
        }
    }
}

export {allotmentBedsOf, type AllotmentBed} from "@/ark-scene/islands/town/allotments";
import {allotmentBedsOf, allotmentShedsOf} from "@/ark-scene/islands/town/allotments";

const BED_TIMBER = tone("#6e5236");
const BED_SOIL = tone("#4e3a28");

function allotmentBeds(c: SceneryChunk, area: Box, seed: number) {
    for (const bed of allotmentBedsOf(area, seed)) {
        const b = bed.box;
        const f: Frame = {x: b.x, y: bed.base, z: b.z, rot: b.rot};
        const h = bed.top - bed.base;
        // The soil a little under the boards' top edge; the boards' tops a lighter, weathered timber.
        c.solid.box(f, 0, 0, 0, b.w, h - 0.03, b.d, BED_TIMBER, 0, {top: shadeOf(BED_SOIL, bed.crop === "dug" ? 0.92 : 1)});
        for (const side of [-1, 1]) c.solid.box(f, side * (b.w / 2 - 0.02), h - 0.06, 0, 0.05, 0.06, b.d, shadeOf(BED_TIMBER, 1.15));
        const r = rng(hashText(`${seed}:${b.x.toFixed(1)}:${b.z.toFixed(1)}`));
        const top = bed.top - 0.03;
        c.foliage.tag = 0.25;
        const plant = (lx: number, lz: number) => at({x: b.x, y: top, z: b.z, rot: b.rot}, lx, 0, lz);
        switch (bed.crop) {
            case "cabbage":
                for (let lz = -b.d / 2 + 0.35; lz < b.d / 2 - 0.2; lz += 0.5) for (const lx of [-0.28, 0.28]) {
                    const p = plant(lx, lz);
                    c.foliage.blob(p[0], p[1] + 0.12, p[2], 0.2 + r() * 0.04, 0.15, 0.2 + r() * 0.04, shadeOf(tone("#7ea25a"), 0.9 + r() * 0.2), hashText(`${seed}c${lx}${lz.toFixed(2)}`), 0);
                }
                break;
            case "beans": {
                // A row of canes tied in pairs at the top, the beans climbing them.
                for (let lz = -b.d / 2 + 0.3; lz < b.d / 2 - 0.2; lz += 0.6) {
                    const foot = plant(0, lz);
                    const ff: Frame = {x: foot[0], y: foot[1], z: foot[2], rot: b.rot};
                    for (const lx of [-0.35, 0.35]) {
                        const a = at(ff, lx, 0, 0);
                        const t = at(ff, lx * 0.15, 1.9, 0);
                        c.foliage.tag = 0;
                        c.foliage.quad([a[0] - 0.015, a[1], a[2]], [a[0] + 0.015, a[1], a[2]], [t[0] + 0.015, t[1], t[2]], [t[0] - 0.015, t[1], t[2]], tone("#b59c6a"));
                        c.foliage.quad([a[0], a[1], a[2] - 0.015], [a[0], a[1], a[2] + 0.015], [t[0], t[1], t[2] + 0.015], [t[0], t[1], t[2] - 0.015], tone("#a8905e"));
                    }
                    c.foliage.tag = 0.4;
                    for (const y of [0.5, 1.0, 1.45]) {
                        const q = at(ff, 0, y, 0);
                        c.foliage.blob(q[0], q[1], q[2], 0.3 - y * 0.08, 0.28, 0.24, shadeOf(tone("#4f7f38"), 0.85 + r() * 0.25), hashText(`${seed}b${lz.toFixed(2)}${y}`), 0);
                    }
                }
                break;
            }
            case "potatoes":
                for (let lz = -b.d / 2 + 0.35; lz < b.d / 2 - 0.2; lz += 0.45) {
                    const p = plant((r() - 0.5) * 0.1, lz);
                    c.foliage.blob(p[0], p[1] + 0.2, p[2], 0.38, 0.26, 0.24, shadeOf(tone("#5c8a3e"), 0.85 + r() * 0.25), hashText(`${seed}p${lz.toFixed(2)}`), 0);
                }
                break;
            case "salad":
                for (let lz = -b.d / 2 + 0.25; lz < b.d / 2 - 0.15; lz += 0.3) for (const lx of [-0.36, 0, 0.36]) {
                    const p = plant(lx, lz);
                    c.foliage.blob(p[0], p[1] + 0.05, p[2], 0.12, 0.08, 0.12, shadeOf(r() < 0.3 ? tone("#8c3a48") : tone("#9cc46a"), 0.9 + r() * 0.2), hashText(`${seed}s${lx}${lz.toFixed(2)}`), 0);
                }
                break;
            case "onions":
                for (let lz = -b.d / 2 + 0.2; lz < b.d / 2 - 0.1; lz += 0.22) for (const lx of [-0.4, -0.13, 0.13, 0.4]) {
                    const p = plant(lx, lz);
                    const lean = (r() - 0.5) * 0.08;
                    c.foliage.quad([p[0] - 0.03, p[1], p[2]], [p[0] + 0.03, p[1], p[2]], [p[0] + lean + 0.005, p[1] + 0.32, p[2] + lean], [p[0] + lean - 0.005, p[1] + 0.32, p[2] + lean], shadeOf(tone("#6f9a50"), 0.9 + r() * 0.2));
                }
                break;
            case "dug":
                // Turned earth in ridges: three low ridges along the bed.
                for (const lx of [-0.36, 0, 0.36]) c.solid.box({x: b.x, y: top - 0.04, z: b.z, rot: b.rot}, lx, 0, 0, 0.22, 0.09, b.d - 0.2, shadeOf(BED_SOIL, 1.08));
                break;
        }
    }
}

function shadeOf(c: [number, number, number], k: number): [number, number, number] {
    return [c[0] * k, c[1] * k, c[2] * k];
}

// MARK: - The zoo

/**
 * The zoo's enclosures as their own chunked geometry (rebuilt when enclosures open: `render/index.ts`
 * `setZooOpen`): each open enclosure built, every plot with nothing open on it landscaped (plan §3.5: "lawn and trees
 * until an enclosure opens there"). Enclosure trees (acacias, pines, a birch in an aviary) are drawn into it.
 */
export function buildZooScenery(layout: ZooLayout): SceneryOut {
    const out: SceneryOut = {chunks: new Map(), fresh: new Geo(), cover: new Geo(), trees: [], lamps: [], bridges: []};
    for (const e of layout.enclosures) if (!e.shared) enclosure(out, e);
    for (const plot of layout.closed) {
        const c = chunkFor(out, plot.at.x, plot.at.z);
        // (Its lawn trees are the asset library's: `trees.ts` townZooTrees.)
        const r = rng(hashText(`${plot.id}:shrubs`));
        for (let k = 0; k < 3; k++) {
            const p = local(plot.at, (r() - 0.5) * (plot.at.w - 2), (r() - 0.5) * (plot.at.d - 2));
            c.solid.bush(p.x, H(p.x, p.z) + 0.5, p.z, 1.2, 0.8, 1.2, tone("#4f7a3a"), hashText(`${plot.id}s${k}`));
        }
        bench(c.solid, local(plot.at, 0, plot.at.d / 2 - 1.2), plot.at.rot + Math.PI);
    }
    // (LOOK: the solids' pointers to their leaf layers let go once dressed: the chunk holds the layers, `leaves`.)
    out.chunks.forEach((c) => delete c.solid.leaves);
    return out;
}

function zooPlaza(out: SceneryOut, plan: TownPlan) {
    // The entrance plaza: an arch gate, a ticket kiosk, a sign. (WORLD-TOWN, v3: each other gate's plaza the same.)
    for (const p of [plan.zoo.plaza, ...(plan.zoo.gates ?? [])]) gatePlaza(out, p);
}

function gatePlaza(out: SceneryOut, p: Box) {
    const c = chunkFor(out, p.x, p.z);
    const f: Frame = {x: p.x, y: H(p.x, p.z) + 0.1, z: p.z, rot: p.rot};
    tagged(c.decal, SURF.blocks, alongZ(p.rot), () => c.decal.drape({x: p.x, y: 0, z: p.z, rot: p.rot}, p.w, p.d, H, 0.1, () => tone("#c9b48a"), 1));
    for (const lx of [-3.2, 3.2]) c.solid.box(f, lx, 0, -p.d / 2 + 1, 0.9, 5.2, 0.9, tone("#6a5a46"));
    c.solid.box(f, 0, 5.2, -p.d / 2 + 1, 8.0, 1.2, 1.1, tone("#2f4a38"));
    c.solid.box(f, 0, 5.4, -p.d / 2 + 0.42, 5.4, 0.8, 0.05, tone("#e2c86a"));
    c.solid.box(f, 4.2, 0, 2, 3.2, 2.6, 2.4, tone("#d9cdb0"));
    c.solid.gable(f, 4.2, 2.6, 2, 3.2, 2.4, 0.9, 0.3, tone("#2f4a38"), tone("#d9cdb0"));
    for (const [lx, lz] of [[-4, 4], [4, 6]] as const) bench(c.solid, local(p, lx, lz), p.rot);
}

function enclosure(out: SceneryOut, e: ZooEnclosure) {
    const s = e.slot.at;
    const c = chunkFor(out, s.x, s.z);
    const spec = ZOO_TYPES[e.type];
    // p4 (safari): a safari area: its edge (a ha-ha's rail, or a predator's fence) and its habitat (`render/safari*.ts`).
    const safari = safariArea(e.id);
    if (safari) {
        safariBarrier(c, e, safari);
        dressPaddock(e, zooSpotsOf(e), c.solid, out.fresh, H, out.cover ?? null, c.decal);
        return;
    }
    // p5 (zoospace): the free-flight dome: its building is the town's (`render/dome.ts`); its planting, cliff, snags and
    // feeding stations its dressing.
    if (e.slot.annex === "dome") {
        dressPaddock(e, zooSpotsOf(e), c.solid, out.fresh, H, out.cover ?? null);
        return;
    }
    // (Lane GA: the 2 m cells' own shades were the "giant pixels"; the earth and sand textures carry the variety now.)
    // p4 (townfix): the floor's surface and colour from `zooFloor` (a waterhole's bank blends into it).
    const floor = zooFloor(e.type);
    if (floor) {
        const from = c.decal.triangles;
        tagged(c.decal, floor.surface, alongZ(s.rot), () => c.decal.drape({x: s.x, y: 0, z: s.z, rot: s.rot}, s.w - 0.4, s.d - 0.4, H, FLOOR_LIFT, () => tone(floor.colour), 2));
        // (Lane SURFACES: never through a waterhole: its bed lies 2 to 4 cm over the ground in the middle, so a floor 6 cm up
        // hid it under the water; its edge is under the pond's bank, `waterKeep`.)
        const keep = waterKeep(s, paddockWaters(e, zooSpotsOf(e)));
        if (keep) clipSheet(c.decal, from, keep);
    }
    // The barrier on the plot's boundary, each type as a real zoo builds it (lane GC, `render/zoo-barriers.ts`): the
    // boundary stays the hard collider; houses are their own bounds (lane TB's).
    if (spec.form !== "house") zooBarrier(c, e);
    if (spec.form === "aviary") {
        // A dead tree for perches and a bathing pool.
        const t = local(s, -s.w / 4, -s.d / 6);
        deadTree(c.solid, t, e.slot.seed);
    }
    if (spec.form === "house") zooHouse(out, e);
    // ZOO-PENGUINS: the penguin exhibit (`render/penguin-pool.ts`): its pool, beach, rockwork and enrichment.
    const penguins = isPenguinPool(e);
    if (penguins) drawPenguinPool(c, out.fresh, out.cover ?? null, e);
    if (e.pool && !penguins) {
        const centre = centroid(e.pool);
        // A raised pool: its rim of rockwork stands on the ground, the water just under the rim.
        let ground = -Infinity;
        for (const q of e.pool) ground = Math.max(ground, H(q.x, q.z));
        const level = ground + RAISED_POOL_WATER;
        fan(out.fresh, e.pool, centre, level);
        const f: Frame = {x: centre.x, y: ground, z: centre.z, rot: s.rot};
        const pw = Math.hypot(e.pool[1].x - e.pool[0].x, e.pool[1].z - e.pool[0].z);
        const pd = Math.hypot(e.pool[3].x - e.pool[0].x, e.pool[3].z - e.pool[0].z);
        for (const [lx, lz, w, d] of [[0, pd / 2, pw + 0.7, 0.35], [0, -pd / 2, pw + 0.7, 0.35], [pw / 2, 0, 0.35, pd], [-pw / 2, 0, 0.35, pd]] as const) c.solid.box(f, lx, -0.6, lz, w, 1.2, d, tone("#9d968a"));
        c.solid.box(f, 0, -0.2, 0, pw, 0.3, pd, tone("#3f6f7a"));
        if (e.type === "penguin_seal_pools") for (let i = 0; i < 4; i++) c.solid.blob(...at(f, (i - 1.5) * pw * 0.25, 0.4, -pd / 2 - 1.2), 1.2, 0.8, 1.0, tone("#d8d4cc"), hashText(`${e.slot.id}ice${i}`), 0);
    }
    // Rocks, logs, a shelter at the back, the keepers' hatch; per type, a few things for enrichment.
    const back = (lx: number) => local(s, lx, -s.d / 2 + 2.2);
    // p2 (zoo): each outdoor enclosure dressed as its habitat (`zoo-habitat.ts` dressPaddock), clear of the residents'
    // spots; the old scatter (two rocks, a box log, a cone mound, a table) only where a type is not dressed.
    const dressed = spec.form === "paddock" || spec.form === "aviary" ? dressPaddock(e, zooSpotsOf(e), c.solid, out.fresh, H, out.cover ?? null, c.decal) !== null : false;
    if ((spec.form === "paddock" || spec.form === "pool") && !dressed && !penguins) {
        // (p3 (solid): where, from `zooScatter`, which the colliders read too.)
        const scatter = zooScatter(e);
        for (const q of scatter.rocks) c.solid.rock(q.x, q.low - 0.15, q.z, q.sx * 0.85, q.sy * 0.95, q.sz * 0.85, (q.seed % 628) / 100, tone(q.seed % 3 ? "#8f877a" : "#867d70"), q.seed);
        const lf: Frame = {x: scatter.log.x, y: H(scatter.log.x, scatter.log.z) + 0.3, z: scatter.log.z, rot: scatter.log.rot};
        c.solid.box(lf, 0, 0, 0, 3.4, 0.55, 0.55, tone("#6a5038"));
    }
    if (spec.form === "paddock" || spec.form === "pool") {
        if (e.type !== "penguin_seal_pools") {
            const shelter = back(s.w / 2 - 4);
            const sf: Frame = {x: shelter.x, y: H(shelter.x, shelter.z), z: shelter.z, rot: s.rot};
            const sw = Math.min(6, s.w * 0.3);
            // (ZOO-GRAPHICS: a boarded keeper's shed on a plinth, its door, window and sheet roof: `render/sheds.ts`.)
            const farm = e.type === "childrens_farm";
            keeperShed(c.solid, sf, sw, 3.0, 2.6, tone(farm ? "#9b4b36" : "#7a6a52"), tone("#55524e"), tone(farm ? "#ece4d4" : "#3f5446"), e.slot.seed);
        }
        if (e.type === "savanna_paddocks" && !dressed) {
            const m = local(s, -s.w / 4, s.d / 6);
            c.solid.cylinder({x: m.x, y: H(m.x, m.z), z: m.z, rot: 0}, 0, 0, 0, 1.1, 0.3, 2.4, tone("#a9763e"), 7);
        }
        if (e.type === "big_cats" && !dressed) {
            const d = local(s, s.w / 5, 0);
            const df: Frame = {x: d.x, y: H(d.x, d.z), z: d.z, rot: s.rot};
            for (const [lx, lz] of [[-1.5, -1.5], [1.5, -1.5], [1.5, 1.5], [-1.5, 1.5]] as const) df && c.solid.box(df, lx, 0, lz, 0.25, 2.4, 0.25, tone("#6a5038"));
            c.solid.box(df, 0, 2.4, 0, 3.6, 0.2, 3.6, tone("#8a6a48"));
        }
    }
    // The feeding hatch on the back fence.
    const hatch = back(-s.w / 2 + 2);
    c.solid.box({x: hatch.x, y: H(hatch.x, hatch.z), z: hatch.z, rot: s.rot}, 0, 0, -1, 1.4, 1.2, 0.6, tone("#5a5a52"));
}

function deadTree(geo: Geo, p: Pt, seed: number) {
    const f: Frame = {x: p.x, y: H(p.x, p.z), z: p.z, rot: (seed % 100) / 16};
    const bark = tone("#6b5a48");
    geo.cylinder(f, 0, 0, 0, 0.25, 0.14, 4.2, bark, 6);
    // p2 (zoo): perching branches that leave the trunk and climb out from it (they were level sticks floating beside
    // the trunk, more loose bars under the aviary's roof), each with a short side twig.
    for (let i = 0; i < 5; i++) {
        const a = (i / 5) * Math.PI * 2 + (seed % 7);
        const y = f.y + 1.4 + i * 0.55;
        const reach = 1.5 - i * 0.12;
        const from: V3 = [f.x + Math.cos(a) * 0.1, y, f.z + Math.sin(a) * 0.1];
        const to: V3 = [f.x + Math.cos(a) * reach, y + reach * 0.55, f.z + Math.sin(a) * reach];
        strut(geo, from, to, 0.11, bark);
        const tw: V3 = [to[0] + Math.cos(a + 0.9) * 0.5, to[1] + 0.35, to[2] + Math.sin(a + 0.9) * 0.5];
        const mid: V3 = [(from[0] + to[0] * 2) / 3, (from[1] + to[1] * 2) / 3, (from[2] + to[2] * 2) / 3];
        strut(geo, mid, tw, 0.06, bark);
    }
}

/** Lane TB: the zoo houses are `render/zoo-houses.ts`'s (the aquarium's tanks seen through the glass, walls cut away close by). */
const ZOO_HOUSES_ELSEWHERE = true;

/** A zoo house: walls, a glass front onto the path the visitors see into, a flat or curved roof, tanks inside. */
function zooHouse(out: SceneryOut, e: ZooEnclosure) {
    // (Lane TB: the zoo houses, their walls, glass and roofs cut away close by, their tanks and halls, are drawn with
    // the zoo's day, `render/zoo-houses.ts`: so their residents are seen inside. Nothing of them is drawn here.)
    if (ZOO_HOUSES_ELSEWHERE) return;
    const s = e.slot.at;
    const c = chunkFor(out, s.x, s.z);
    const f = buildingFrame(s);
    const look: Record<string, [string, string]> = {aquarium: ["#e9eef0", "#2f7f8f"], reptile_house: ["#e6d8b8", "#a8543a"], insect_house: ["#e8e4cc", "#6f8f3a"], nocturnal_house: ["#d8d2c4", "#2f3a5a"], primate_house: ["#e6dcc4", "#4f7a3a"]};
    const [wallHex, roofHex] = look[e.type] ?? ["#e6dcc4", "#5a6a5a"];
    const wall = tone(wallHex);
    const roof = tone(roofHex);
    const h = e.type === "primate_house" ? 7 : 5.2;
    const w = s.w - 0.4;
    const d = s.d - 0.4;
    c.solid.box(f, 0, -1.4, 0, w + 0.1, 1.5, d + 0.1, tone("#8e877a"));
    c.solid.box(f, 0, 0, -0.6, w, h, d - 1.2, wall);
    // A coloured base band and a cornice in the house's colour, a roof in it (barrel-glazed halls get a frame).
    c.solid.box(f, 0, 0, -0.6, w + 0.06, 0.9, d - 1.14, roof.map((v) => v * 0.8) as [number, number, number]);
    if (e.type === "primate_house" || e.type === "insect_house") c.solid.box(f, 0, h, -0.6, w + 0.6, 0.4, d - 0.6, roof);
    else c.solid.hip(f, 0, h, -0.6, w, d - 1.2, Math.min(w, d) * 0.22, 0.45, roof);
    // Climbing plants on the walls.
    const q = rng(e.slot.seed + 3);
    for (let k = 0; k < 3; k++) {
        const p = at(f, -w / 2 + 0.6 + q() * (w - 1.2), 0, -d / 2 + 0.2);
        c.solid.bush(p[0], f.y + 1.2 + q() * 1.5, p[2], 1.0, 1.6, 0.5, tone("#4f7a3a"), hashText(`${e.slot.id}c${k}`));
    }
    if (e.type === "primate_house" || e.type === "insect_house") {
        // A glazed barrel roof (the tropical hall).
        const n = 6;
        for (let i = 0; i < n; i++) {
            const a0 = (i / n) * Math.PI;
            const a1 = ((i + 1) / n) * Math.PI;
            const rr = (d - 1.2) / 2;
            const y0 = h + 0.4 + Math.sin(a0) * rr * 0.5;
            const y1 = h + 0.4 + Math.sin(a1) * rr * 0.5;
            c.glass.quad(at(f, -w / 2, y0, -0.6 + Math.cos(a0) * rr), at(f, w / 2, y0, -0.6 + Math.cos(a0) * rr), at(f, w / 2, y1, -0.6 + Math.cos(a1) * rr), at(f, -w / 2, y1, -0.6 + Math.cos(a1) * rr), tone("#9ab8b0"));
        }
    }
    // The glass front, mullions, a canopy, the sign over the door.
    const front = d / 2 - 0.6;
    c.glass.quad(at(f, -w / 2 + 0.3, 0.3, front), at(f, w / 2 - 0.3, 0.3, front), at(f, w / 2 - 0.3, h - 0.5, front), at(f, -w / 2 + 0.3, h - 0.5, front), tone(e.type === "nocturnal_house" ? "#1a1c2a" : "#3a5058"));
    for (let u = -w / 2 + 0.3; u <= w / 2 - 0.2; u += 2.4) c.solid.box(f, u, 0, front + 0.05, 0.12, h - 0.2, 0.12, tone("#2a2e30"));
    c.solid.box(f, 0, h - 0.5, front + 0.6, w, 0.15, 1.6, roof);
    c.solid.box(f, 0, h - 0.35, front + 0.1, Math.min(6, w * 0.5), 0.7, 0.08, tone("#e2c86a"));
    // Inside: tanks or terraria glowing behind the glass, rockwork and plants.
    const r = rng(e.slot.seed);
    const tanks = Math.max(2, Math.floor(w / 3));
    for (let k = 0; k < tanks; k++) {
        const u = -w / 2 + (w * (k + 0.5)) / tanks;
        const glow = e.type === "aquarium" ? "#3f8fb8" : e.type === "nocturnal_house" ? "#2a2c48" : e.type === "reptile_house" ? "#8a9a4a" : e.type === "insect_house" ? "#7aa04a" : "#6a8a4a";
        c.solid.box(f, u, 0.8, -d / 2 + 2.2, w / tanks - 0.6, 2.2, 1.6, tone(glow));
        if (e.type === "primate_house") {
            for (const lx of [-1, 1]) c.solid.box(f, u + lx, 0, -0.5, 0.18, h - 0.4, 0.18, tone("#6a5038"));
            c.solid.box(f, u, h * 0.55, -0.5, 2.2, 0.12, 0.12, tone("#8a7050"));
        }
        if (r() < 0.6) c.solid.bush(...at(f, u, 0.6, 0.8), 0.7, 0.6, 0.7, tone("#4f7a3a"), hashText(`${e.slot.id}p${k}`));
    }
    if (e.type === "primate_house") {
        // The outdoor island: a climbing frame of poles and ropes behind the house (inside the fence line).
        const back = local(s, 0, -s.d / 2 + 2);
        const bf: Frame = {x: back.x, y: H(back.x, back.z), z: back.z, rot: s.rot};
        for (const lx of [-3, 0, 3]) c.solid.cylinder(bf, lx, 0, 0, 0.16, 0.14, 5.5, tone("#7a5a3e"), 6);
        c.solid.box(bf, 0, 5.2, 0, 6.4, 0.14, 0.14, tone("#7a5a3e"));
        c.solid.box(bf, 0, 3.4, 0, 6.2, 0.06, 0.06, tone("#c9b28a"));
    }
    const lamp = at(f, w / 2 - 0.6, 0, front + 1.3);
    out.lamps.push({x: lamp[0], y: lamp[1], z: lamp[2]});
}

// MARK: - Plan trees, lamps

/** The street, towpath and millpond lamps' spots (pure: `lamps` draws round them, the walkers' clearance reads them). */
function streetLampSpots(plan: TownPlan, pits: readonly TreePit[]): Array<{x: number; y: number; z: number}> {
    const out = {lamps: [] as Array<{x: number; y: number; z: number}>};
    // ark-world-2: each lamp wholly on a walkway (a slab or a footpath), never in a carriageway at a junction (five stood in the road)
    // and never in a street tree's pit; a lamp that would is slid along its street (1.5 m at a time, up to 4.5) or left out.
    const clip = clipStreets(plan.streets);
    for (const s of plan.streets) {
        if (s.kind !== "high" && s.kind !== "road" && s.kind !== "quay" && s.kind !== "path") continue;
        const length = polylineLength(s.line);
        const step = s.kind === "high" ? 22 : 30;
        for (let a = 8; a < length - 4; a += step) {
            const side = Math.floor(a / step) % 2 ? 1 : -1;
            const off = side * (s.width / 2 + s.pavement - 0.4);
            for (const shift of [0, 1.5, -1.5, 3, -3, 4.5, -4.5]) {
                if (a + shift < 1 || a + shift > length - 1) continue;
                const {point, dir} = polylineAt(s.line, a + shift);
                const x = point.x - dir.z * off;
                const z = point.z + dir.x * off;
                // p4 (townfix): none on a canal bridge's deck (a path's lamp stood in Church Walk's footbridge).
                if (s.kind === "path" && bridgeAt(x, z)) break;
                if (footOnPavement(clip, x, z, LAMP_FOOT) !== "on_walkway" || nearPit(pits, x, z, 0.35)) continue;
                out.lamps.push({x, y: streetHeight(x, z) + 0.16, z});
                break;
            }
        }
    }
    // Lamps along the canal's towpaths and round the park's pond.
    const canal = polylineLength(CANAL);
    for (let a = 10; a < canal; a += 26) {
        const {point, dir} = polylineAt(CANAL, a);
        const off = (Math.floor(a / 26) % 2 ? 1 : -1) * (CANAL_WIDTH / 2 + TOWPATH + 0.2);
        if (bridgeAt(point.x - dir.z * off, point.z + dir.x * off)) continue;
        out.lamps.push({x: point.x - dir.z * off, y: TOWN_LEVEL + 0.1, z: point.z + dir.x * off});
    }
    for (let k = 0; k < 6; k++) {
        const a = (k / 6) * Math.PI * 2 + 0.3;
        const x = MILLPOND.x + Math.cos(a) * (MILLPOND.rx + 5);
        const z = MILLPOND.z + Math.sin(a) * (MILLPOND.rz + 5);
        out.lamps.push({x, y: H(x, z), z});
    }
    return out.lamps;
}

function lamps(out: SceneryOut, plan: TownPlan, pits: readonly TreePit[]) {
    out.lamps.push(...streetLampSpots(plan, pits));
    // (The street trees are the plan's own, `plan.ts` plant(): drawn by the asset library with their colliders, lane GC;
    // a second row drawn here had none.)
    // p2 (land): stones at the millpond's edge, half in the water, where the reeds leave the margin open (the wild island's
    // fractured boulder, small and mossy-grey, in runs of two or three).
    for (let k = 0; k < 14; k++) {
        const seed = hashText(`millpond-stone-${k}`);
        const a = (k / 14) * Math.PI * 2 + ((seed % 100) / 100 - 0.5) * 0.25;
        for (let j = 0; j < 1 + (seed % 3); j++) {
            const s = seed + j * 977;
            const rr = 0.985 + ((s >>> 3) % 40) / 1000;
            const {x, z} = millpondAt(a + j * 0.035, rr);
            const size = 0.35 + ((s >>> 6) % 50) / 100;
            chunkFor(out, x, z).solid.rock(x, H(x, z) - 0.12, z, size, size * 0.6, size * 0.8, (s % 628) / 100, tone(s % 2 ? "#7d7a6c" : "#6f7465"), s);
            // (Lane SEAT, 2026-11-27: and again for the seat pass, which saw none of them: a yellow-legged gull resting at
            // the pond's edge stood 27 cm deep in one, `render/solid-proxies.ts` triangleProxy.)
            const stones = (out.stones ??= new Map<number, Geo>());
            const key = townChunkOf(x, z);
            if (!stones.has(key)) stones.set(key, new Geo());
            stones.get(key)!.rock(x, H(x, z) - 0.12, z, size, size * 0.6, size * 0.8, (s % 628) / 100, tone("#7d7a6c"), s);
        }
    }
    // A bandstand in the park.
    const bs = bandstandAt();
    const c = chunkFor(out, bs.x, bs.z);
    const f: Frame = {x: bs.x, y: H(bs.x, bs.z), z: bs.z, rot: 0};
    c.solid.cylinder(f, 0, 0, 0, 4, 4, 0.7, STONE, 8);
    for (let k = 0; k < 8; k++) c.solid.cylinder(f, Math.cos((k / 8) * Math.PI * 2) * 3.6, 0.7, Math.sin((k / 8) * Math.PI * 2) * 3.6, 0.1, 0.1, 2.8, IRON, 6, false);
    c.solid.cylinder(f, 0, 3.5, 0, 4.4, 0.4, 1.8, tone("#2f5a48"), 8);
    for (const p of parkBenchSpots()) bench(chunkFor(out, p.x, p.z).solid, p, p.rot);
}

// MARK: - Flower beds (lane GC)

/** Round beds round the park's bandstand, a bed either side of each front door's path (most houses), planters at the zoo's gate. */
function beds(out: SceneryOut, plan: TownPlan) {
    const soil = surfaceTag(SURF.earth);
    // (p3 (solid): where each bed lies, from `townFlowerBeds`, which the colliders read too.)
    for (const bed of townFlowerBeds(plan)) {
        const b = bed.box;
        const c = chunkFor(out, b.x, b.z);
        if (bed.kind === "planter") c.solid.box({x: b.x, y: H(b.x, b.z) + 0.1, z: b.z, rot: b.rot}, 0, 0, 0, b.w + 0.2, 0.5, b.d + 0.2, BRICK);
        flowerBed(c.foliage, c.decal, {x: b.x, y: bed.kind === "planter" ? 0.5 : 0, z: b.z, rot: b.rot}, b.w, b.d, hashText(bed.seed), bed.kind === "round", soil);
    }
}

// MARK: - All of it

/**
 * WORLD-TOWN (v3, the coordinator's note on the spread coast, 2026-12-02: "coves, rocks"): rocks along the open shore, in
 * stretches (a slow wave along the coast, so a rocky point and then grass to the water), each a run of one to three
 * boulders half in the sea at the waterline: never on the sand, in the harbour, on a street, by a building or in a plot.
 * Drawn solid, and again for the seat pass (as the millpond's stones: `stones`), so a gull stands on one, never in it.
 */
function shoreRocks(out: SceneryOut, plan: TownPlan) {
    const STEP = 2;
    const APART = 5;
    const kept: Pt[] = [];
    const cell = new Map<number, Pt[]>();
    const keyOf = (x: number, z: number) => Math.floor((x + TOWN_HALF) / APART) * 4096 + Math.floor((z + TOWN_HALF) / APART);
    const near = (x: number, z: number) => {
        const i = Math.floor((x + TOWN_HALF) / APART);
        const j = Math.floor((z + TOWN_HALF) / APART);
        for (let di = -1; di <= 1; di++) for (let dj = -1; dj <= 1; dj++) for (const p of cell.get((i + di) * 4096 + j + dj) ?? []) if (Math.hypot(p.x - x, p.z - z) < APART) return true;
        return false;
    };
    const harbour = {...HARBOUR_BASIN, w: HARBOUR_BASIN.w + 40, d: HARBOUR_BASIN.d + 40};
    const plots = [...plan.parcels.map((p) => p.at), ...plan.buildings.map((b) => b.at)];
    for (let x = -TOWN_HALF + STEP / 2; x < TOWN_HALF; x += STEP) {
        for (let z = -TOWN_HALF + STEP / 2; z < TOWN_HALF; z += STEP) {
            const inl = inland(x, z);
            if (inl < 0.2 || inl > 1.4) continue;
            // (In stretches: a slow wave along the shore, about a third of it rocky.)
            if (Math.sin(x * 0.021 + 1.3) + Math.sin(z * 0.027 - 0.7) + Math.sin((x + z) * 0.013 + 2.4) < 0.9) continue;
            if (near(x, z) || inBox(harbour, x, z)) continue;
            const g = sampleTownGround(x, z);
            if (g.surface !== "shore") continue;
            if (plan.streets.some((st) => polylineWithin(st.line, x, z, st.width / 2 + st.pavement + 3)) || inTownSolid(x, z, 3) || plots.some((b) => inBox(b, x, z, 3))) continue;
            const p = {x, z};
            kept.push(p);
            const k = keyOf(x, z);
            if (!cell.has(k)) cell.set(k, []);
            cell.get(k)!.push(p);
        }
    }
    for (const p of kept) {
        const seed = hashText(`shore-rock|${p.x.toFixed(1)}|${p.z.toFixed(1)}`);
        const r = rng(seed);
        for (let j = 0; j < 1 + (seed % 3); j++) {
            const x = p.x + (r() - 0.5) * 2.4;
            const z = p.z + (r() - 0.5) * 2.4;
            const size = 0.5 + r() * 0.9;
            const s = seed + j * 977;
            const y = H(x, z) - 0.25 * size;
            const colour = tone(s % 3 ? "#7b766b" : "#6c6a62");
            chunkFor(out, x, z).solid.rock(x, y, z, size, size * 0.65, size * 0.85, (s % 628) / 100, colour, s);
            const stones = (out.stones ??= new Map<number, Geo>());
            const key = townChunkOf(x, z);
            if (!stones.has(key)) stones.set(key, new Geo());
            stones.get(key)!.rock(x, y, z, size, size * 0.65, size * 0.85, (s % 628) / 100, colour, s);
        }
    }
}

export function buildScenery(plan: TownPlan = townPlan()): SceneryOut {
    // (`trees`: the trees as drawn, `trees.ts` townTrees (lane GC), their crowns' reach as `scale` × 5.5 m for the fallen
    // leaves under them, lane GA's `near.ts`.)
    const trees = townTrees(plan).filter((t) => !t.low).map((t) => ({x: t.x, z: t.z, kind: t.kind, scale: t.crown / 5.5, seed: t.seed}));
    const out: SceneryOut = {chunks: new Map(), fresh: new Geo(), trees, lamps: [], bridges: []};
    streets(out, plan);
    bridges(out, plan);
    harbour(out);
    lock(out, plan);
    square(out, plan);
    boundaries(out, plan);
    fields(out, plan);
    // p2 (town2): fallen logs, stumps and nettle patches in the wood, churchyard, wild corner, park and gardens (`deadwood.ts`).
    const dead = townDeadwood(plan);
    for (const item of dead.items) drawDeadwood(chunkFor(out, item.x, item.z).solid, item);
    for (const patch of dead.patches) drawLeafPatch(chunkFor(out, patch.x, patch.z).foliage, patch);
    zooPlaza(out, plan);
    // p4 (safari): the safari park's paving, gate, waters, boardwalk and decks.
    safariScenery((x, z) => chunkFor(out, x, z), out.fresh);
    // p5 (zoospace): the free-flight dome's building, its paths, boardwalk and lagoon, its path lamps (`render/dome.ts`).
    domeScenery((x, z) => chunkFor(out, x, z), out.fresh, out.lamps);
    // ark-world-2: each street tree in its pit on the slab (`tree-pits.ts`); the lamps keep out of the pits.
    const planted = new Set(trees.map((t) => t.seed));
    const pits = plan.treePits.filter((p) => planted.has(p.seed));
    lamps(out, plan, pits);
    treePits(pits, planted, (x, z) => chunkFor(out, x, z), streetHeight);
    beds(out, plan);
    // WORLD-TOWN (v3): rocks along the open shore.
    if (TOWN_V3) shoreRocks(out, plan);
    // The lamps' and the street furniture's bodies into the chunks; their lights and the lamp map (lane GA).
    out.furniture = streetFurniture(plan, out.lamps, {chunkAt: (x, z) => chunkFor(out, x, z), heightAt: streetHeight});
    // p2 (land): the downtown's billboards and the towers' aviation lights (their lights with the street lamps'), the tree's ring.
    downtownScenery(plan, (x, z) => chunkFor(out, x, z), out.furniture.lights, H);
    // Drives: gravel or paving from the street to the house.
    for (const p of plan.parcels) {
        if (!p.drive) continue;
        const c = chunkFor(out, p.drive.x, p.drive.z);
        const drive = p.drive;
        tagged(c.decal, p.seed % 2 ? SURF.blocks : SURF.gravel, alongZ(drive.rot), () => c.decal.drape({x: drive.x, y: 0, z: drive.z, rot: drive.rot}, drive.w, drive.d, H, 0.1, () => tone(p.seed % 2 ? "#a49e94" : "#b5ab96"), 2));
    }
    // gfx (props): a path from the pavement to every home's front door, the door's own (`doors.ts`: it led to the middle
    // of the house, where a window or the porch's wall was, and only where there was a drive).
    for (const way of townDoorWays(plan)) {
        if (!way.path) continue;
        const path = way.path;
        const from = local(path, 0, -path.d / 2);
        const to = local(path, 0, path.d / 2);
        const c = chunkFor(out, path.x, path.z);
        tagged(c.decal, SURF.slabs, Math.abs(to.z - from.z) > Math.abs(to.x - from.x), () => c.decal.ribbon([to, from], PATH_WIDTH, H, 0.09, tone("#b9b2a4"), 2));
    }
    void sub;
    return out;
}

// MARK: - What stands on the pavements (for the walkers)

/** A drawn thing's reach on the pavement, by its `streetFurniture` kind (a bench's or a shelter's length, a post's girth). */
const POST_REACH: Record<string, number> = {lamp_heritage: 0.16, lamp_column: 0.14, bus_stop: 1.85, beacon: 0.1, signal: 0.1, bin: 0.3, bench: 0.85, planter: 0.85, give_way: 0.06, name_plate: 0.62, bollard: 0.12, bike_stand: 0.5};

/** A thing that stands in the walkers' way: a street tree's trunk, a lamp post, a bin, a bollard, a bench, a shelter. */
export type StreetPost = {x: number; z: number; r: number; kind: string};

const NOOP: any = new Proxy(function () {}, {get: () => NOOP, apply: () => NOOP});
const postsMemo = new WeakMap<TownPlan, StreetPost[]>();

/**
 * SURFACES (owner, 2026-12-05: town people walked through the street trees' trunks): the street trees, lamps and street
 * furniture exactly as `buildScenery` places them (its lamps, the dome's, then `streetFurniture`'s spots, which hold every lamp), without
 * drawing them, for the human walkers' pavement graph (`humans/pavements.ts` townClearance).
 */
export function townStreetPosts(plan: TownPlan = townPlan()): StreetPost[] {
    const hit = postsMemo.get(plan);
    if (hit) return hit;
    const trees = townTrees(plan).filter((t) => !t.low);
    const planted = new Set(trees.map((t) => t.seed));
    const pits = plan.treePits.filter((p) => planted.has(p.seed));
    const spots: Array<{x: number; y: number; z: number}> = [];
    domeScenery(() => NOOP, NOOP, spots);
    spots.push(...streetLampSpots(plan, pits));
    const placed = streetFurniture(plan, spots, {chunkAt: () => NOOP, heightAt: streetHeight}).spots;
    const out: StreetPost[] = [
        ...trees.map((t) => ({x: t.x, z: t.z, r: Math.max(t.trunk, 0.12), kind: "tree"})),
        ...placed.map((p) => ({x: p.x, z: p.z, r: POST_REACH[p.kind] ?? 0.3, kind: p.kind}))
    ];
    postsMemo.set(plan, out);
    return out;
}
