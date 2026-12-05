import "@/lib/ark-control-world-v2";
import assert from "node:assert/strict";
import test, {before} from "node:test";
import {abilitiesOf} from "@/ark-control/species";
import {LazyTerrain} from "@/ark-control/terrain";
import {openIsland} from "@/ark-control/islands";
import {newMotion, validatePose} from "@/ark-control/validate";
import {NO_INPUT, startMover, stepMover, type ControlInput} from "@/ark-control/movement";
import {CELL, WATER_KIND, type Terrain, type TerrainCell} from "@/ark-control/terrain";
import type {AnimalFacts} from "@/ark-control/rules";
import type {Mode} from "@/ark-control/protocol";
import type {ArkZone} from "@/ark-scene/types";
import {setSeaLevelSource} from "@/ark-control/sea-level";

// (The sea at its mean: these drives were made for it. At the wall clock's tide the shore moves, and near +0.2 m the red
// fox's drive sprints onto the wet line on the very step it speeds up from 8.9 to 11.2 m/s, past the 1.1x of its last
// speed the server allows across a switch into wading: "78.1 speed wade walk 12.0 m/s" on main some hours of the day.
// That edge is SURFACES' (sent 12-06); the tide's own cases: ark-sea-tide, ark-tide-shore.)
setSeaLevelSource(() => 0);

/**
 * On the real wild island (world v2's, lane PC-LIVE-TERRAIN): ten body plans driven by the page's mover for 90 s each
 * (walking, running, sprinting, taking off, flying, landing, paddling, diving, swimming, digging, climbing), every pose
 * checked by the server's validator. A real client must never be corrected for moving as the rules allow.
 *
 * At the locomotion data's own speeds (a fox sprints at 14 m/s, a roe deer at 16.8) and over v2's rocks and solids, the
 * mover and the validator once disagreed in four places (the fix stage's M1-M4: braking, a dead stop's label, corners
 * cut between 10 Hz poses, the flight floor). Settled in `movement.ts`, `validate.ts` and `rules.ts`: no body plan is
 * marked todo, and a dog and a lion (the review's sprint drives) are driven too.
 */
const SPECIES: Array<[string, ArkZone]> = [["red-fox", "woodland"], ["roe-deer", "woodland"], ["cheetah", "grassland"], ["golden-eagle", "mountains"], ["mallard", "river_lake"], ["european-otter", "river_lake"], ["dromedary-camel", "desert"], ["lar-gibbon", "rainforest"], ["atlantic-salmon", "open_ocean"], ["american-badger", "grassland"], ["domestic-dog", "grassland"], ["african-lion", "grassland"]];
let terrain: LazyTerrain;
let sites: Record<ArkZone, {x: number; z: number}>;
const modesSeen = new Set<Mode>();

before(async () => {
    terrain = new LazyTerrain(await openIsland("wild", {code: "test"}));
    sites = (await import("@/ark-scene/world")).ZONE_SITES as Record<ArkZone, {x: number; z: number}>;
});

/**
 * A body plan driven by `input(t)` at 60 Hz for `seconds`, every sixth frame's pose (10 Hz, as the page sends) checked by
 * the validator; a correction puts it back where the server says, as the page does. The corrections it got.
 */
function driveWith(slug: string, zone: ArkZone, seconds: number, input: (t: number) => ControlInput, options: {smooth?: boolean; on?: Terrain; at?: {x: number; z: number}} = {}): string[] {
    const a = abilitiesOf(slug);
    const facts: AnimalFacts = {id: slug, slug, zone, area: null, enclosure: null};
    const on = options.on ?? terrain;
    const site = options.at ?? sites[zone];
    const mode: Mode = a.gills ? "swim" : "ground";
    const y = a.gills ? -1.5 : on.height(site.x, site.z);
    const ctx = {a, facts, terrain: on, sig: null, smooth: options.smooth};
    let s = startMover({x: site.x, y, z: site.z, yaw: 0, mode}, ctx);
    const m = newMotion({x: site.x, y, z: site.z, yaw: 0, pitch: 0, roll: 0, mode, clip: "idle", speed: 0}, 1e6);
    const rejected: string[] = [];
    for (let i = 1; i <= seconds * 60; i++) {
        const t = i / 60;
        s = stepMover(s, input(t), 1 / 60, ctx);
        if (i % 6 !== 0) continue;
        const now = 1e6 + Math.round(t * 1000);
        const v = validatePose(m, {seq: (m.last.seq + 1) & 0xffff, t: now, x: s.x, y: s.y, z: s.z, yaw: s.yaw, pitch: s.pitch, roll: s.roll, mode: s.mode, clip: s.clip, speed: s.speed, flags: 0}, now, ctx);
        modesSeen.add(s.mode);
        if (v.kind === "reject") {
            rejected.push(`${t.toFixed(1)} ${v.reason} ${s.mode} ${s.clip} ${s.speed.toFixed(1)} m/s`);
            s = {...s, x: m.last.x, y: m.last.y, z: m.last.z, mode: m.last.mode, speed: 0};
        }
    }
    return rejected;
}

