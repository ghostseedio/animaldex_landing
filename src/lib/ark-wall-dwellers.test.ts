/**
 * Lane CLIMB, milestone 1 (the owner, 2026-12-01: "common wall geckos should often be on walls not the ground").
 *
 * - Which lizards live on walls comes from the data (`wall-climb.ts` wallDweller: a reptile whose stored places include
 *   walls and that clings to any surface), never a hand list.
 * - The town's drawn walls carry climbers' places (`islands/town/wall-faces.ts`): each on its building's drawn face,
 *   `FACE_SKIN` out of it (no gap, not inside), the face's own normal out of it, clear of the doors.
 * - Over a day of the shared schedule the town's garden geckos (their home a garden, not a wall) are on a wall most of
 *   their time, belly to it, and on the ground only to cross.
 */

import assert from "node:assert/strict";
import test from "node:test";
import table from "@/ark-scene/behaviours.json";
import bodyTable from "@/ark-scene/map/body.json";
import {behaviourProfile} from "@/ark-scene/behaviour-profile";
import {sameFace, STEEP_NY, WALL_FACE, wallDweller} from "@/ark-scene/wall-climb";
import {buildingDrawn, buildingWallFaces, FACE_SKIN} from "@/ark-scene/islands/town/wall-faces";
import {townPlan} from "@/ark-scene/islands/town/plan";
import {townAreas} from "@/ark-scene/islands/town/areas";
import {townSamplerData, townWorldSampler} from "@/ark-scene/islands/town/sampler";
import {townColliderSet} from "@/ark-scene/islands/town/colliders";
import {townHeight} from "@/ark-scene/islands/town/ground";
import {inBox} from "@/ark-scene/islands/town/geom";
import {poseOnTrip, scheduleWorld, tripAt, withLazyRoost, type Trip} from "@/ark-scene/behaviour-schedule";
import {scheduledPerch} from "@/ark-scene/grounding/hook";
import {islandHours} from "@/lib/ark-clock";

const SLUGS = Object.keys((table as {species: Record<string, string>}).species);
const REPTILES = new Set((bodyTable as unknown as {r: string[]}).r);

test("the wall dwellers are the data's clinging reptiles with walls among their places", () => {
    const dwellers = SLUGS.filter((slug) => wallDweller(behaviourProfile(slug)));
    for (const slug of ["common-wall-gecko", "common-house-gecko", "tropical-house-gecko", "mediterranean-house-gecko", "tokay-gecko", "common-wall-lizard"]) assert.ok(dwellers.includes(slug), `${slug} is a wall dweller`);
    // Basking on a wall's top is not living on its face: no clinging surface.
    for (const slug of ["bengal-monitor", "black-spiny-tailed-iguana", "central-bearded-dragon"]) assert.ok(!dwellers.includes(slug), `${slug} is not`);
    for (const slug of dwellers) {
        const p = behaviourProfile(slug);
        assert.ok(REPTILES.has(slug) && p.interactions.includes("wall") && p.surface !== null, slug);
    }
    // Not a spider or a mud dauber: this rule is the lizards'.
    assert.ok(!dwellers.includes("cobweb-spider") && !dwellers.includes("black-and-yellow-mud-dauber"));
});

/** The nearest hit of a ray on the solid's triangles (Möller–Trumbore), or Infinity. */
function rayHit(pos: number[], o: [number, number, number], d: [number, number, number]): number {
    let best = Infinity;
    for (let i = 0; i + 8 < pos.length; i += 9) {
        const e1 = [pos[i + 3] - pos[i], pos[i + 4] - pos[i + 1], pos[i + 5] - pos[i + 2]];
        const e2 = [pos[i + 6] - pos[i], pos[i + 7] - pos[i + 1], pos[i + 8] - pos[i + 2]];
        const p = [d[1] * e2[2] - d[2] * e2[1], d[2] * e2[0] - d[0] * e2[2], d[0] * e2[1] - d[1] * e2[0]];
        const det = e1[0] * p[0] + e1[1] * p[1] + e1[2] * p[2];
        if (Math.abs(det) < 1e-12) continue;
        const t0 = [o[0] - pos[i], o[1] - pos[i + 1], o[2] - pos[i + 2]];
        const u = (t0[0] * p[0] + t0[1] * p[1] + t0[2] * p[2]) / det;
        if (u < 0 || u > 1) continue;
        const q = [t0[1] * e1[2] - t0[2] * e1[1], t0[2] * e1[0] - t0[0] * e1[2], t0[0] * e1[1] - t0[1] * e1[0]];
        const v = (d[0] * q[0] + d[1] * q[1] + d[2] * q[2]) / det;
        if (v < 0 || u + v > 1) continue;
        const t = (e2[0] * q[0] + e2[1] * q[1] + e2[2] * q[2]) / det;
        if (t > 0 && t < best) best = t;
    }
    return best;
}

