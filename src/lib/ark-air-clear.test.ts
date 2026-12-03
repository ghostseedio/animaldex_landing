import "@/lib/ark-control-world-v2";
import assert from "node:assert/strict";
import test from "node:test";
import {airFloorOf, clearOfSolids, easedFloorAt, lineLift, setAirFloor, type AirFloor} from "@/ark-scene/air-clear";
import {chaseKind, flyerRadius, mealStage, setActGround, type ActBody} from "@/ark-scene/acts";
import {APPROACH_RADIUS, approachPose} from "@/ark-scene/live-meals";
import {huntActOf} from "@/ark-scene/hunt-acts";
import {colliderDistance} from "@/ark-scene/collide/colliders";
import {townColliderSet} from "@/ark-scene/islands/town/colliders";
import {townWorldSampler} from "@/ark-scene/islands/town/sampler";
import {townDrawnHeight} from "@/ark-scene/islands/town/drawn-ground";
import {townPlan} from "@/ark-scene/islands/town/plan";
import {roofPeaks, townDrawnRoofs} from "@/ark-scene/islands/town/roof-perch";

/**
 * The owner, 2026-12-03 (attack-kestrel-43030-v4): "the kestrel flies THROUGH a roof". Every act's and replay's flight
 * keeps over the floor the mover's flyers keep to (`air-clear.ts`): the town's roofs, towers and chimneys
 * (`flightFloor`) and the top of every wall, trunk and rock under it (the colliders), from the very same sampler and
 * collider set. No flyer frame inside a solid: the kestrel's replay and three other town flyer hunts across a house.
 *
 * In the town's own frame (origin 0), as the scene's are in the world frame.
 */

const open: string[] = [];
const sampler = townWorldSampler(open, {x: 0, z: 0}, townColliderSet(open, {x: 0, z: 0}));
const colliders = townColliderSet(open, {x: 0, z: 0});
const roofs = townDrawnRoofs();
const floor: AirFloor = airFloorOf(() => sampler, () => colliders, colliderDistance, (x, z) => roofs.top(x, z), roofPeaks(roofs));
const ground = (x: number, z: number) => townDrawnHeight(x, z);

/** The replay's town origin in the world frame (`islands/index.ts` townWorldOrigin on world v3), logged from the page. */
const ORIGIN = {x: 898, z: -372};

const body = (slug: string, x: number, z: number, base: number, yaw: number, length: number, height: number): ActBody => ({slug, x, z, base, yaw, length, height});

type Hunt = {name: string; predator: ActBody; prey: ActBody; from: {x: number; z: number; y: number}; replay?: boolean};

/** Over a house: the hunter 3 m up on one side of it, its prey on the ground in the garden on the far side. */
function acrossHouse(slug: string, length: number, preySlug: string, preyLength: number, n: number): Hunt {
    const houses = townPlan().buildings.filter((b) => b.kind === "house" || b.kind === "terrace" || b.kind === "flats" || b.kind === "shop");
    const b = houses[(n * 7919) % houses.length];
    const c = Math.cos(b.at.rot);
    const s = Math.sin(b.at.rot);
    // (Its front faces local +z: the hunter in front of it, the prey behind it in the back garden.)
    const out = (along: number) => ({x: b.at.x + s * along, z: b.at.z + c * along});
    const front = out(b.at.d / 2 + 6);
    const back = out(-(b.at.d / 2 + 4));
    const yaw = Math.atan2(back.x - front.x, back.z - front.z);
    return {
        name: `${slug} over ${b.id}`,
        predator: body(slug, front.x, front.z, ground(front.x, front.z) + 3, yaw, length, length * 0.6),
        prey: body(preySlug, back.x, back.z, ground(back.x, back.z), yaw, preyLength, preyLength * 0.5),
        from: {...out(b.at.d / 2 + 30), y: ground(front.x, front.z) + 3}
    };
}

const HUNTS: Hunt[] = [
    // Replay 43030 (attack-kestrel-43030-v4.mp4): the bodies the page staged, world frame less the town's origin.
    // (Its way in from its own place, 225 m off, then the chase's swoop: no hunt act of its own, not where the server put it.)
    {
        name: "replay 43030 kestrel × cottontail",
        predator: body("common-kestrel", 822.264 - ORIGIN.x, -518.332 - ORIGIN.z, 2.763, -1.377, 0.29, 0.174),
        prey: body("eastern-cottontail", 723.931 - ORIGIN.x, -316.432 - ORIGIN.z, 2.6, 2.392, 0.344, 0.207),
        from: {x: 822.264 - ORIGIN.x, z: -518.332 - ORIGIN.z, y: 2.763},
        replay: true
    },
    acrossHouse("common-kestrel", 0.35, "eastern-cottontail", 0.43, 1),
    acrossHouse("eurasian-sparrowhawk", 0.36, "house-sparrow", 0.15, 2),
    acrossHouse("barn-owl", 0.36, "wood-mouse", 0.1, 3)
];

