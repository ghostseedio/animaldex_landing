/**
 * Tanks on the town island (PC-FEEL, coordinator 70, 2026-12-04 item 3: "give the server the tank and canal water
 * bodies, from the same plan the page draws them from, so fish start and swim inside their own tank or canal"). On the
 * server's own town terrain: a goldfish drawn in a home's display tank starts in its water and swims in it, pushed into
 * the glass it stays inside, every pose the server's validator accepts; a fish in the aquarium hall's reef tank the
 * same; no swimmer swims out of a tank or into one; a cat on the garden room's floor is on the floor, not in the tank.
 */
import "@/lib/ark-control-world-v2";
import assert from "node:assert/strict";
import test, {before} from "node:test";
import {LazyTerrain, standingCell} from "@/ark-control/terrain";
import {islandSource} from "@/ark-control/islands";
import {abilitiesOf} from "@/ark-control/species";
import {NO_INPUT, startMover, stepMover, type MoverState} from "@/ark-control/movement";
import {newMotion, validatePose} from "@/ark-control/validate";
import {cellAllows, pathVerdict} from "@/ark-control/rules";
import {TankIndex, type WaterTank} from "@/ark-control/water-tanks";
import {startPoseFor} from "@/ark-scene/control/mover";
import {enclosuresIn, launchEnclosures} from "@/ark-scene/islands/town/areas";
import {townWorldSampler} from "@/ark-scene/islands/town/sampler";
import {townColliderSet} from "@/ark-scene/islands/town/colliders";

let terrain: LazyTerrain;
const open = [...launchEnclosures()].sort();

before(async () => {
    terrain = new LazyTerrain(await islandSource("town", townWorldSampler(open, {x: 0, z: 0}, townColliderSet(open, {x: 0, z: 0})), {open, code: "test"}), 1 << 21);
});

const factsOf = (slug: string, zoo?: {enclosure: string; pen: number | null}) => ({id: "f", slug, zone: "river_lake" as const, area: zoo ? ("zoo" as const) : ("house" as const), enclosure: zoo?.enclosure ?? null, ...(zoo ? {pen: zoo.pen} : {})});

/** Where the page starts a swimmer drawn at (x, y, z) in a tank (`scene-live.ts`): its water's cell, its kind's swim band. */
function startIn(slug: string, x: number, y: number, z: number) {
    const stand = standingCell(terrain, x, z, "swim", y);
    return startPoseFor(abilitiesOf(slug), stand.cell, stand.ground);
}

/** Steer a swimmer from its start along each leg (seconds, the world way it pushes), validating at 10 Hz as the server. */
function drive(slug: string, facts: ReturnType<typeof factsOf>, at: {x: number; y: number; z: number}, legs: Array<[number, number, number]>, onFrame?: (s: MoverState) => void) {
    const a = abilitiesOf(slug);
    const ctx = {a, facts, terrain, sig: null};
    let s = startMover({x: at.x, y: at.y, z: at.z, yaw: 0, mode: "swim"}, ctx);
    const t0 = 1_000_000;
    const m = newMotion({x: s.x, y: s.y, z: s.z, yaw: s.yaw, pitch: 0, roll: 0, mode: s.mode, clip: "idle", speed: 0}, t0);
    const rejected: string[] = [];
    let frame = 0;
    for (const [secs, dx, dz] of legs) {
        for (let i = 0; i < 60 * secs; i++) {
            s = stepMover(s, {...NO_INPUT, dirX: dx, dirZ: dz, amount: dx || dz ? 1 : 0}, 1 / 60, ctx);
            frame++;
            onFrame?.(s);
            if (frame % 6) continue;
            const now = t0 + Math.round((frame / 60) * 1000);
            const v = validatePose(m, {seq: (m.last.seq + 1) & 0xffff, t: now, x: s.x, y: s.y, z: s.z, yaw: s.yaw, pitch: s.pitch, roll: s.roll, mode: s.mode, clip: s.clip, speed: s.speed, flags: 0}, now, ctx);
            if (v.kind === "reject") rejected.push(`${v.reason} at ${s.x.toFixed(2)},${s.y.toFixed(2)},${s.z.toFixed(2)}`);
        }
    }
    return {s, rejected};
}

function tankOf(id: (t: WaterTank) => boolean): WaterTank {
    const t = terrain.tanks!.tanks.find(id);
    assert.ok(t, "the tank is on the server's terrain");
    return t;
}