test("the town's wall places are on the drawn face: FACE_SKIN out of it, never inside, its normal out, clear of the doors", () => {
    const plan = townPlan();
    let checked = 0;
    let houses = 0;
    // Every fourth building (the whole town takes a while): a house, a terrace, flats, a barn, the church...
    for (const b of plan.buildings.filter((_, i) => i % 4 === 0)) {
        const drawn = buildingDrawn(b);
        const pos = drawn.solid;
        const faces = buildingWallFaces(b, pos, undefined, drawn.cover);
        if (b.kind === "house" && faces.length >= 8) houses++;
        for (const f of faces) {
            assert.ok(Math.abs(Math.hypot(f.nx, f.nz) - 1) < 1e-9);
            // In along the normal: the drawn face a skin away. Out along it: nothing of the building within 30 cm (not inside).
            const into = rayHit(pos, [f.x, f.y, f.z], [-f.nx, 0, -f.nz]);
            assert.ok(Math.abs(into - FACE_SKIN) < 0.002, `${b.id} ${f.side}:${f.k}: the face is ${into} m in, not ${FACE_SKIN}`);
            assert.ok(rayHit(pos, [f.x, f.y, f.z], [f.nx, 0, f.nz]) > 0.3, `${b.id} ${f.side}:${f.k}: inside the building`);
            // Nothing drawn over it on the face (a window's pane, its frame, a sill): a ray in from 30 cm out meets the wall first.
            const o: [number, number, number] = [f.x + f.nx * 0.3, f.y, f.z + f.nz * 0.3];
            assert.ok(rayHit(drawn.cover, o, [-f.nx, 0, -f.nz]) > rayHit(pos, o, [-f.nx, 0, -f.nz]) + 0.005, `${b.id} ${f.side}:${f.k}: under a window or a sill`);
            // On the wall, over the ground there, under the eaves.
            assert.ok(f.y > townHeight(f.x, f.z) + 0.3 && f.y < townHeight(b.at.x, b.at.z) + b.eaves + 0.5, `${b.id}: ${f.y}`);
            checked++;
        }
    }
    assert.ok(checked > 1000, `${checked} places checked`);
    assert.ok(houses > 10, `${houses} houses with places on their walls`);
    // In the sampler: climbers' places (WALL_FACE), the wall's normal, none in front of a door.
    const faces = townSamplerData([]).points.filter((p) => p.id.startsWith("town:face:"));
    assert.ok(faces.length > 3000, `${faces.length} face places`);
    for (const p of faces) assert.ok(p.id.endsWith(WALL_FACE) && p.tag === "house_wall" && Math.abs(p.ny) < 1e-9);
});

test("two places on one wall face are crossed straight across it; on two walls, not", () => {
    const a = {x: 0.012, y: 1, z: 0, nx: 1, ny: 0, nz: 0};
    assert.ok(sameFace(a, {...a, y: 2.5, z: 1.8}));
    assert.ok(!sameFace(a, {...a, x: 0.4, z: 1.8}), "a parallel wall 40 cm out");
    assert.ok(!sameFace(a, {x: 2, y: 1, z: 0.012, nx: 0, ny: 0, nz: 1}), "round the corner");
    assert.ok(!sameFace(a, {x: 0, y: 0, z: 0, nx: 0, ny: 1, nz: 0}), "the ground");
});

test("the town's garden wall geckos over a day: on a wall most of the time, flat on it, and never inside a building", () => {
    const open: string[] = [];
    const world = scheduleWorld(townWorldSampler(open, {x: 0, z: 0}, townColliderSet(open, {x: 0, z: 0})));
    const plan = townPlan();
    // Garden homes (the town's garden spots, `areas.ts`, where the garden geckos live: 0% of their day on a wall before).
    const gardens = townAreas().spots.filter((s) => s.where === "garden");
    const homes = [gardens[2], gardens[Math.floor(gardens.length / 2)], gardens[gardens.length - 3]].map((s) => ({x: s.x, z: s.z}));
    assert.ok(homes.length >= 3);
    const start = Date.UTC(2026, 10, 30) / 1000;
    for (const slug of ["common-wall-gecko", "common-house-gecko"]) {
        const profile = behaviourProfile(slug);
        let onWall = 0;
        let all = 0;
        const bad: string[] = [];
        homes.forEach((home, k) => {
            const animal = withLazyRoost({id: `${slug}-garden-${k}`, zone: "farm_garden", home: {x: home.x, y: townHeight(home.x, home.z), z: home.z}, length: 0.12, sea: false, range: 12, kept: true}, () => null);
            let trip: Trip | null = null;
            for (let e = start; e < start + 86400; e += 60) {
                if (!trip || e < trip.start || e >= trip.end) trip = tripAt(world, profile, animal, e, (x: number) => islandHours(x * 1000, 0), null, trip);
                const at = poseOnTrip(world, trip, e);
                all++;
                if (at.y < townHeight(at.x, at.z) + 0.08) continue;
                const frame = scheduledPerch(at, trip.to, e >= trip.arrive && !at.moving, 0, {x: 0, y: 0}, townHeight);
                if (!frame || Math.abs(frame.ny) >= STEEP_NY) continue;
                onWall++;
                // Never inside a building's footprint (its point is on the face, out of the wall).
                for (const b of plan.buildings) if (inBox(b.at, frame.x - frame.nx * 0.03, frame.z - frame.nz * 0.03, -0.05) && inBox(b.at, frame.x, frame.z, -0.005)) bad.push(`${animal.id} ${e} in ${b.id}`);
            }
        });
        assert.deepEqual(bad.slice(0, 3), []);
        assert.ok(onWall / all > 0.6, `${slug}: ${((100 * onWall) / all).toFixed(1)}% of the day on a wall`);
    }
});