/** Every frame of a flight over the floor, or on the ground; the frames that are not. */
function inside(poses: Array<{x: number; z: number; base: number; hidden?: boolean} | null>, radius: number): string[] {
    const bad: string[] = [];
    poses.forEach((p, i) => {
        if (!p || p.hidden) return;
        if (p.base <= ground(p.x, p.z) + 0.15) return;
        const f = floor(p.x, p.z, radius);
        if (p.base < f - 0.02) bad.push(`frame ${i} at ${p.x.toFixed(1)},${p.z.toFixed(1)} y ${p.base.toFixed(2)} under ${f.toFixed(2)}`);
    });
    return bad;
}

test("no flyer frame inside a solid: the kestrel replay and three town flyer hunts", (t) => {
    setActGround(ground);
    setAirFloor(floor);
    t.after(() => {
        setActGround(null);
        setAirFloor(null);
    });
    let checked = 0;
    for (const h of HUNTS) {
        const kind = chaseKind({predatorSlug: h.predator.slug!, predatorPlan: "bird", predatorWater: false, preyWater: false, predatorFlies: true});
        assert.equal(kind, "swoop");
        const stage = mealStage(kind, h.predator, h.prey, {seed: h.name, flee: "run", meal: true, hunt: h.replay ? null : huntActOf(h.predator.slug!), exact: !h.replay});
        const radius = flyerRadius(h.predator.length);
        const poses = [];
        for (let s = 0; s <= stage.seconds; s += 1 / 60) poses.push(stage.predator(s));
        const start = stage.predator(0);
        // (Walked at its flight's pace: the page's far hunter takes up to 75 s, `APPROACH_MOST`.)
        // (Its way in from its day's place, `live-meals.ts` approachPose, the 14 s before the chase.)
        let way = 0;
        const before = poses.length;
        if (start) {
            for (let k = 0; k <= 1; k += 1 / 240) {
                const p = approachPose({...h.from, yaw: h.predator.yaw}, start, k, 6, ground, 75);
                if (p) way++;
                poses.push(p);
            }
        }
        assert.ok(way > 200, `${h.name}: its way in drawn`);
        const way2 = poses.length - before;
        const bad = [...inside(poses.slice(0, poses.length - way2), radius), ...inside(poses.slice(poses.length - way2), APPROACH_RADIUS)];
        assert.deepEqual(bad.slice(0, 5), [], `${h.name}: ${bad.length} of ${poses.length} frames inside a solid`);
        checked += poses.length;
    }
    assert.ok(checked > 1000, `checked ${checked} frames`);
});

test("a flight across a house is lifted over its roof, eased; a sample on the ground is never moved", () => {
    // (A wall 6 m high from x 10 to 14: a straight flight at 3 m through it.)
    const wall: AirFloor = (x) => (x > 10 && x < 14 ? 6.3 : Number.NEGATIVE_INFINITY);
    const list = Array.from({length: 241}, (_, i) => ({x: i * 0.1, y: i === 240 ? 0 : 3, z: 0}));
    const most = clearOfSolids(list, {radius: 0.2, dt: 1 / 60, ground: () => 0, floor: wall});
    assert.ok(most >= 3.3 - 1e-9);
    for (const p of list) if (p.x > 10 && p.x < 14) assert.ok(p.y >= 6.3 - 1e-9, `${p.x} at ${p.y}`);
    // (Eased: no step bigger than a climb at 6 m/s between frames.)
    for (let i = 1; i < list.length - 1; i++) assert.ok(Math.abs(list[i].y - list[i - 1].y) <= 6 / 60 + 1e-9, `step at ${i}`);
    assert.equal(list[240].y, 0);
    // (A way drawn by its share: over it too, and its end on the ground kept.)
    const at = (e: number) => ({x: e * 24, y: 3 * (1 - e), z: 0});
    for (let e = 0; e <= 1; e += 1 / 96) {
        const p = at(e);
        const y = p.y + lineLift(at, e, 24, 0.2, () => 0, wall);
        if (p.x > 10 && p.x < 14) assert.ok(y >= 6.3 - 1e-9, `share ${e}: ${y}`);
    }
    assert.equal(lineLift(at, 1, 24, 0.2, () => 0, wall), 0);
});

test("the search on the wing rises over a roof's edge as a slope, never a step", () => {
    // (Across every house of the hunts above, front to back, 10 cm apart: no rise steeper than the ease's.)
    for (const h of HUNTS.slice(1)) {
        const a = h.from;
        const b = h.prey;
        let last: number | null = null;
        const n = Math.ceil(Math.hypot(b.x - a.x, b.z - a.z) / 0.1);
        for (let i = 0; i <= n; i++) {
            const x = a.x + ((b.x - a.x) * i) / n;
            const z = a.z + ((b.z - a.z) * i) / n;
            // (The height it searches at: over the ground by its own margin, or over the eased floor: `hunting.ts` airY.)
            const y = Math.max(easedFloorAt(x, z, 0.15, floor) + 0.3, ground(x, z) + 2.5 + 1.5 * h.predator.length);
            assert.ok(y >= floor(x, z, 0.15) + 0.3 - 1e-9, `${h.name}: under the floor at ${i}`);
            if (last !== null && Number.isFinite(y) && Number.isFinite(last)) assert.ok(Math.abs(y - last) <= 0.25, `${h.name}: a step of ${(y - last).toFixed(2)} m at ${x.toFixed(1)},${z.toFixed(1)}`);
            last = y;
        }
    }
});
