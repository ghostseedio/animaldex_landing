import {test} from "node:test";
import {seaLevelNow} from "@/ark-control/sea-level";
import assert from "node:assert/strict";
import {readFileSync, readdirSync} from "node:fs";
import {join} from "node:path";
import {flightInput, keysTilt, keysVertical, stickTilt, tiltInput, RUN_TILT, STICK_RADIUS_PX, type FlightHeld} from "@/ark-practice/input";
import {flightWord, PracticeRoom, practiceRefusal, type PracticeFrame} from "@/ark-practice/room";
import {CentredTerrain} from "@/ark-practice/terrain";
import {CELL, WATER_KIND} from "@/ark-control/terrain";
import type {ArkWorldSampler} from "@/ark-scene/world-sampler";
import {NO_INPUT, type ControlInput} from "@/ark-control/movement";
import {NO_LANDING_WATER} from "@/ark-control/perch-steer";
import {abilitiesOf} from "@/ark-control/species";
import {porpoiseLeap} from "@/ark-scene/locomotion/wing-swim";
import {GridTerrain} from "@/lib/ark-control-fixtures";
import {ColliderSet} from "@/ark-scene/collide/colliders";

const FOX = {id: "00000000-0000-4000-8000-0000000000f0", slug: "red-fox", zone: "grassland" as const, area: null};

function room(start = {x: -10, z: -30, yaw: 0}) {
    const lines: string[] = [];
    const r = new PracticeRoom({animal: FOX, start, terrain: new GridTerrain(), now: 0, log: (line) => lines.push(line)});
    return {r, lines};
}

/** Steps the room for `seconds` at 60 fps from `t0` (ms), with one input; the last frame and the clock after. */
function run(r: PracticeRoom, input: ControlInput, seconds: number, t0: number): {frame: PracticeFrame; t: number} {
    let t = t0;
    let frame: PracticeFrame | null = null;
    for (let i = 0; i < Math.round(seconds * 60); i++) {
        t += 1000 / 60;
        frame = r.step(input, 1 / 60, t);
    }
    return {frame: frame!, t};
}

test("practice input: the stick and the keys steer relative to the camera, walking until full tilt", () => {
    assert.deepEqual(stickTilt(0, -STICK_RADIUS_PX), {x: 0, y: 1}, "up on the screen is away from the camera");
    assert.deepEqual(stickTilt(0, -STICK_RADIUS_PX * 3), {x: 0, y: 1}, "clamped at full tilt");
    assert.equal(Math.hypot(stickTilt(30, 30).x, stickTilt(30, 30).y) <= 1, true);
    assert.deepEqual(keysTilt(new Set(["KeyW"])), {x: 0, y: 1});
    const diagonal = keysTilt(new Set(["KeyW", "KeyD"]));
    assert.ok(Math.abs(Math.hypot(diagonal.x, diagonal.y) - 1) < 1e-9);
    // Camera looking along +z (yaw 0): up goes +z; right goes −x (the scene's right-handed frame).
    const up = tiltInput({x: 0, y: 1}, 0, false);
    assert.ok(Math.abs(up.dirZ - 1) < 1e-9 && Math.abs(up.dirX) < 1e-9);
    const right = tiltInput({x: 1, y: 0}, 0, false);
    assert.ok(Math.abs(right.dirX + 1) < 1e-9);
    // Camera looking along +x (yaw π/2): up goes +x.
    const east = tiltInput({x: 0, y: 1}, Math.PI / 2, false);
    assert.ok(Math.abs(east.dirX - 1) < 1e-9 && Math.abs(east.dirZ) < 1e-9);
    assert.equal(tiltInput({x: 0, y: 0.05}, 0, false), NO_INPUT, "inside the dead zone: still");
    assert.equal(tiltInput({x: 0, y: 0.5}, 0, false).run, false);
    assert.equal(tiltInput({x: 0, y: RUN_TILT}, 0, false).run, true);
    assert.equal(tiltInput({x: 0, y: 0.5}, 0, true).run, true, "Shift or the Run button");
    assert.equal(keysVertical(new Set(["KeyE"])), 1, "up in the water");
    assert.equal(keysVertical(new Set(["KeyC"])), -1, "down");
    assert.equal(keysVertical(new Set(["KeyE", "KeyQ"])), 0);
});

test("practice room: walking and running move it over the real terrain rules, running faster and costing stamina", () => {
    const {r} = room();
    const walk = run(r, {...NO_INPUT, dirZ: 1, amount: 0.6}, 2, 0);
    assert.ok(walk.frame.z > -30 + 0.5, `walked forward: ${walk.frame.z}`);
    assert.ok(walk.frame.moving && walk.frame.grounded);
    const walkSpeed = walk.frame.speed;
    const sprint = run(r, {...NO_INPUT, dirZ: 1, amount: 1, run: true}, 2, walk.t);
    assert.ok(sprint.frame.speed > walkSpeed * 1.3, `ran faster: ${sprint.frame.speed} vs ${walkSpeed}`);
    assert.ok(sprint.frame.stamina < 1, "running costs stamina");
    assert.equal(sprint.frame.corrections, 0, "its own steps pass the pose check");
    const still = run(r, NO_INPUT, 1, sprint.t);
    assert.equal(still.frame.moving, false);
});

test("practice room: a wall stops it as the server's movement would", () => {
    const {r} = room({x: -3, z: 0, yaw: Math.PI / 2});
    const pushed = run(r, {...NO_INPUT, dirX: 1, amount: 1, run: true}, 3, 0);
    assert.ok(pushed.frame.x < 0, `held west of the wall at x = 0: ${pushed.frame.x}`);
});

// (The fixed Share / Show food / Back off behaviour test was removed with BEHAVIOUR_CLIPS: decision 550, buttons come
// from each species' own data.)

test("practice room: land animals and swimmers can be steered", () => {
    assert.equal(practiceRefusal("red-fox"), null);
    assert.equal(practiceRefusal("atlantic-salmon"), null);
    assert.equal(practiceRefusal("european-otter"), null);
});

const SALMON = {id: "00000000-0000-4000-8000-0000000000a1", slug: "atlantic-salmon", zone: "open_ocean" as const, area: null};
const OTTER = {id: "00000000-0000-4000-8000-0000000000a2", slug: "european-otter", zone: "river_lake" as const, area: null};

test("practice in the water: a fish swims under the surface, dives and rises, and turns back at the shore", () => {
    const t = new GridTerrain();
    const r = new PracticeRoom({animal: SALMON, start: {x: 40, z: 0, yaw: -Math.PI / 2}, terrain: t, now: 0});
    const first = r.step(NO_INPUT, 1 / 60, 16);
    assert.equal(first.mode, "swim", "starts swimming in the sea (5 m deep here)");
    assert.ok(first.y < 0 && first.y > t.height(40, 0), `under the surface, over the bed: ${first.y}`);
    const deeper = run(r, {...NO_INPUT, vertical: -1}, 1.5, 16);
    assert.ok(deeper.frame.y < first.y - 0.3, `dives at depth: ${deeper.frame.y} from ${first.y}`);
    const up = run(r, {...NO_INPUT, vertical: 1}, 1.5, deeper.t);
    assert.ok(up.frame.y > deeper.frame.y, "rises again");
    // Toward the shore (−x) for long enough to reach it: it never leaves the water.
    const shore = run(r, {...NO_INPUT, dirX: -1, amount: 1}, 12, up.t);
    assert.equal(shore.frame.mode, "swim");
    assert.ok(t.cell(shore.frame.x, shore.frame.z)!.depth > 0, `still in the water at x ${shore.frame.x}`);
    assert.ok(shore.frame.x < 36, `it swam toward the shore: ${shore.frame.x}`);
    assert.equal(shore.frame.grounded, false);
    // Not where a fish can be: refused at the start.
    assert.throws(() => new PracticeRoom({animal: SALMON, start: {x: -10, z: -30, yaw: 0}, terrain: t, now: 0}));
});