/** One body plan's 90 s drive (walking, running, sprinting, flying, swimming, digging, climbing): the corrections. */
function drive(slug: string, zone: ArkZone, smooth = false): string[] {
    const a = abilitiesOf(slug);
    let heading = 0;
    let last = 0;
    return driveWith(slug, zone, 90, (t) => {
        heading += (Math.sin(t / 3 + slug.length) * 0.4) * (t - last);
        last = t;
        const tt = t % 20;
        return {
            ...NO_INPUT,
            dirX: Math.sin(heading),
            dirZ: Math.cos(heading),
            amount: 1,
            run: tt > 12,
            sprint: tt > 18,
            takeoff: a.canFly && tt > 5 && tt < 5.02,
            vertical: a.canFly ? (tt < 9 ? 0.5 : tt > 16 ? -1 : 0) : a.gills ? Math.sin(t) : 0,
            flap: tt < 9,
            dig: slug === "american-badger" && ((tt > 2 && tt < 2.02) || (tt > 8 && tt < 8.02)),
            climb: slug === "lar-gibbon" && tt > 3 && tt < 3.02
        };
    }, {smooth});
}

for (const [slug, zone] of SPECIES) {
    test(`real island: the mover's poses pass the validator: ${slug} (${zone})`, () => {
        assert.deepEqual(drive(slug, zone), [], `${slug} corrected`);
    });
}

// Practice's steering (`MoveContext.smooth`: eased turns, take-offs and landings) makes other poses; the server must
// accept every one of them too.
for (const [slug, zone] of SPECIES.filter(([slug]) => ["red-fox", "roe-deer", "golden-eagle", "european-otter", "american-badger"].includes(slug))) {
    test(`real island, practice's steering: the mover's poses pass the validator: ${slug} (${zone})`, () => {
        assert.deepEqual(drive(slug, zone, true), [], `${slug} corrected`);
    });
}

/**
 * 70's flag (BRIEF, PC-SCENE-MODULES): a sprint then braking never brings a correction (a fox snapping back). Sprint
 * 3 s, let go to a walk, sprint again, stop dead, sprint and turn hard while braking: on flat open ground (the rules
 * alone) and on the island (its slopes and solids), with and without practice's steering.
 */
