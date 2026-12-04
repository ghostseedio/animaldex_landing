/**
 * Lane SURFACES (coordinator 70 for the owner, 2026-12-04: "zoo house interiors drawn with no collider: add them"): on
 * world v3 the zoo houses' walls, glass fronts, canopies and roofs and the aquarium hall's tanks are solid to the
 * walkers as drawn (`zoo-house-solids.ts`); the residents' own spots inside stay clear of them.
 */
import "@/lib/ark-world-v3-first";
import assert from "node:assert/strict";
import test from "node:test";
import {LazyTerrain} from "@/ark-control/terrain";
import type {Solid} from "@/ark-control/solids";
import {islandSource} from "@/ark-control/islands";
import {launchEnclosures, zooLayout, zooSpotsOf} from "@/ark-scene/islands/town/areas";
import {townWorldSampler} from "@/ark-scene/islands/town/sampler";
import {townColliderSet} from "@/ark-scene/islands/town/colliders";
import {local} from "@/ark-scene/islands/town/geom";
import {solidDistance, townSolids} from "@/ark-scene/islands/town/solids";
import {aquariumHall, inAquariumHall} from "@/ark-scene/islands/town/aquarium-hall";
import {zooHouseFrame, ZOO_HOUSE_PORCH, ZOO_HOUSE_TYPES, ZOO_HOUSE_WALL} from "@/ark-scene/islands/town/tanks";
import {ZOO_HOUSE_SOLID} from "@/ark-scene/islands/town/zoo-house-solids";

test("the zoo houses' walls and roofs and the aquarium hall's tanks are solid as drawn, the residents' spots clear", async () => {
    const open = launchEnclosures();
    const source = await islandSource("town", townWorldSampler(open, {x: 0, z: 0}, townColliderSet(open, {x: 0, z: 0})), {open, code: "test"});
    const t = new LazyTerrain(source, 1 << 21);
    const houses = zooLayout(open).enclosures.filter((e) => !e.shared && ZOO_HOUSE_TYPES.has(e.type));
    assert.ok(houses.length >= 5, `${houses.length} open houses`);
    const shells = townSolids(open).filter((s) => s.id.startsWith(ZOO_HOUSE_SOLID));
    const frames = houses.filter((e) => !inAquariumHall(e)).map(zooHouseFrame);
    const hall = aquariumHall();
    if (houses.some((e) => inAquariumHall(e)) && hall) frames.push(hall.frame);
    // Every wall's middle, from its foot to its top, every metre: inside a solid (only the fence's 2.6 m was before).
    let n = 0;
    let solid = 0;
    for (const f of frames) {
        const {w, d} = f.box;
        const front = d / 2 - ZOO_HOUSE_PORCH;
        const pts: Array<[number, number]> = [];
        for (let u = -w / 2 + 0.5; u <= w / 2 - 0.5; u += 1) pts.push([u, -d / 2 + ZOO_HOUSE_WALL / 2], [u, front - ZOO_HOUSE_WALL / 2]);
        for (let v = -d / 2 + 0.5; v <= front - 0.5; v += 1) pts.push([-w / 2 + ZOO_HOUSE_WALL / 2, v], [w / 2 - ZOO_HOUSE_WALL / 2, v]);
        for (const [lx, lz] of pts)
            for (let y = 0.5; y < f.height; y += 1) {
                const p = local(f.box, lx, lz);
                n++;
                if (t.solids!.touching(p.x, p.z, f.floor + y, {radius: 0.02, height: 0.05}).length) solid++;
            }
    }
    assert.equal(solid, n, `wall points solid ${solid}/${n}`);
    // The residents' spots inside each house: clear of its shell (a body there is not in a wall).
    for (const e of houses) {
        if (inAquariumHall(e)) continue;
        for (const p of zooSpotsOf(e)) for (const s of shells) assert.ok(solidDistance(s, p.x, p.z) > 0.1 || !s.id.startsWith(`${ZOO_HOUSE_SOLID}${e.id}:`) || s.base > zooHouseFrame(e).floor + 2.5, `${e.id}'s spot ${p.x.toFixed(1)}, ${p.z.toFixed(1)} in ${s.id}`);
    }
    // The hall's tanks: each solid to its glass's top; the tunnel's walkway open under its river.
    if (hall && houses.some((e) => inAquariumHall(e))) {
        for (const tank of hall.tanks) {
            const g = tank.glass;
            const y: number = hall.frame.floor + 0.5;
            const hits: Solid[] = t.solids!.touching(g.x, g.z, tank.look === "tunnel" ? tank.sand : y, {radius: 0.1, height: 1.5}).filter((s: Solid) => s.id.includes(ZOO_HOUSE_SOLID));
            if (tank.look === "tunnel") assert.equal(hits.length, 0, `the tunnel's walkway is open (${hits.map((s) => s.id).join(", ")})`);
            else assert.ok(hits.length > 0, `${tank.tank.id} is solid`);
        }
    }
});