test("practice in the water: an otter paddles at the surface and comes up onto its feet in the shallows (amphibious)", () => {
    // (A gentle shore: the sea shelves 0.15 m a metre from x 30, so its first metre is 7.5 cm deep, within the otter's
    // drawn wading depth (9.5 cm since 358cca44, lane SURFACES: the scene's, no longer 34 cm). On the fixture's own 0.5 m a
    // metre the shallowest metre is 25 cm, and an otter rightly stays afloat at the bank's foot.)
    class Shore extends GridTerrain {
        ground(x: number, z: number): number {
            return x > 30 && x <= 40 ? -(x - 30) * 0.15 : super.ground(x, z);
        }
    }
    const t = new Shore();
    const r = new PracticeRoom({animal: OTTER, start: {x: 34, z: 0, yaw: -Math.PI / 2}, terrain: t, now: 0});
    assert.equal(r.step(NO_INPUT, 1 / 60, 16).mode, "paddle", "afloat on the sea");
    const out = run(r, {...NO_INPUT, dirX: -1, amount: 0.7}, 10, 16);
    // (The fixture's bank is a 0.5 m step at x 30, too steep for it: it stands in the shallows at its foot.)
    assert.ok(out.frame.x < 30.5, `up into the shallows: ${out.frame.x}`);
    assert.equal(out.frame.mode, "wade", "on its feet on the bed, out of the swim");
    assert.equal(out.frame.grounded, true);
});

const ADELIE = {id: "00000000-0000-4000-8000-0000000000b1", slug: "adelie-penguin", zone: "polar" as const, area: null};

test("practice in the water: a penguin walks in, dives, swims fast under water, porpoises at the surface and walks out up a beach (owner 2026-12-01)", () => {
    // Its swimming from its data (`locomotion/wing-swim.json`): measured cruise, a burst, its deepest dive, its leap.
    const adelie = abilitiesOf("adelie-penguin");
    assert.equal(adelie.swimCruise, 2.0, "Sato 2007: Adelie cruise 2.0 m/s");
    assert.ok(Math.abs(adelie.swim - 2.8) < 1e-9, "Yoda 1999: porpoising Adelies at 2.8 m/s");
    assert.ok(adelie.porpoise && Math.abs((adelie.porpoise.angle * 180) / Math.PI - 32) < 1e-9, "Hui 1987: leaps at 32 deg");
    assert.equal(abilitiesOf("emperor-penguin").diveDepth, 564, "Wienecke 2007");
    assert.equal(abilitiesOf("king-penguin").porpoise, null, "not seen porpoising in the cited studies: no leap");
    assert.equal(abilitiesOf("atlantic-salmon").porpoise, null);
    // (A beach: the fixture's land shelving 0.1 m a metre from x 25 down to the sea at x 30.)
    class Beach extends GridTerrain {
        ground(x: number, z: number): number {
            return x > 25 && x <= 30 ? 0.5 - (x - 25) * 0.1 : super.ground(x, z);
        }
    }
    const t = new Beach();
    const r = new PracticeRoom({animal: ADELIE, start: {x: 28, z: 25, yaw: Math.PI / 2}, terrain: t, now: 0});
    let clock = 0;
    const frames: PracticeFrame[] = [];
    const go = (input: ControlInput, seconds: number) => {
        for (let i = 0; i < Math.round(seconds * 60); i++) frames.push(r.step(input, 1 / 60, (clock += 1000 / 60)));
        return frames[frames.length - 1];
    };
    assert.equal(go({...NO_INPUT, dirX: 1, amount: 0.6}, 0.5).mode, "ground", "walks on land");
    const afloat = go({...NO_INPUT, dirX: 1, amount: 0.6}, 16);
    assert.equal(afloat.mode, "paddle", `in the sea, on top: x ${afloat.x}`);
    const dived = go({...NO_INPUT, dirX: 1, amount: 0.6, vertical: -1}, 2);
    assert.equal(dived.mode, "swim");
    assert.ok(dived.y < -1.5, `dives (Q/C): ${dived.y}`);
    const fast = go({...NO_INPUT, dirZ: -1, amount: 1}, 2);
    assert.ok(fast.speed > adelie.walk * 3, `fast under water: ${fast.speed} against its walk ${adelie.walk}`);
    assert.ok(fast.speed >= adelie.swimCruise, "at least its cruise");
    go({...NO_INPUT, dirZ: -1, amount: 1, vertical: 1}, 3);
    // Hurrying just under the surface (Run): it leaps clear now and then, its rig's own porpoise clip, and back in.
    const from = frames.length;
    go({...NO_INPUT, dirZ: -1, amount: 1, run: true}, 12);
    const run = frames.slice(from);
    const leaps = run.filter((f, i) => f.clip === "leap" && run[i - 1]?.clip !== "leap");
    assert.ok(leaps.length >= 1, "porpoises");
    const airborne = run.filter((f) => f.clip === "leap");
    // (The sea's surface is the tide's now, `sea-level.ts`.)
    const sea = seaLevelNow();
    assert.ok(airborne.some((f) => f.y > sea + 0.03), `clear of the surface (${sea.toFixed(2)}): ${Math.max(...airborne.map((f) => f.y))}`);
    assert.ok(airborne.every((f) => f.mode === "swim" && f.clips?.[0] === "porpoise"));
    const travelled = Math.abs(run[run.length - 1].z - run[0].z);
    const leapLength = porpoiseLeap(run[run.length - 1].speed).length;
    assert.ok(leaps.length * leapLength <= travelled * 0.1, `leaps a small share of the way (3.8%, Yoda 1999): ${leaps.length} in ${travelled} m`);
    assert.ok(run.some((f) => f.mode === "swim" && f.clip === "swim" && f.y < 0), "back under");
    // Out onto the beach.
    const out = go({...NO_INPUT, dirX: -1, amount: 1}, 9);
    assert.equal(out.mode, "ground", `walked out: x ${out.x}, ${out.mode}`);
    assert.ok(out.x < 30);
    assert.equal(out.corrections, 0, "every step passes the pose check");
});

test("practice on the town island: its terrain is in the world frame round the town's centre", () => {
    const centre = {x: 700, z: -300};
    // A flat town at height 1 with a canal 2 m deep along its centre line (x within 3 m of the centre).
    const canal = (x: number) => Math.abs(x - centre.x) < 3;
    const sampler: ArkWorldSampler = {
        version: "test-town",
        heightAt: (x) => (canal(x) ? -2 : 1),
        isWater: (x) => canal(x),
        slope: () => 0,
        zoneAt: (x) => (canal(x) ? "river_lake" : "farm_garden"),
        attachPoints: () => [],
        blocked: () => false
    };
    const t = new CentredTerrain("town", 50, sampler, centre);
    assert.equal(t.cell(0, 0), null, "the wild island's middle is outside the town's square");
    assert.ok(t.cell(centre.x + 20, centre.z)!.flags & CELL.WALK);
    assert.equal(t.cell(centre.x + 0.5, centre.z)!.depth, 2);
    assert.equal(t.height(centre.x + 20, centre.z + 5), 1);
    const fox = new PracticeRoom({animal: FOX, start: {x: centre.x + 20, z: centre.z, yaw: 0}, terrain: t, now: 0});
    const walk = run(fox, {...NO_INPUT, dirZ: 1, amount: 0.6}, 2, 0);
    assert.ok(walk.frame.z > centre.z + 0.5 && walk.frame.grounded && walk.frame.y === 1, `walked the town: ${walk.frame.z} at ${walk.frame.y}`);
    const salmon = new PracticeRoom({animal: SALMON, start: {x: centre.x, z: centre.z, yaw: 0}, terrain: t, now: 0});
    assert.equal(salmon.step(NO_INPUT, 1 / 60, 16).mode, "swim", "swims in the town's canal");
});