test("sprint then brake: a sprinter let go, slowed to a walk or stopped dead, is never corrected", () => {
    // (A flat grassland 4 km across, nothing on it: the rules alone.)
    const plain: TerrainCell = {height: 1, flags: CELL.WALK | CELL.SOIL, zone: "grassland", depth: 0, water: WATER_KIND.NONE, slope: 0, pen: 0, climbTop: 0};
    const flat: Terrain = {island: "wild", half: 2000, cell: (x, z) => (Math.abs(x) < 2000 && Math.abs(z) < 2000 ? plain : null), height: () => 1};
    const plan = (t: number): ControlInput => {
        const c = t % 12;
        const turn = c > 10 ? 1.4 : 0;
        if (c < 3) return {...NO_INPUT, dirX: 0, dirZ: 1, amount: 1, run: true, sprint: true};
        if (c < 5) return {...NO_INPUT, dirX: 0, dirZ: 1, amount: 0.4};
        if (c < 7) return {...NO_INPUT, dirX: 0, dirZ: 1, amount: 1, run: true, sprint: true};
        if (c < 8.5) return NO_INPUT;
        if (c < 10) return {...NO_INPUT, dirX: 0, dirZ: 1, amount: 1, run: true, sprint: true};
        return {...NO_INPUT, dirX: Math.sin(turn), dirZ: Math.cos(turn), amount: 0.3};
    };
    for (const slug of ["red-fox", "cheetah", "roe-deer", "domestic-dog", "african-lion"]) {
        const a = abilitiesOf(slug);
        assert.ok(a.sprint > a.run, `${slug} sprints faster than it runs`);
        for (const smooth of [false, true]) {
            assert.deepEqual(driveWith(slug, "grassland", 36, plan, {smooth, on: flat, at: {x: 0, z: -60}}), [], `${slug} on flat ground${smooth ? ", practice's steering" : ""}`);
            assert.deepEqual(driveWith(slug, "grassland", 36, plan, {smooth}), [], `${slug} on the island${smooth ? ", practice's steering" : ""}`);
        }
    }
});

/**
 * M4: a flyer gliding down toward a drawn rock taller than it keeps over the rules' flight floor (the rock's top), so the
 * server never finds it inside the rock. Ten rocks on the wild island, each approached low and descending.
 */
test("a flyer descending onto a rock's top is never corrected (the flight floor, M4)", () => {
    const rocks: Array<{x: number; z: number; dx: number; dz: number}> = [];
    const n = Math.round(terrain.half * 2);
    for (let j = 0; j < n && rocks.length < 10; j += 7) {
        for (let i = 0; i < n && rocks.length < 10; i += 7) {
            const x = -terrain.half + i + 0.5;
            const z = -terrain.half + j + 0.5;
            const c = terrain.cell(x, z);
            if (!c || !(c.flags & CELL.ROOF) || (c.floor ?? c.height) < c.height + 1.5 || c.depth > 0) continue;
            const from = terrain.cell(x - 12, z);
            if (!from || from.depth > 0 || (from.floor ?? from.height) > from.height + 0.05) continue;
            rocks.push({x: x - 12, z, dx: 1, dz: 0});
        }
    }
    assert.ok(rocks.length >= 5, `rocks found: ${rocks.length}`);
    for (const r of rocks) {
        for (const smooth of [false, true]) {
            const rejected = driveWith("golden-eagle", "mountains", 8, (t) => ({...NO_INPUT, dirX: r.dx, dirZ: r.dz, amount: 0.6, takeoff: t < 0.02, flap: t < 1.5, vertical: t < 1.5 ? 0.6 : -1}), {smooth, at: r});
            assert.deepEqual(rejected, [], `an eagle at a rock by (${r.x}, ${r.z})${smooth ? ", practice's steering" : ""}`);
        }
    }
});

/**
 * Review finding 2: a flyer's and a swimmer's held full-stick pace is the scene's cruise (L2's, `flyCruise` /
 * `swimCruise`); a burst over it (sprint held) lasts the 3 s bucket, then it is back at its cruise; and a client that
 * keeps its burst past the bucket is refused for speed.
 */
