/**
 * The town zoo's rocks as drawn, for the walkers (lane SURFACES, coordinator 70 for the owner, 2026-12-04: "town rocks:
 * solid as drawn"). The zoo's boulders, crags and slabs (`render/kit.ts` rock: the habitats' rockwork and kopjes, the
 * waterholes' rim stones, the penguins' ledges) are drawn as instances of the kit's own shapes (`render/rock-instances.ts`
 * rockShape, its records' matrices); the walkers had each as a box or a circle a little inside it, a wall only (a body in
 * the town stood on no rock), so a body sank into the drawn rock (p50 0.69 m under its top) and two of every three steps
 * across one were inside it.
 *
 * Here the very records the renderer draws (`render/scenery.ts` buildZooScenery for the open set) placed by the very
 * matrices `RockInstances` gives them, as `ark-control/rock-surfaces.ts` places: stood on, walked round and climbed as
 * drawn, as the wild island's rocks are. The solids each drawn rock stands for (a rock solid whose footprint the drawn
 * rock covers) are left out of the walkers' solids (`replacedBy`): the drawn rock is that solid.
 */

import {Matrix4, Quaternion, Vector3} from "three";
import {RockSurfaces, type RockPlace, type RockShape} from "@/ark-control/rock-surfaces";
import type {Solid} from "@/ark-control/solids";
import {townPlan} from "@/ark-scene/islands/town/plan";
import {zooLayout} from "@/ark-scene/islands/town/areas";
import {buildZooScenery} from "@/ark-scene/islands/town/render/scenery";
import {Geo} from "@/ark-scene/islands/town/render/kit";
import {hall} from "@/ark-scene/islands/town/render/zoo-houses";
import {ZOO_HOUSE_TYPES} from "@/ark-scene/islands/town/tanks";
import {inAquariumHall} from "@/ark-scene/islands/town/aquarium-hall";
import {rockShape, ROCK_STRIDE} from "@/ark-scene/islands/town/render/rock-instances";
import {ROCK_VARIANTS} from "@/ark-scene/rock-shapes";

/** A drawn rock's place id (`zoo-rock:<k>`, its record's order in the zoo's chunks). */
export const ZOO_ROCK = "zoo-rock:";

const built = new Map<string, RockSurfaces>();

/** The zoo's drawn rocks for an open set (in the town's own frame), built once a set. */
export function townDrawnRocks(open: readonly string[]): RockSurfaces {
    const key = open.join(",");
    const hit = built.get(key);
    if (hit) return hit;
    const layout = zooLayout(open, townPlan());
    const zoo = buildZooScenery(layout);
    const records: number[] = [];
    // (In the chunks' order, as the renderer gathers them: `render/index.ts`.)
    zoo.chunks.forEach((c) => {
        if (c.solid.rocks) for (let i = 0; i < c.solid.rocks.length; i++) records.push(c.solid.rocks[i]);
    });
    // And the zoo houses' halls' (their rockwork, ledges and pools' rims: `render/zoo-houses.ts` buildZooHouses, each
    // hall but the aquarium's tanks), drawn the same way.
    for (const e of layout.enclosures) {
        if (e.shared || !ZOO_HOUSE_TYPES.has(e.type) || e.type === "aquarium" || inAquariumHall(e)) continue;
        const inside = new Geo();
        inside.rocks = [];
        hall(e, {inside, glow: new Geo(), glass: new Geo(), water: new Geo(), ground: new Geo()});
        for (const v of inside.rocks) records.push(v);
    }
    const shapes = new Map<string, RockShape>();
    const places: RockPlace[] = [];
    const m = new Matrix4();
    const at = new Vector3();
    const size = new Vector3();
    const turn = new Quaternion();
    const up = new Vector3(0, 1, 0);
    for (let i = 0; i * ROCK_STRIDE < records.length; i++) {
        const o = i * ROCK_STRIDE;
        // (The renderer's shape key and matrix, `RockInstances`.)
        const k = (Math.round(records[o + 10]) % ROCK_VARIANTS.boulder) * 8 + Math.round(records[o + 11]);
        const name = `zoo-rock-shape:${k}`;
        if (!shapes.has(name)) {
            const g = rockShape(Math.floor(k / 8), k % 8);
            const index = g.getIndex()!.array;
            shapes.set(name, {positions: Float32Array.from(g.getAttribute("position").array as Float32Array), index: index instanceof Uint32Array ? Uint32Array.from(index) : Uint16Array.from(index)});
        }
        turn.setFromAxisAngle(up, -records[o + 6]);
        m.compose(at.set(records[o], records[o + 1], records[o + 2]), turn, size.set(records[o + 3], records[o + 4], records[o + 5]));
        places.push({id: `${ZOO_ROCK}${i}`, shape: name, m: Array.from(m.elements)});
    }
    const rocks = new RockSurfaces(shapes, places);
    built.set(key, rocks);
    return rocks;
}

/** The solid's footprint points (its circle's or box's, 80 % of the way out, and its middle); none for a segment. */
function footprint(s: Solid): Array<[number, number]> {
    if (s.shape === "segment") return [];
    if (s.shape === "circle") {
        const out: Array<[number, number]> = [[s.x, s.z]];
        const r = s.r * 0.8;
        for (let k = 0; k < 8; k++) out.push([s.x + Math.cos((k * Math.PI) / 4) * r, s.z + Math.sin((k * Math.PI) / 4) * r]);
        return out;
    }
    // (Local x = dx cos − dz sin, local z = dx sin + dz cos: back to the world, dx = lx cos + lz sin, dz = lz cos − lx sin.)
    const out: Array<[number, number]> = [];
    const mx = (s.hx0 + s.hx1) / 2;
    const mz = (s.hz0 + s.hz1) / 2;
    for (const u of [-0.8, 0, 0.8])
        for (const v of [-0.8, 0, 0.8]) {
            const lx = mx + (u * (s.hx1 - s.hx0)) / 2;
            const lz = mz + (v * (s.hz1 - s.hz0)) / 2;
            out.push([s.x + lx * s.cos + lz * s.sin, s.z + lz * s.cos - lx * s.sin]);
        }
    return out;
}

/**
 * Of a footprint's points, this share under a drawn rock (its middle one of them) makes a rock solid the drawn rock's: a
 * box's corners stand out past the drawn rock's rounded sides (7 of 9 points under it is the usual), and those are the
 * very corners a body stopped at short of the drawn rock.
 */
const COVERED = 0.5;

/**
 * The rock solids the drawn rocks stand for: each `kind` rock solid (a pool's rim, a wall, is not one: `keep`) whose
 * footprint the drawn rocks cover (a drawn top over the point). Its id: left out of the walkers' solids.
 */
export function replacedBy(rocks: RockSurfaces, solids: readonly Solid[], keep: (s: Solid) => boolean): Set<string> {
    const out = new Set<string>();
    for (const s of solids) {
        if (s.kind !== "rock" || keep(s)) continue;
        const pts = footprint(s);
        if (!pts.length) continue;
        const middle = s.shape === "circle" ? [s.x, s.z] : pts[4];
        if (!rocks.top(middle[0], middle[1])) continue;
        let covered = 0;
        for (const [x, z] of pts) if (rocks.top(x, z)) covered++;
        if (covered >= COVERED * pts.length) out.add(s.id);
    }
    return out;
}