test("practice on the town: the town's own pens, read round its centre; a farm horse walks its farm, never 'another pen' (owner 2026-12-01)", async () => {
    const {townWorldSampler} = await import("@/ark-scene/islands/town/sampler");
    const {townColliderSet} = await import("@/ark-scene/islands/town/colliders");
    const {launchEnclosures, zooLayout} = await import("@/ark-scene/islands/town/areas");
    const {townPlan} = await import("@/ark-scene/islands/town/plan");
    const {islandSource} = await import("@/ark-control/islands");
    const {penKind} = await import("@/ark-control/terrain");
    // The scene's town across the strait (its sampler in the world frame), and the core's pens in the town's own frame.
    const centre = {x: 620, z: -380};
    const open = launchEnclosures().sort();
    const colliders = townColliderSet(open, centre);
    const sampler = townWorldSampler(open, centre, colliders);
    const source = await islandSource("town", sampler, {open});
    const withPens = new CentredTerrain("town", sampler.half ?? 300, sampler, centre, {penAt: source.penAt, pens: source.pens});
    const bare = new CentredTerrain("town", sampler.half ?? 300, sampler, centre);
    const plan = townPlan();
    const f = plan.farms[0];
    const at = {x: f.paddock.x + centre.x, z: f.paddock.z + centre.z, yaw: 0};
    const pen = source.penAt(f.paddock.x, f.paddock.z);
    assert.equal(penKind(pen), "farm");
    assert.equal(withPens.penAt(at.x, at.z), pen, "read round the town's centre");
    assert.equal(withPens.cell(at.x, at.z)!.pen, pen);
    assert.equal(bare.cell(at.x, at.z)!.pen, 0, "(before: no pens at all)");
    const horse = (terrain: CentredTerrain) => {
        const lines: string[] = [];
        const r = new PracticeRoom({animal: {id: "t-farm-horse", slug: "domestic-horse", zone: "farm_garden", area: "farm", enclosure: null}, start: at, terrain, now: 0, colliders: sampler.colliders ?? null});
        let best = 0;
        let pens = 0;
        let refusedPen = 0;
        for (const [dirX, dirZ] of [[0, 1], [-1, 0], [0, -1], [1, 0]]) {
            const r2 = new PracticeRoom({animal: {id: "t-farm-horse", slug: "domestic-horse", zone: "farm_garden", area: "farm", enclosure: null}, start: at, terrain, now: 0, colliders: sampler.colliders ?? null, log: (l) => lines.push(l)});
            const {frame} = run(r2, {...NO_INPUT, dirX, dirZ, amount: 1}, 2, 0);
            best = Math.max(best, Math.hypot(frame.x - at.x, frame.z - at.z));
            if (terrain.penAt(frame.x, frame.z) !== pen) pens++;
            if (frame.notice === "pen") refusedPen++;
        }
        return {r, best, left: pens, refusedPen, enclosureRefusals: lines.filter((l) => l.includes("refused (enclosure)")).length};
    };
    // (Before: no pens and nothing bound, as main had it: `__arkPracticePenBefore`.)
    (globalThis as {__arkPracticePenBefore?: boolean}).__arkPracticePenBefore = true;
    const before = horse(bare);
    (globalThis as {__arkPracticePenBefore?: boolean}).__arkPracticePenBefore = false;
    assert.ok(before.best < 1 && before.enclosureRefusals > 0, `before: held where it stood, every step "another pen" (${JSON.stringify({best: before.best, refusals: before.enclosureRefusals})})`);
    const after = horse(withPens);
    assert.equal(after.r.facts.pen, pen, "bound to its farm");
    assert.ok(after.best > 3, `it walks its farm (${after.best.toFixed(2)} m)`);
    assert.equal(after.enclosureRefusals, 0, "never 'another pen' inside its own");
    assert.equal(after.left, 0, "and ends every way inside its farm");
    // A zoo horse in the children's farm: bound to its plot (its stored key), it walks it.
    const e = zooLayout(open, plan).enclosures.find((x) => x.type === "childrens_farm") ?? zooLayout(open, plan).enclosures.find((x) => x.type === "hoofstock_paddocks")!;
    const mid = {x: e.mask.reduce((s, p) => s + p.x, 0) / e.mask.length + centre.x, z: e.mask.reduce((s, p) => s + p.z, 0) / e.mask.length + centre.z, yaw: 0};
    const zoo = new PracticeRoom({animal: {id: "t-zoo-horse", slug: "domestic-horse", zone: "farm_garden", area: "zoo", enclosure: e.id}, start: mid, terrain: withPens, now: 0, colliders: sampler.colliders ?? null});
    assert.equal(zoo.facts.enclosure, e.id);
    assert.equal(zoo.facts.pen, withPens.penOf(e.id));
    let moved = 0;
    for (const [dirX, dirZ] of [[0, 1], [-1, 0], [0, -1], [1, 0]]) {
        const r = new PracticeRoom({animal: {id: "t-zoo-horse", slug: "domestic-horse", zone: "farm_garden", area: "zoo", enclosure: e.id}, start: mid, terrain: withPens, now: 0, colliders: sampler.colliders ?? null});
        const {frame} = run(r, {...NO_INPUT, dirX, dirZ, amount: 1}, 2, 0);
        moved = Math.max(moved, Math.hypot(frame.x - mid.x, frame.z - mid.z));
        assert.equal(withPens.penAt(frame.x, frame.z), zoo.facts.pen, "inside its plot");
    }
    assert.ok(moved > 2, `the zoo horse walks its paddock (${moved.toFixed(2)} m)`);
});

test("practice on the town: the Sambar Deer kept at farmstead-1, drawn by its barn and the paddock's back rail, is never in 'another pen' (owner 2026-12-02)", async () => {
    const {townWorldSampler} = await import("@/ark-scene/islands/town/sampler");
    const {townColliderSet} = await import("@/ark-scene/islands/town/colliders");
    const {launchEnclosures} = await import("@/ark-scene/islands/town/areas");
    const {townPlan} = await import("@/ark-scene/islands/town/plan");
    const {local} = await import("@/ark-scene/islands/town/geom");
    const {islandSource} = await import("@/ark-control/islands");
    const centre = {x: 620, z: -380};
    const open = launchEnclosures().sort();
    const sampler = townWorldSampler(open, centre, townColliderSet(open, centre));
    const source = await islandSource("town", sampler, {open});
    const withPens = new CentredTerrain("town", sampler.half ?? 300, sampler, centre, {penAt: source.penAt, pens: source.pens});
    const bare = new CentredTerrain("town", sampler.half ?? 300, sampler, centre);
    // (The owner's deer, `container` farmstead-1, area farm: placed in its paddock 1.5 m inside the back rail, 1 m off the
    // barn's east wall, round bales behind the rail, the stable to the east.)
    const farm = townPlan().farms.find((f) => f.id === "farmstead-1")!;
    const p = local(farm.at, -3.4, -5.8);
    const at = {x: p.x + centre.x, z: p.z + centre.z, yaw: 0};
    const pen = source.penAt(farm.at.x, farm.at.z);
    const deer = {id: "d40964f2-51e3-4488-81ac-f77e44bd1c6d", slug: "sambar-deer", zone: "woodland" as const, area: "farm" as const, enclosure: null};
    const sweep = (terrain: CentredTerrain) => {
        let pens = 0;
        let best = 0;
        for (let k = 0; k < 8; k++) {
            const r = new PracticeRoom({animal: deer, start: at, terrain, now: 0, colliders: sampler.colliders ?? null});
            if (terrain === withPens) assert.equal(r.facts.pen, pen, "bound to its own farm");
            let t = 0;
            for (let i = 0; i < 240; i++) {
                t += 1000 / 60;
                const f = r.step({...NO_INPUT, dirX: Math.sin((k * Math.PI) / 4), dirZ: Math.cos((k * Math.PI) / 4), amount: 1, jump: i === 60}, 1 / 60, t);
                if (f.notice === "pen") pens++;
                best = Math.max(best, Math.hypot(f.x - at.x, f.z - at.z));
                if (terrain === withPens) assert.equal(withPens.penAt(f.x, f.z), pen, "it never leaves its farm");
            }
        }
        return {pens, best};
    };
    // (Before PRACTICE-PEN, as the lanes' dev servers forked before it still steer: no pens, nothing bound, frozen.)
    (globalThis as {__arkPracticePenBefore?: boolean}).__arkPracticePenBefore = true;
    const before = sweep(bare);
    (globalThis as {__arkPracticePenBefore?: boolean}).__arkPracticePenBefore = false;
    assert.ok(before.pens > 0 && before.best < 1, `before: "another pen" every way (${JSON.stringify(before)})`);
    const after = sweep(withPens);
    assert.equal(after.pens, 0, "never 'another pen' on its own farm");
    assert.ok(after.best > 3, `it walks its paddock (${after.best.toFixed(2)} m)`);
});