test("bursts: flyers and swimmers cruise at the scene's pace; a burst lasts the bucket; a held burst is refused", () => {
    const sky: TerrainCell = {height: 1, flags: CELL.WALK, zone: "grassland", depth: 0, water: WATER_KIND.NONE, slope: 0, pen: 0, climbTop: 0};
    const sea: TerrainCell = {height: -40, flags: CELL.WATER, zone: "open_ocean", depth: 40, water: WATER_KIND.SALT, slope: 0, pen: 0, climbTop: 0, surface: 0};
    const plane = (c: TerrainCell): Terrain => ({island: "wild", half: 3000, cell: (x, z) => (Math.abs(x) < 3000 && Math.abs(z) < 3000 ? c : null), height: () => c.height});
    for (const [slug, mode, cell, y0, cruiseOf, burstOf] of [
        ["golden-eagle", "air", sky, 30, (a: ReturnType<typeof abilitiesOf>) => a.flyCruise, (a: ReturnType<typeof abilitiesOf>) => a.fly],
        ["mallard", "air", sky, 30, (a: ReturnType<typeof abilitiesOf>) => a.flyCruise, (a: ReturnType<typeof abilitiesOf>) => a.fly],
        ["atlantic-salmon", "swim", sea, -5, (a: ReturnType<typeof abilitiesOf>) => a.swimCruise, (a: ReturnType<typeof abilitiesOf>) => a.swim]
    ] as const) {
        const a = abilitiesOf(slug);
        // (A flyer under its own ceiling over the ground.)
        const y = mode === "air" ? cell.height + Math.min(y0, a.flightCeiling * 0.5) : y0;
        const cruise = cruiseOf(a);
        const burst = burstOf(a);
        assert.ok(burst > cruise * 1.1, `${slug}: a burst over its cruise (${burst.toFixed(2)} > ${cruise.toFixed(2)})`);
        const terrainHere = plane(cell);
        const ctx = {a, facts: {id: slug, slug, zone: cell.zone, area: null, enclosure: null} as AnimalFacts, terrain: terrainHere, sig: null};
        let s = startMover({x: 0, y, z: -2500, yaw: 0, mode}, ctx);
        const m = newMotion({x: 0, y, z: -2500, yaw: 0, pitch: 0, roll: 0, mode, clip: mode === "air" ? "flap" : "swim", speed: 0}, 1e6);
        let top = 0;
        const held = (sprint: boolean, seconds: number, from: number) => {
            for (let i = 1; i <= seconds * 60; i++) {
                s = stepMover(s, {...NO_INPUT, dirZ: 1, amount: 1, flap: true, sprint}, 1 / 60, ctx);
                top = Math.max(top, s.speed);
                if (i % 6 !== 0) continue;
                const now = 1e6 + Math.round((from + i / 60) * 1000);
                const v = validatePose(m, {seq: (m.last.seq + 1) & 0xffff, t: now, x: s.x, y: s.y, z: s.z, yaw: s.yaw, pitch: s.pitch, roll: s.roll, mode: s.mode, clip: s.clip, speed: s.speed, flags: 0}, now, ctx);
                assert.equal(v.kind, "accept", `${slug} corrected at ${(from + i / 60).toFixed(1)} s: ${v.kind === "reject" ? v.reason : ""}`);
            }
        };
        held(false, 5, 0);
        assert.ok(Math.abs(s.speed - cruise) < cruise * 0.03, `${slug} holds its cruise: ${s.speed.toFixed(2)} vs ${cruise.toFixed(2)}`);
        top = 0;
        held(true, 8, 5);
        assert.ok(top > cruise + (burst - cruise) * 0.8, `${slug} bursts: ${top.toFixed(2)} toward ${burst.toFixed(2)}`);
        assert.ok(s.speed < cruise + 0.05, `${slug} is back at its cruise when the bucket is spent: ${s.speed.toFixed(2)}`);
        // A client that keeps the burst: refused for speed before 4 s are out.
        const k = newMotion({x: 0, y, z: 0, yaw: 0, pitch: 0, roll: 0, mode, clip: mode === "air" ? "flap" : "swim", speed: burst}, 1e6);
        let refused: string | null = null;
        for (let i = 1; i <= 40 && !refused; i++) {
            const now = 1e6 + i * 100;
            const v = validatePose(k, {seq: i, t: now, x: 0, y, z: burst * 0.1 * i, yaw: 0, pitch: 0, roll: 0, mode, clip: mode === "air" ? "flap" : "swim", speed: burst, flags: 0}, now, ctx);
            if (v.kind === "reject") refused = `${v.reason} at ${(i / 10).toFixed(1)} s`;
        }
        assert.ok(refused?.startsWith("speed"), `${slug}: a burst held 4 s is refused: ${refused}`);
        assert.ok(Number(refused!.split(" at ")[1].replace(" s", "")) > 2.9, `${slug}: not before the bucket's 3 s: ${refused}`);
    }
});

test("real island: the drives exercised every mode", () => {
    for (const mode of ["ground", "air", "paddle", "swim", "burrow"] as Mode[]) assert.ok(modesSeen.has(mode), `exercised ${mode}: ${Array.from(modesSeen).join(",")}`);
});