test("a goldfish drawn in a home's display tank starts in its water and swims in it, kept inside its glass", () => {
    const tank = tankOf((t) => /^house-.*:tank$/.test(t.id));
    const drawnY = tank.floor + 0.05;
    // Before: the cell there is a garden room's or a building's, dry.
    assert.equal(terrain.cell(tank.x, tank.z)!.depth, 0, "dry without the tank");
    const fit = startIn("goldfish", tank.x, drawnY, tank.z);
    assert.ok(fit && fit.mode === "swim", "it starts swimming");
    assert.ok(fit.y > tank.floor && fit.y < tank.top, "under the surface, over the gravel");
    assert.ok(cellAllows(abilitiesOf("goldfish"), factsOf("goldfish"), "swim", standingCell(terrain, tank.x, tank.z, "swim", fit.y).cell, fit.y, tank.floor).ok);
    const along = {x: Math.cos(tank.rot), z: Math.sin(tank.rot)};
    let outside = 0;
    const {s, rejected} = drive("goldfish", factsOf("goldfish"), {x: tank.x, y: fit.y, z: tank.z}, [[4, along.x, along.z], [4, -along.x, -along.z], [3, -along.z, along.x]], (st) => {
        if (!TankIndex.inside(tank, st.x, st.z)) outside++;
    });
    assert.deepEqual(rejected.slice(0, 5), [], `the server refused ${rejected.length} of its poses`);
    assert.equal(outside, 0, "never out of its glass");
    assert.equal(s.mode, "swim");
    assert.equal(terrain.tanks!.tankAt(s.x, s.z, s.y)?.id, tank.id);
});

test("a fish in the aquarium hall's reef tank swims in it, every pose accepted", () => {
    const tank = tankOf((t) => t.id === "aquarium-hall:reef");
    const enclosure = open.find((e) => terrain.penOf!(e) === terrain.cell(tank.x, tank.z)!.pen)!;
    const facts = factsOf("ocellaris-clownfish", {enclosure, pen: terrain.cell(tank.x, tank.z)!.pen});
    const fit = startIn("ocellaris-clownfish", tank.x, tank.floor + 0.1, tank.z);
    assert.ok(fit && fit.mode === "swim");
    const {s, rejected} = drive("ocellaris-clownfish", facts, {x: tank.x, y: fit.y, z: tank.z}, [[5, 1, 0], [5, 0, 1]]);
    assert.deepEqual(rejected.slice(0, 5), []);
    assert.equal(terrain.tanks!.tankAt(s.x, s.z, s.y)?.id, tank.id, "still in its tank");
});

test("no swimmer swims out of a tank or into one; a cat on the garden room's floor is on the floor", () => {
    const tank = tankOf((t) => /^house-.*:tank$/.test(t.id));
    const a = abilitiesOf("goldfish");
    const y = tank.floor + 0.15;
    const out = {x: tank.x + Math.cos(tank.rot) * (tank.hw + 0.6), z: tank.z + Math.sin(tank.rot) * (tank.hw + 0.6)};
    assert.ok(pathVerdict(a, factsOf("goldfish"), terrain, {x: tank.x, y, z: tank.z, mode: "swim"}, {...out, y, mode: "swim"}), "out through the glass: refused");
    assert.ok(pathVerdict(a, factsOf("goldfish"), terrain, {...out, y, mode: "swim"}, {x: tank.x, y, z: tank.z, mode: "swim"}), "in through the glass: refused");
    const room = terrain.indoors!.roomAt(tank.x, tank.z, tank.floor);
    if (room) {
        const cat = standingCell(terrain, tank.x, tank.z, "ground", room.floor).cell;
        assert.equal(cat?.tank, undefined, "on its feet: never in the tank");
    }
});

test("every swimmer the town draws in a tank starts there (the census's: home tanks and ponds, the hall)", async () => {
    const {placeTownAnimals} = await import("@/ark-scene/islands/town/placement");
    const {readFileSync, existsSync} = await import("node:fs");
    const file = "public/ark-local/census.json";
    if (!existsSync(file)) return;
    const town = (JSON.parse(readFileSync(file, "utf8")).animals as Array<{id: string; model_slug: string; island: string; area?: string | null}>).filter((x) => x.island === "town");
    // (The page's open set is its census's: the tanks for that set.)
    const placed = placeTownAnimals(town as never);
    const {townTanks} = await import("@/ark-control/water-tanks-town");
    const tanks = townTanks(enclosuresIn(town as never));
    let swimmers = 0;
    const missing: string[] = [];
    for (const [id, info] of Array.from(placed.town.entries())) {
        if (!info.tank) continue;
        const p = placed.places.get(id)!;
        const a = town.find((x) => x.id === id)!;
        if (!abilitiesOf(a.model_slug).gills) continue;
        swimmers++;
        if (!tanks.tankAt(p.x, p.z, p.ground)) missing.push(`${a.model_slug} ${info.tank.id}`);
    }
    assert.ok(swimmers > 100, `${swimmers} fish in tanks`);
    assert.deepEqual(missing.slice(0, 5), [], `${missing.length} fish drawn in a tank the server lacks`);
});