test("practice sends nothing: no network or storage calls in its code, and the page loads it lazily only", () => {
    const dir = join(process.cwd(), "src/ark-practice");
    for (const file of readdirSync(dir)) {
        const source = readFileSync(join(dir, file), "utf8");
        for (const banned of ["fetch(", "WebSocket", "XMLHttpRequest", "sendBeacon", "supabase", "localStorage", "indexedDB"]) assert.equal(source.includes(banned), false, `${file} uses ${banned}`);
    }
    const view = readFileSync(join(process.cwd(), "src/app/[locale]/(composited)/ark/ark-view.tsx"), "utf8");
    assert.equal(/^import [^;]*@\/ark-practice/m.test(view), false, "no static import of practice in the page");
    assert.ok(view.includes('import("@/ark-practice/practice-host")'), "a dynamic import, after the server's yes");
    // (The host is small, /ark's first-JS budget; the panel's 2 MB comes on a tap, or at once for an allowed reader.)
    const host = readFileSync(join(dir, "practice-host.tsx"), "utf8");
    assert.equal(/^import [^;]*practice-panel/m.test(host), false, "no static import of the panel in the host");
    assert.ok(host.includes('import("./practice-panel")'));
    const route = readFileSync(join(process.cwd(), "src/app/api/ark/practice/route.ts"), "utf8");
    // (SURFACES resume15: and the public Try-steering switch, `trial`, the same for every reader: nothing else.)
    assert.equal((route.match(/NextResponse\.json\(\{practice, trial\}/g) ?? []).length, (route.match(/NextResponse\.json\(/g) ?? []).length, "every answer is {practice, trial} only");
    assert.ok(route.includes('"Cache-Control": "private, no-store"'));
});

test("practice chooser: every one of the reader's animals is listed, steerable first and nearest first, the rest with a reason", async () => {
    const {practiceChoices} = await import("@/ark-practice/practice-panel");
    const a = (id: string, slug: string, name: string) => ({id, model_slug: slug, name, mine: true}) as unknown as import("@/ark-scene/types").ArkAnimal;
    const animals = [a("1", "red-fox", "Far fox"), a("2", "red-fox", "Near fox"), a("3", "atlantic-salmon", "Salmon"), a("4", "domestic-cat", "Town cat"), a("5", "plains-zebra", "Herd zebra"), a("6", "red-fox", "Busy fox")];
    const roster = [
        {id: "1", drawn: true, town: false, busy: false, distance: 80},
        {id: "2", drawn: true, town: false, busy: false, distance: 12},
        {id: "3", drawn: true, town: false, busy: false, distance: 5},
        {id: "4", drawn: true, town: true, busy: false, distance: 3},
        {id: "5", drawn: false, town: false, busy: false, distance: null},
        {id: "6", drawn: true, town: false, busy: true, distance: 1}
    ];
    const rows = practiceChoices(animals, roster, [{id: "7", name: null}]);
    assert.deepEqual(rows.map((r) => r.name).slice(0, 4), ["Town cat", "Salmon", "Near fox", "Far fox"]);
    const why = Object.fromEntries(rows.map((r) => [r.name, r.reason]));
    assert.equal(why["Salmon"], null, "a swimmer: steerable");
    assert.equal(why["Town cat"], null, "the town island: steerable");
    assert.equal(why["Herd zebra"], "Not on screen: move closer");
    assert.equal(why["Busy fox"], "Busy in a scene: try again soon");
    assert.equal(why["One of yours"], "Recovering");
    assert.equal(rows.length, 7, "all of them, none dropped");
    assert.equal(rows.find((r) => r.name === "Herd zebra")!.fly, true, "a tap flies to one off screen");
    // No roster yet (the scene not up): listed, none steerable.
    assert.ok(practiceChoices(animals, null, []).every((r) => r.reason === "Not on screen: move closer"));
});

test("practice Nearby: drawn animals that aren't the reader's (swimmers too), at most twelve, nearest first", async () => {
    const {practiceNearbyChoices, NEARBY_MOST} = await import("@/ark-practice/practice-panel");
    const a = (id: string, slug: string, mine = false) => ({id, model_slug: slug, name: `${slug} ${id}`, mine}) as unknown as import("@/ark-scene/types").ArkAnimal;
    const all = [a("m", "red-fox", true), a("s", "atlantic-salmon"), ...Array.from({length: 20}, (_, i) => a(`z${i}`, "plains-zebra"))];
    const nearby = all.map((x, i) => ({id: x.id, drawn: true, town: false, busy: i === 5, distance: 100 - i}));
    const rows = practiceNearbyChoices(all, nearby);
    assert.equal(rows.length, NEARBY_MOST);
    assert.ok(rows.every((r) => !r.id.startsWith("m")), "not the reader's");
    assert.ok(practiceNearbyChoices(all.slice(0, 3), nearby).some((r) => r.id === "s"), "a swimmer is listed");
    assert.equal(rows[0].reason, null);
    assert.ok(rows.slice(0, -1).every((r, i) => r.reason !== null || rows[i + 1].reason !== null || (r.distance ?? 0) <= (rows[i + 1].distance ?? 0)), "steerable nearest first");
});

test("SURFACES resume15: Try steering's first animal: a drawn walker near the camera first; else one of the Ark's fastest on the wild island; never a fish, a bird, an urchin, the reader's own", async () => {
    const {trialStarter, TRIAL_PICK_FROM} = await import("@/ark-practice/practice-panel");
    const a = (id: string, slug: string, extra: Record<string, unknown> = {}) => ({id, model_slug: slug, name: slug, mine: false, ...extra}) as unknown as import("@/ark-scene/types").ArkAnimal;
    const all = [a("salmon", "atlantic-salmon"), a("gull", "herring-gull"), a("urchin", "long-spined-sea-urchin"), a("mine", "cheetah", {mine: true}), a("snail", "giant-african-land-snail"), a("fox", "red-fox"), a("zebra", "plains-zebra"), a("cheetah", "cheetah"), a("zoo", "ostrich", {island: "town"})];
    const state = (id: string, distance: number, busy = false) => ({id, drawn: true, town: false, busy, distance});
    // Near the camera: the drawn walker (the fox), never the salmon, the gull or the urchin before it.
    assert.deepEqual(trialStarter(all, [state("salmon", 5), state("gull", 6), state("urchin", 7), state("fox", 30)]), {animal: all[5], near: true});
    // A busy one is passed over.
    assert.equal(trialStarter(all, [state("fox", 3, true), state("zebra", 40)])?.animal.id, "zebra");
    // None near: one of the fastest on the wild island (the camera flies to it), never the reader's own nor the town's.
    const far = new Set(Array.from({length: TRIAL_PICK_FROM}, (_, i) => trialStarter(all, [state("salmon", 5)], i)!).map((p) => `${p.animal.id}:${p.near}`));
    assert.ok(far.has("cheetah:false"), Array.from(far).join(" "));
    for (const p of Array.from(far)) assert.ok(/^(cheetah|zebra|fox):false$/.test(p), p);
    assert.equal(trialStarter([a("salmon", "atlantic-salmon"), a("snail", "giant-african-land-snail")], null), null, "none fit: the chooser");
    assert.equal(trialStarter([a("zoo", "ostrich", {island: "town"})], null)?.animal.id, "zoo", "only the town's: the town's");
});

test("practice in the air: a hooded vulture takes off (F), climbs (Space), glides, and lands (F) where it can", () => {
    const VULTURE = {id: "00000000-0000-4000-8000-0000000000b1", slug: "hooded-vulture", zone: "grassland" as const, area: null};
    const r = new PracticeRoom({animal: VULTURE, start: {x: -10, z: -30, yaw: 0}, terrain: new GridTerrain(), now: 0});
    let landing = false;
    let mode = "ground";
    let t = 0;
    const fly = (held: Partial<FlightHeld>, moved: ControlInput, seconds: number) => {
        let f: PracticeFrame | null = null;
        for (let i = 0; i < Math.round(seconds * 60); i++) {
            t += 1000 / 60;
            const out = flightInput(moved, mode, {flyPressed: false, up: false, down: false, dive: false, ...held}, landing);
            landing = out.landing;
            f = r.step(out.input, 1 / 60, t);
            mode = f.mode;
            held = {...held, flyPressed: false};
        }
        return f!;
    };
    const ahead = {...NO_INPUT, dirZ: 1, amount: 0.8};
    let f = fly({flyPressed: true}, NO_INPUT, 1);
    assert.equal(f.mode, "air", "F takes off");
    assert.equal(f.aloft, true);
    const y0 = f.y;
    f = fly({up: true}, ahead, 3);
    assert.ok(f.y > y0 + 3, `Space climbs: ${y0.toFixed(1)} → ${f.y.toFixed(1)} m`);
    assert.equal(f.flight, "Flying");
    const high = f.y;
    f = fly({}, ahead, 2);
    assert.ok(f.y < high && f.y > high - 3, `let go, it glides down slowly: ${high.toFixed(1)} → ${f.y.toFixed(1)} m (${f.mode}, vy ${f.clip})`);
    assert.ok(f.flight === "Soaring" || f.flight === "Gliding", `the HUD says ${f.flight}`);
    assert.equal(f.grounded, false, "drawn at its own height in the air");
    f = fly({flyPressed: true}, NO_INPUT, 1 / 60);
    // (A landing glides down at most 2.5 m/s, f97d8b68; at its locomotion pace Space took it ~25 m up in 3 s.)
    const from = f.y;
    f = fly({}, NO_INPUT, Math.ceil(from / 2.5) + 3);
    assert.equal(f.mode, "ground", "F again: it comes down and lands");
    assert.equal(f.flight, null);
    assert.equal(f.corrections, 0, "every pose passed the server's check");
});

test("practice in the air: a bird drawn on a perch or in flight starts there; a walker never does", () => {
    const VULTURE = {id: "00000000-0000-4000-8000-0000000000b1", slug: "hooded-vulture", zone: "grassland" as const, area: null};
    const perched = new PracticeRoom({animal: VULTURE, start: {x: -10, z: -30, yaw: 0, y: 6}, terrain: new GridTerrain(), now: 0});
    const f = perched.step(NO_INPUT, 1 / 60, 16);
    assert.equal(f.mode, "air");
    assert.ok(Math.abs(f.y - 6) < 0.2, `from where it is drawn: ${f.y.toFixed(2)}`);
    const fox = new PracticeRoom({animal: FOX, start: {x: -10, z: -30, yaw: 0, y: 6}, terrain: new GridTerrain(), now: 0});
    assert.equal(fox.step(NO_INPUT, 1 / 60, 16).mode, "ground");
    assert.equal(practiceRefusal("hooded-vulture"), null, "flyers can be steered");
    assert.equal(flightWord("bank_l", "Soaring"), "Soaring", "a bank keeps the word");
});

test("practice room: a steered animal stops at a drawn rock and slides along a pool's wall, never through (owner 2026-12-01)", async () => {
    const {ColliderSet} = await import("@/ark-scene/collide/colliders");
    // A boulder 3 m ahead of the fox (a circle, 1 m round) and a pool's wall across its way further on, at an angle.
    const rock = {kind: "rock" as const, id: "rock:test", y0: -1, y1: 1.2, cx: -10, cz: -27, reach: 1, gap: 0, shape: "circle" as const, r: 1};
    const wall = {kind: "pond" as const, id: "pond:test", y0: -1, y1: 0.8, cx: -6, cz: -20, reach: 6, gap: 0, shape: "segment" as const, ax: -12, az: -22, bx: 0, bz: -18, r: 0.15};
    const colliders = new ColliderSet([rock, wall], "test");
    const r = new PracticeRoom({animal: FOX, start: {x: -10, z: -30, yaw: 0}, terrain: new GridTerrain(), now: 0, colliders});
    const straight = run(r, {...NO_INPUT, dirZ: 1, amount: 1}, 4, 0);
    assert.ok(Math.hypot(straight.frame.x - rock.cx, straight.frame.z - rock.cz) >= rock.r, "not inside the rock");
    assert.ok(straight.frame.z < -27, "held on the near side of the rock (slid round it at most)");
    // Round the rock (step sideways), then on to the wall: it ends on the near side of the wall, having moved along it.
    const aside = run(r, {...NO_INPUT, dirX: 1, amount: 1}, 1.5, straight.t);
    const on = run(r, {...NO_INPUT, dirZ: 1, amount: 1}, 6, aside.t);
    const side = (x: number, z: number) => Math.sign((wall.bx - wall.ax) * (z - wall.az) - (wall.bz - wall.az) * (x - wall.ax));
    assert.equal(side(on.frame.x, on.frame.z), side(-10, -30), "still on its own side of the wall");
    assert.ok(colliders.blocked(on.frame.x, on.frame.z, 0.05) === false, "not inside the wall");
    // Without the colliders (as before): straight through.
    const loose = new PracticeRoom({animal: FOX, start: {x: -10, z: -30, yaw: 0}, terrain: new GridTerrain(), now: 0});
    const free = run(loose, {...NO_INPUT, dirZ: 1, amount: 1}, 4, 0).frame;
    assert.ok(Math.hypot(free.x - rock.cx, free.z - rock.cz) < rock.r || free.z > straight.frame.z + 0.5, "the old way went into or past the rock");
});

test("practice room: an animal trapped where it may not stand steps out when pushed on (owner 2026-12-01, the pine marten)", () => {
    // Inside the fixture's wall (cells x 0-1, z -10..10, blocked): every step from there was refused; turning still worked.
    const lines: string[] = [];
    const r = new PracticeRoom({animal: FOX, start: {x: 0.5, z: 0, yaw: -Math.PI / 2}, terrain: new GridTerrain(), now: 0, log: (line) => lines.push(line)});
    const out = run(r, {...NO_INPUT, dirX: -1, amount: 1}, 3, 0).frame;
    assert.ok(out.x < 0, `walked out of the wall (x ${out.x.toFixed(2)})`);
    // (Out of a blocked cell its own steps now take it, `rules.ts` leavesBlocked; the guard is there for what is left.)
    // Pushing into the wall from outside stays refused: the guard only lets one out, never in.
    const outside = new PracticeRoom({animal: FOX, start: {x: -3, z: 0, yaw: Math.PI / 2}, terrain: new GridTerrain(), now: 0});
    const at = run(outside, {...NO_INPUT, dirX: 1, amount: 1}, 4, 0).frame;
    assert.ok(at.x < 0, `held outside the wall (x ${at.x.toFixed(2)})`);
});

test("practice room: the whole body is checked, a turn as a step; one half inside something walks out (owner 2026-12-01: tortoise, lemur)", async () => {
    const {ColliderSet} = await import("@/ark-scene/collide/colliders");
    const {bodyShape} = await import("@/ark-scene/collide/bodies");
    // A wall along x = -8.6, just behind the fox's tail (it faces +x, away from it).
    const wall = {kind: "building" as const, id: "wall:test", y0: -1, y1: 3, cx: -8.6, cz: -30, reach: 10, gap: 0, shape: "segment" as const, ax: -8.6, az: -40, bx: -8.6, bz: -20, r: 0.1};
    const colliders = new ColliderSet([wall], "test");
    const r = new PracticeRoom({animal: FOX, start: {x: -8, z: -30, yaw: Math.PI / 2}, terrain: new GridTerrain(), now: 0, colliders});
    const shape = bodyShape(FOX.slug, (r as unknown as {a: {D: number}}).a.D);
    const tail = (f: PracticeFrame) => ({x: f.x - Math.sin(f.yaw) * shape.half, z: f.z - Math.cos(f.yaw) * shape.half});
    // Turning round toward the wall (push −x): it may face along the wall, never put its head or tail through it.
    const turned = run(r, {...NO_INPUT, dirX: -1, amount: 1}, 2, 0).frame;
    for (const end of [tail(turned), {x: turned.x + Math.sin(turned.yaw) * shape.half, z: turned.z + Math.cos(turned.yaw) * shape.half}]) assert.ok(end.x > wall.ax - 0.05, `no end through the wall (x ${end.x.toFixed(2)})`);
    // Drawn half into a log (its tail inside): it walks out, forward, at once.
    const log = {kind: "rock" as const, id: "log:test", y0: -1, y1: 0.6, cx: -12, cz: -30, reach: 1, gap: 0, shape: "circle" as const, r: 0.6};
    const inLog = new PracticeRoom({animal: FOX, start: {x: -12 + 0.6 + shape.half * 0.6, z: -30, yaw: Math.PI / 2}, terrain: new GridTerrain(), now: 0, colliders: new ColliderSet([log], "test")});
    const out = run(inLog, {...NO_INPUT, dirX: 1, amount: 1}, 1, 0).frame;
    assert.ok(out.x > -12 + 0.6 + shape.half + 0.3, `walked out of the log (x ${out.x.toFixed(2)})`);
});

test("practice room: a jump clears a fallen log (its arc is checked by its height, legs tucked), a walk into it stops (owner 2026-12-01: chimpanzee)", async () => {
    const {ColliderSet} = await import("@/ark-scene/collide/colliders");
    // A fallen log 0.5 m tall across the way (the wild island's are 0.46-0.81 m), on ground 0.5 m up.
    const log = {kind: "log" as const, id: "log:test", y0: 0.3, y1: 1.0, cx: -10, cz: -30, reach: 3, gap: 0, shape: "segment" as const, ax: -10, az: -33, bx: -10, bz: -27, r: 0.25};
    const go = (jumpAt: number | null) => {
        const r = new PracticeRoom({animal: {id: "t-chimp", slug: "chimpanzee", zone: "grassland", area: null}, start: {x: -12.5, z: -30, yaw: Math.PI / 2}, terrain: new GridTerrain(), now: 0, colliders: new ColliderSet([log], "test")});
        let t = 0;
        let f!: PracticeFrame;
        for (let i = 0; i < 240; i++) {
            t += 1000 / 60;
            f = r.step({...NO_INPUT, dirX: 1, amount: 1, run: true, jump: i === jumpAt}, 1 / 60, t);
        }
        return f;
    };
    assert.ok(go(40).x > -9, "jumped over the log");
    // (PC-FEEL item 4: walking into a log it can clear, it jumps it without Space, the same leap; one too high it does
    // not try, and the HUD says why.)
    assert.ok(go(null).x > -9, "walking, it jumps the log on its own");
    const high = {...log, id: "log:high", y1: 2.0};
    const r = new PracticeRoom({animal: {id: "t-chimp", slug: "chimpanzee", zone: "grassland", area: null}, start: {x: -12.5, z: -30, yaw: Math.PI / 2}, terrain: new GridTerrain(), now: 0, colliders: new ColliderSet([high], "test")});
    // (Steering item 5, owner: "otherwise it goes round": at it, steered along it the shorter way round.)
    const at = run(r, {...NO_INPUT, dirX: 1, amount: 1, run: true}, 1.5, 0);
    assert.equal(at.frame.hint, "Too high to jump: going round the log");
    const round = run(r, {...NO_INPUT, dirX: 1, amount: 1, run: true}, 4.5, at.t).frame;
    assert.ok(round.x > -9 && Math.abs(round.z + 30) > 3, `a 1.5 m log it can't jump: round its end to (${round.x.toFixed(2)}, ${round.z.toFixed(2)})`);
    assert.equal(round.corrections, 0);
});

test("practice in the water: a duck swimming up a sloping river rises with it smoothly, not a stair of metre cells (owner 2026-12-01)", () => {
    // The fixture's pond as a river rising 5 cm a metre toward +x: each metre cell holds its middle's level (the stair).
    const level = (x: number) => 0.05 * (x + 20);
    class River extends GridTerrain {
        override cell(x: number, z: number) {
            const c = super.cell(x, z);
            return c && c.depth > 0 && c.water === WATER_KIND.FRESH ? {...c, surface: level(Math.floor(x) + 0.5), depth: 2 + level(Math.floor(x) + 0.5)} : c;
        }
    }
    const swim = (smooth: boolean) => {
        const r = new PracticeRoom({animal: {id: "t-duck", slug: "mallard", zone: "river_lake", area: null}, start: {x: -25, z: -20, yaw: Math.PI / 2}, terrain: new River(), now: 0, waterSurface: smooth ? (x) => level(x) : null});
        let t = 0;
        let worst = 0;
        let last: number | null = null;
        let f!: PracticeFrame;
        // (8 s: a mallard paddles at its measured cruise, about 0.5 m/s, `swim-speeds.json`; PC-FEEL f68df9bf.)
        for (let i = 0; i < 480; i++) {
            t += 1000 / 60;
            f = r.step({...NO_INPUT, dirX: 1, amount: 1}, 1 / 60, t);
            if ((f.mode === "swim" || f.mode === "paddle") && last !== null) worst = Math.max(worst, f.y - last);
            last = f.mode === "swim" || f.mode === "paddle" ? f.y : null;
        }
        return {worst, f};
    };
    const stair = swim(false);
    const smooth = swim(true);
    assert.ok(smooth.f.x > -22, `it swam upstream (x ${smooth.f.x.toFixed(2)})`);
    assert.ok(stair.worst > 0.02, `the cells alone step (${stair.worst.toFixed(3)} m in a frame)`);
    assert.ok(smooth.worst < 0.01, `on the water's own level it rises smoothly (${smooth.worst.toFixed(3)} m in a frame)`);
});

test("practice indoors and in pens: a terrarium gecko, a tree frog and a house cat move, inside; a horse moves in its zoo paddock (owner 2026-12-01)", async () => {
    const {ColliderSet} = await import("@/ark-scene/collide/colliders");
    // A house 8 x 6 m round (-10, -30), solid to the world as the town's are.
    const house = {kind: "building" as const, id: "town:house-t", y0: 0.5, y1: 6, cx: -10, cz: -30, reach: 6, gap: 0, shape: "box" as const, cos: 1, sin: 0, hx0: -4, hx1: 4, hz0: -3, hz1: 3};
    const set = () => new ColliderSet([house], "test");
    const walk = (slug: string, y: number | undefined, secs = 2) => {
        const r = new PracticeRoom({animal: {id: `t-${slug}`, slug, zone: "farm_garden", area: null}, start: {x: -10, z: -30, yaw: 0, ...(y === undefined ? {} : {y})}, terrain: new GridTerrain(), now: 0, colliders: set()});
        let t = 0;
        let f!: PracticeFrame;
        const path: PracticeFrame[] = [];
        for (let i = 0; i < secs * 60; i++) {
            t += 1000 / 60;
            f = r.step({...NO_INPUT, dirX: i < secs * 30 ? 0 : 1, dirZ: i < secs * 30 ? 1 : 0, amount: 1}, 1 / 60, t);
            path.push(f);
        }
        return {f, path, moved: Math.max(...path.map((p) => Math.hypot(p.x + 10, p.z + 30)))};
    };
    // In a terrarium on a table (1.3 m up): it walks its tank's floor, at the tank's height, and no further than a tank.
    for (const slug of ["crested-gecko", "australian-green-tree-frog"]) {
        const {path, moved} = walk(slug, 1.3);
        assert.ok(moved > 0.1, `${slug} moves in its tank (${moved.toFixed(2)} m)`);
        assert.ok(moved < 1.2, `${slug} stays in its tank's reach (${moved.toFixed(2)} m)`);
        assert.ok(path.every((p) => Math.abs(p.y - 1.3) < 0.05), `${slug} stays on the tank's floor`);
    }
    // A cat on the house's floor walks the house and is held in by its walls.
    const cat = walk("domestic-cat", 0.5, 6);
    assert.ok(cat.moved > 1.5, `the cat walks its house (${cat.moved.toFixed(2)} m)`);
    assert.ok(cat.path.every((p) => Math.abs(p.x + 10) < 4 && Math.abs(p.z + 30) < 3), "inside its walls");
    // A horse in a zoo paddock (pen 7 round it): it moves, and the paddock's edge holds it.
    class Paddock extends GridTerrain {
        override cell(x: number, z: number) {
            const c = super.cell(x, z);
            return c ? {...c, pen: Math.abs(x - 5) < 6 && Math.abs(z - 5) < 6 ? 7 : 0} : c;
        }
    }
    const horse = new PracticeRoom({animal: {id: "t-horse", slug: "domestic-horse", zone: "grassland", area: "zoo"}, start: {x: 5, z: 5, yaw: 0}, terrain: new Paddock(), now: 0});
    let t = 0;
    let h!: PracticeFrame;
    for (let i = 0; i < 360; i++) {
        t += 1000 / 60;
        h = horse.step({...NO_INPUT, dirX: 0, dirZ: 1, amount: 1}, 1 / 60, t);
    }
    assert.ok(h.z > 7, `the horse walks in its paddock (z ${h.z.toFixed(2)})`);
    assert.ok(h.z < 11.2, `its paddock's edge holds it (z ${h.z.toFixed(2)})`);
});

test("practice steering eases: a turn builds, a take-off rises from the ground, a landing glides down (owner 2026-12-01)", () => {
    const step = (r: PracticeRoom, input: Partial<ControlInput>, n: number, t0: number) => {
        const frames: PracticeFrame[] = [];
        let t = t0;
        for (let i = 0; i < n; i++) {
            t += 1000 / 60;
            frames.push(r.step({...NO_INPUT, ...input}, 1 / 60, t));
        }
        return {frames, t};
    };
    // A turn: a dog asked to face the other way turns by little at first, then more.
    const dog = new PracticeRoom({animal: FOX, start: {x: -8, z: -30, yaw: 0}, terrain: new GridTerrain(), now: 0});
    const turn = step(dog, {dirX: 0, dirZ: -1, amount: 1}, 30, 0).frames;
    const d0 = Math.abs(turn[1].yaw - turn[0].yaw);
    const d10 = Math.abs(turn[10].yaw - turn[9].yaw);
    assert.ok(d0 < d10, `the turn builds (${d0.toFixed(3)} then ${d10.toFixed(3)} rad a frame)`);
    // A take-off: no frame lifts it more than 6 cm (it was 0.3 m in the first).
    const bird = new PracticeRoom({animal: {id: "t-sparrow", slug: "house-sparrow", zone: "grassland", area: null}, start: {x: -8, z: -30, yaw: 0}, terrain: new GridTerrain(), now: 0});
    const up = step(bird, {takeoff: true, flap: true}, 1, 0);
    const climb = step(bird, {flap: true, vertical: 1}, 90, up.t);
    const all = [...up.frames, ...climb.frames];
    const dy = all.slice(1).map((f, i) => f.y - all[i].y);
    const jolt = Math.max(...dy.slice(1).map((d, i) => Math.abs(d - dy[i])));
    assert.ok(all.at(-1)!.y > 1, "it is up");
    assert.ok(dy[0] < 0.03, `the first frame lifts it a little (${dy[0].toFixed(3)} m; it was 0.3 m)`);
    assert.ok(jolt < 0.01, `its climb never jolts (most change a frame ${jolt.toFixed(4)} m)`);
    // A landing: from up there, no frame drops it more than 6 cm, and it ends on the ground.
    const down = step(bird, {land: true, vertical: -1}, 600, climb.t).frames;
    const fall = down.slice(1).map((f, i) => down[i].y - f.y);
    const air = down.findIndex((f) => f.mode !== "air");
    const last = fall.slice(Math.max(0, air - 6), air);
    assert.equal(down.at(-1)!.mode, "ground", "landed");
    assert.ok(Math.max(...fall) < 0.05, `it glides down (most in a frame ${Math.max(...fall).toFixed(3)} m)`);
    assert.ok(Math.max(...last) < 0.02, `it flattens out as it touches down (${Math.max(...last).toFixed(4)} m a frame)`);
});

test("practice: a steered dog cannot walk through a car standing in its way (owner 2026-12-01)", () => {
    const car = {shape: "box" as const, kind: "building" as const, id: "car:0", cx: -8, cz: -26, cos: 1, sin: 0, hx0: -0.98, hx1: 0.98, hz0: -2.3, hz1: 2.3, y0: -0.2, y1: 1.5, reach: 2.5, gap: 0};
    const r = new PracticeRoom({animal: FOX, start: {x: -8, z: -30, yaw: 0}, terrain: new GridTerrain(), now: 0, colliders: new ColliderSet([], "none"), movers: () => [car]});
    let f: PracticeFrame | null = null;
    for (let i = 0; i < 360; i++) f = r.step({...NO_INPUT, dirZ: 1, amount: 1}, 1 / 60, (i + 1) * (1000 / 60));
    assert.ok(f!.z < -26 - 2.3, `stopped at the car's back (z ${f!.z.toFixed(2)})`);
});

test("practice: a frog drawn on top of a big rock walks over its top and off its edge, and the rock is solid again from the ground (owner 2026-12-01)", () => {
    const ground = new GridTerrain().height(-8, -30);
    const rock = {shape: "box" as const, kind: "rock" as const, id: "rock:big", cx: -8, cz: -30, cos: 1, sin: 0, hx0: -2, hx1: 2, hz0: -2, hz1: 2, y0: ground - 0.2, y1: ground + 2.5, reach: 2.9, gap: 0};
    const r = new PracticeRoom({animal: {id: "f", slug: "african-clawed-frog", zone: "wetland", area: null}, start: {x: -8, z: -30, yaw: 0, y: ground + 2.5}, terrain: new GridTerrain(), now: 0, colliders: new ColliderSet([rock], "rock")});
    let f: PracticeFrame | null = null;
    let t = 0;
    const go = (dirZ: number, n: number) => {
        for (let i = 0; i < n; i++) f = r.step({...NO_INPUT, dirZ, amount: 1}, 1 / 60, (t += 1000 / 60));
        return f!;
    };
    const first = go(1, 120);
    assert.ok(first.z > -30 + 0.1, `it moves on the rock's top (z ${first.z.toFixed(2)})`);
    assert.ok(first.y > ground + 2, `still up on it (y ${first.y.toFixed(2)})`);
    let ys: number[] = [];
    for (let i = 0; i < 60 * 40; i++) {
        go(1, 1);
        ys.push(f!.y);
    }
    const off = f!;
    const drop = Math.max(...ys.slice(1).map((y, i) => ys[i] - y));
    assert.ok(drop < 0.5, `it falls off the edge, not in one frame (most in a frame ${drop.toFixed(2)} m)`);
    assert.ok(off.z > -30 + 2, `it walks off the edge (z ${off.z.toFixed(2)})`);
    assert.ok(off.y < ground + 0.3, `down on the ground (y ${off.y.toFixed(2)})`);
    const back = go(-1, 60 * 20);
    assert.ok(back.z > -30 + 2 - 0.01, `from the ground the rock is solid (z ${back.z.toFixed(2)})`);
});

test("practice up in a tree: a ladybird on a leaf walks it, crawls over to the next place, goes round onto the underside, then falls (owner 2026-12-01)", () => {
    // (A tree's places: leaf A at the start, a branch 0.5 m east, leaf B 1 m east; all on one host.)
    const pts = [
        {id: "leaf:decor1:0", host: "decor1", x: -10, y: 3, z: -30, nx: 0, ny: 1, nz: 0, r: 0.1, blade: true},
        {id: "branch:decor1:1", host: "decor1", x: -9.5, y: 3.05, z: -30, nx: 0, ny: 1, nz: 0, r: 0.1, blade: false},
        {id: "leaf:decor1:2", host: "decor1", x: -9.0, y: 3.1, z: -30, nx: 0, ny: 1, nz: 0, r: 0.1, blade: true}
    ];
    const BUG = {id: "00000000-0000-4000-8000-0000000000b1", slug: "seven-spot-ladybird", zone: "woodland" as const, area: null};
    const make = () => new PracticeRoom({animal: BUG, start: {x: -10, z: -30, yaw: 0, y: 3.004}, terrain: new GridTerrain(), now: 0, canopy: () => pts});
    let t = 0;
    const run = (room: PracticeRoom, input: ControlInput, s: number) => {
        const out: PracticeFrame[] = [];
        for (let i = 0; i < Math.round(s * 60); i++) out.push(room.step(input, 1 / 60, (t += 1000 / 60)));
        return out;
    };
    // East: across leaf A, along the twig to the branch, on to leaf B (it moves the whole way, never stuck, never dropped).
    // (PC-FEEL, 2026-12-04: at its measured pace, 4 body lengths a second walking for a beetle, 1.8 cm a second up the
    // tree's places, its 0.9 m takes it some 50 s: the budget is 75 s; to the leaf's rim and round under it, 40 s.)
    const east = run(make(), {...NO_INPUT, dirX: 1, amount: 1}, 75);
    const atB = east.findIndex((f) => f.x > -9.1);
    assert.ok(atB > 0, "reached leaf B");
    assert.ok(east.slice(0, atB + 1).every((f) => f.mode === "climb" && f.y > 2.9), "held on all the way there");
    // North (nothing of its tree that way): to the rim, round onto the underside, then it lets go and falls under gravity.
    const north = run(make(), {...NO_INPUT, dirZ: 1, amount: 1}, 40);
    const under = north.findIndex((f) => (f.surface?.ny ?? 1) < 0);
    assert.ok(under > 0, "went round onto the leaf's underside");
    const fell = north.findIndex((f) => f.mode !== "climb");
    assert.ok(fell > under, `fell after the underside (${under} → ${fell})`);
    for (let i = fell + 1; i < north.length; i++) assert.ok(north[i - 1].y - north[i].y < 0.6, "falls, never drops to the ground in a frame");
    assert.ok(north[north.length - 1].y < 0.6, "on the ground in the end");
    // Jump: lets go at once.
    const room = make();
    run(room, {...NO_INPUT, dirX: 1, amount: 1}, 0.2);
    assert.notEqual(run(room, {...NO_INPUT, jump: true}, 0.1)[0].mode, "climb");
});

test("PC-FEEL item 4: F in the air lands a bird on the nearest branch in reach (not a leaf); F again takes off; no branch, the ground as before", () => {
    const VULTURE = {id: "00000000-0000-4000-8000-0000000000b1", slug: "hooded-vulture", zone: "grassland" as const, area: null};
    const pts = [
        {id: "leaf:decor9:0", host: "decor9", x: -10.5, y: 5.6, z: -30, nx: 0, ny: 1, nz: 0, r: 0.05, blade: true},
        {id: "branch:decor9:1", host: "decor9", x: -12, y: 4.5, z: -29, nx: 0, ny: 1, nz: 0, r: 0.12, blade: false},
        {id: "branch:decor9:2", host: "decor9", x: -15, y: 4.5, z: -33, nx: 0, ny: 1, nz: 0, r: 0.12, blade: false}
    ];
    const make = (canopy: boolean) => new PracticeRoom({animal: VULTURE, start: {x: -10, z: -30, yaw: 0, y: 6}, terrain: new GridTerrain(), now: 0, canopy: canopy ? (x, z, r) => pts.filter((p) => Math.hypot(p.x - x, p.z - z) <= r) : null});
    let t = 0;
    const fly = (r: PracticeRoom, start: {mode: string; landing: boolean}, fPressed: boolean, seconds: number) => {
        let f!: PracticeFrame;
        let held = fPressed;
        for (let i = 0; i < Math.round(seconds * 60); i++) {
            const out = flightInput(NO_INPUT, start.mode, {flyPressed: held, up: false, down: false, dive: false}, start.landing);
            held = false;
            start.landing = out.landing;
            f = r.step(out.input, 1 / 60, (t += 1000 / 60));
            start.mode = f.mode;
        }
        return f;
    };
    const r = make(true);
    const s = {mode: "air", landing: false};
    fly(r, s, false, 1 / 60);
    const on = fly(r, s, true, 8);
    assert.equal(on.mode, "climb", "perched, not on the ground");
    assert.ok(Math.hypot(on.x - -12, on.z - -29) < 0.3 && Math.abs(on.y - 4.5) < 0.1, `on the nearest branch: ${on.x.toFixed(2)}, ${on.y.toFixed(2)}, ${on.z.toFixed(2)}`);
    assert.equal(on.aloft, false);
    assert.equal(on.corrections, 0);
    const off = fly(r, s, true, 1);
    assert.equal(off.mode, "air", "F again takes off from the branch");
    assert.ok(off.y > 4.5, "up off it");
    // No branch in reach: down to the ground, as before.
    const bare = make(false);
    const b = {mode: "air", landing: false};
    fly(bare, b, false, 1 / 60);
    assert.equal(fly(bare, b, true, 8).mode, "ground");
});

test("practice F (owner 12-03): a macaw over a branch it overshoots never circles it; over the sea it can't land, it flies on level", () => {
    // A branch 4 m over the fixture's grass at (-10, -30), along +x.
    const branch = Array.from({length: 6}, (_, i) => ({id: `decor1#${i}`, host: "decor1", x: -10 + i * 0.4, y: 4.5, z: -30, nx: 0, ny: 1, nz: 0, r: 0.15, blade: false, tag: "branch" as const}));
    const fly = (start: {x: number; z: number; y: number; yaw: number}, seconds: number) => {
        const r = new PracticeRoom({animal: {id: "t-macaw", slug: "hyacinth-macaw", zone: "grassland", area: null}, start, terrain: new GridTerrain(), now: 0, canopy: (x, z, rr) => branch.filter((p) => Math.hypot(p.x - x, p.z - z) <= rr)});
        let t = 0;
        let f!: PracticeFrame;
        let turned = 0;
        let last = start.yaw;
        let lowest = start.y;
        const hints = new Set<string>();
        for (let i = 0; i < seconds * 60; i++) {
            t += 1000 / 60;
            // (F in the air holds the landing, as the panel's flightInput does.)
            f = r.step({...NO_INPUT, land: true, vertical: -1}, 1 / 60, t);
            turned += Math.abs(Math.atan2(Math.sin(f.yaw - last), Math.cos(f.yaw - last)));
            last = f.yaw;
            if (f.hint) hints.add(f.hint);
            if (f.mode === "air") lowest = Math.min(lowest, f.y);
            if (f.mode !== "air" && !f.aloft) break;
        }
        return {f, turnedDeg: (turned * 180) / Math.PI, hints: Array.from(hints), lowest};
    };
    const near = fly({x: -7, z: -27, y: 5.5, yaw: 0}, 15);
    assert.ok(near.turnedDeg < 300, `turned ${near.turnedDeg.toFixed(0)} degrees`);
    assert.notEqual(near.f.mode, "air", `down (${near.f.mode} at ${near.f.y.toFixed(2)})`);
    // (The fixture's sea is x > 30, 10 m deep at x 50.)
    const sea = fly({x: 40, z: 0, y: 8, yaw: 0}, 6);
    assert.equal(sea.f.mode, "air");
    assert.ok(sea.turnedDeg < 2, `straight on: ${sea.turnedDeg.toFixed(1)} degrees`);
    assert.ok(sea.hints.includes(NO_LANDING_WATER), JSON.stringify(sea.hints));
    assert.ok(sea.lowest > 2, `held over the sea, lowest ${sea.lowest.toFixed(2)} m`);
});

test("PC-FEEL practice crown descent (owner 12-03): back on the stick on a branch takes a macaque over to the trunk and down it, off at the foot, no refusal", async () => {
    const {SolidIndex} = await import("@/ark-control/solids");
    // (The grid's tree at (5.5, -19.5), its trunk a solid just east of its blocked cell, a branch 5 m up running out east.)
    const terrain = Object.assign(new GridTerrain(), {solids: new SolidIndex([{kind: "trunk", id: "trunk:decor1", y0: 0.3, y1: 8.5, gap: 0, shape: "circle", x: 5.6, z: -19.5, r: 0.3}])});
    const pts = Array.from({length: 8}, (_, i) => ({id: `branch:decor1:${i}`, host: "decor1", x: 6.15 + i * 0.25, y: 5.5, z: -19.5, nx: 0, ny: 1, nz: 0, r: 0.12, blade: false}));
    const MAC = {id: "00000000-0000-4000-8000-0000000000b9", slug: "northern-pig-tailed-macaque", zone: "woodland" as const, area: null};
    const room = new PracticeRoom({animal: MAC, start: {x: 7.4, z: -19.5, yaw: Math.PI / 2, y: 5.504}, terrain, now: 0, canopy: (x, z, r) => pts.filter((p) => Math.hypot(p.x - x, p.z - z) <= r)});
    let t = 0;
    let f = room.step(NO_INPUT, 1 / 60, (t += 1000 / 60));
    assert.equal(f.mode, "climb", "on the branch");
    let nearTrunk = Infinity;
    for (let i = 0; i < 60 * 30 && f.mode === "climb"; i++) {
        // (Back: west, against the way it faces out along the branch.)
        f = room.step({...NO_INPUT, dirX: -1, amount: 1}, 1 / 60, (t += 1000 / 60));
        if (f.y < 3) nearTrunk = Math.min(nearTrunk, Math.hypot(f.x - 5.6, f.z + 19.5));
    }
    assert.equal(f.mode, "ground", "down and off");
    assert.ok(nearTrunk < 0.7, `down the trunk's bark (${nearTrunk.toFixed(2)} m from its axis)`);
    assert.equal(f.corrections, 0);
});
