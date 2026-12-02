/**
 * WOUNDED STRIKE and CARCASSES (lane STRUGGLE, 2026-12-02): the scene's side of the engine's `wounded` record (a
 * synthetic row shaped as AnimalDex `_shared/ark-ecology/wounded-strike.ts` writes it) and a carcass's decay and
 * scavenger's visit from a carrion `meal` record.
 */
import assert from "node:assert/strict";
import test from "node:test";
import {carcassLook, carcassStage, carrionApproachAt, carrionVisit} from "@/ark-scene/carcass";
import {LiveStrikes, strikeHunterAt, strikePreyAt, strikeRun, woundedStrikesFrom, type StrikeBody} from "@/ark-scene/wounded-strike";
import {decodeArkHunting} from "@/lib/ark-hunting";

const PREY = "0000feed-0000-4000-8000-000000000100";
const HUNTER = "0000feed-0000-4000-8000-000000000000";

/** A `wounded` row as the events read would send it (once it sends the strike: the read change in the lane report). */
const viperRow = {
    id: 9001,
    kind: "wounded",
    at: "2026-12-02T10:00:00Z",
    animal: {id: PREY},
    other: {id: HUNTER},
    payload: {encounter: {t: 1, predator: {x: 0, z: 0}, prey: {x: 0, z: 0.5, r: 0.1}}, collapsePerDay: 1, healDays: 0, style: "strike_release", strike: {pair: "viper_mammal", medianDays: 0.0009, trailM: {mean: 1.856, max: 6.765}, speedFactor: 0.5, refs: ["Estep et al. 1981"]}}
};
const komodoRow = {...viperRow, id: 9002, payload: {collapsePerDay: 0.3, healDays: 6, style: "bite_and_wait", strike: {pair: "komodo_large", medianDays: 2.5, trailM: null, speedFactor: 0.5, refs: ["Auffenberg 1981"]}}};
const startOf = (s: number) => s + 60;

test("woundedStrikesFrom: reads the engine's shape; a wounded row with no strike is not acted", () => {
    const plain = {...viperRow, id: 9003, payload: {collapsePerDay: 0.5, healDays: 3}};
    const out = woundedStrikesFrom([viperRow, komodoRow, plain, {kind: "meal"}], 0, startOf);
    assert.equal(out.length, 2);
    const [v, k] = out;
    assert.equal(v.prey, PREY);
    assert.equal(v.predator, HUNTER);
    assert.equal(v.style, "strike_release");
    assert.deepEqual(v.trailM, {mean: 1.856, max: 6.765});
    assert.equal(v.speedFactor, 0.5);
    assert.equal(v.t0, Date.parse(viperRow.at) / 1000 + 60);
    assert.equal(k.style, "bite_and_wait");
    assert.equal(k.trailM, null);
    // (Older than `from`: not acted again.)
    assert.equal(woundedStrikesFrom([viperRow], Date.parse(viperRow.at) + 1, startOf).length, 0);
});

const viper: StrikeBody = {x: 0, z: 0, base: 0, yaw: 0, length: 0.8, height: 0.08};
const mouse: StrikeBody = {x: 0, z: 0.5, base: 0, yaw: 0, length: 0.1, height: 0.04};

test("strike_release: bite, release, the mouse off as far as the record's trail, the viper after it, never closer than its distance", () => {
    const [w] = woundedStrikesFrom([viperRow], 0, startOf);
    const r = strikeRun(w, viper, mouse, 3);
    assert.ok(r.release > r.bite && r.stops > r.release && r.seconds > r.stops);
    // The trail is the record's mean (1.856 m) along the way it faced away.
    assert.ok(Math.abs(Math.hypot(r.stop.x - mouse.x, r.stop.z - mouse.z) - 1.856) < 1e-6);
    // Slowed: half its pace.
    assert.ok(r.stops - r.release >= 1.856 / (3 * 0.5) - 1e-6);
    const strike = strikeHunterAt(w, r, viper, mouse, r.bite, 0.3);
    assert.equal(strike.state, "strike");
    for (let t = r.release + 0.1; t < r.seconds; t += 0.25) {
        const p = strikePreyAt(w, r, viper, mouse, t);
        const h = strikeHunterAt(w, r, viper, mouse, t, 0.3);
        assert.ok(Math.hypot(p.x - h.x, p.z - h.z) >= Math.min(r.behind, Math.hypot(mouse.x - viper.x, mouse.z - viper.z)) - 1e-6, `too close at ${t}`);
        // Never down (its collapse is the meal record's).
        assert.equal(p.lying, undefined);
        assert.notEqual(p.state, "lie");
    }
    const end = strikePreyAt(w, r, viper, mouse, r.seconds);
    assert.ok(Math.abs(end.x - r.stop.x) < 1e-9 && Math.abs(end.z - r.stop.z) < 1e-9);
});

test("bite_and_wait: the Komodo's prey walks off slowed (no trail on the record), the Komodo following well back", () => {
    const [, w] = woundedStrikesFrom([viperRow, komodoRow], 0, startOf);
    const komodo: StrikeBody = {x: 0, z: 0, base: 0, yaw: 0, length: 2.6, height: 0.5};
    const deer: StrikeBody = {x: 0, z: 2.2, base: 0, yaw: 0, length: 1.6, height: 1.1};
    const r = strikeRun(w, komodo, deer, 8);
    assert.ok(r.behind >= 8);
    const mid = strikePreyAt(w, r, komodo, deer, (r.release + r.stops) / 2);
    assert.equal(mid.state, "walk");
    assert.ok(mid.speed <= 8 * 0.5 + 1e-6);
    const late = strikeHunterAt(w, r, komodo, deer, r.seconds, 1);
    const prey = strikePreyAt(w, r, komodo, deer, r.seconds);
    assert.ok(Math.hypot(prey.x - late.x, prey.z - late.z) >= r.behind - 1e-6);
});

test("LiveStrikes: acts the two from the record's step, lets them go after; pure (the same poses twice)", () => {
    type E = {id: string; act: unknown};
    const run = () => {
        const a: E = {id: HUNTER, act: null};
        const b: E = {id: PREY, act: null};
        const poses: string[] = [];
        const live = new LiveStrikes<E>({
            find: (id) => (id === HUNTER ? a : id === PREY ? b : null),
            at: (e) => (e === a ? viper : mouse),
            ground: () => 0,
            pace: () => 3,
            walk: () => 0.3,
            setAct: (e, pose) => {
                e.act = pose;
                if (pose) poses.push(`${e.id.slice(-3)} ${pose.state} ${pose.x.toFixed(3)},${pose.z.toFixed(3)}`);
            },
            busy: () => false
        });
        const [w] = woundedStrikesFrom([viperRow], 0, startOf);
        live.add([w]);
        live.step(w.t0 - 1);
        assert.equal(a.act, null);
        for (let t = 0; t < 30; t += 0.5) live.step(w.t0 + t);
        assert.equal(a.act, null, "let go after its seconds");
        assert.equal(live.size, 0);
        // (A record with no encounter: nothing acted, no place made up.)
        const bare = new LiveStrikes<E>({find: () => a, at: () => viper, ground: () => 0, pace: () => 3, walk: () => 0.3, setAct: () => assert.fail("acted with no encounter"), busy: () => false});
        bare.add([{...w, key: "x", encounter: null}]);
        bare.step(w.t0 + 1);
        return poses;
    };
    const first = run();
    assert.ok(first.length > 20);
    assert.deepEqual(first, run());
});

test("carcassStage: stages by the engine's clock (Payne 1965), none without one", () => {
    assert.equal(carcassStage(null, 5), null);
    assert.equal(carcassStage({died: 10, until: 10}, 11), null);
    const clock = {died: 10, until: 20};
    assert.equal(carcassStage(clock, 10.5)?.stage, "fresh");
    assert.equal(carcassStage(clock, 12)?.stage, "bloated");
    assert.equal(carcassStage(clock, 15)?.stage, "flattened");
    assert.equal(carcassStage(clock, 19)?.stage, "bones");
    assert.equal(carcassStage(clock, 25)?.k, 1);
    assert.equal(carcassLook(null).bones, false);
    assert.equal(carcassLook(carcassStage(clock, 19)).bones, true);
    assert.ok(carcassLook(carcassStage(clock, 17)).flatten < 1);
});

test("carrionVisit: a flyer comes in high, circles down and lands at the carcass's edge; a walker walks in", () => {
    const ground = () => 0;
    const v = carrionVisit({id: "v", flies: true, length: 0.9, walk: 0.5, from: {x: -60, z: 0, base: 20}, spot: {x: 0, z: 0, base: 0}, carcassLength: 1.5, feedSeconds: 30, ground});
    assert.ok(v.circle && v.arrive > v.circle.from);
    assert.equal(v.leave, v.arrive + 30);
    const high = carrionApproachAt(v, v.circle!.from + 0.5);
    assert.ok(high.base > 5 && high.state === "glide");
    const landed = carrionApproachAt(v, v.arrive);
    assert.ok(Math.hypot(landed.x - v.at.x, landed.z - v.at.z) < 1e-6 && Math.abs(landed.base - v.at.base) < 1e-6);
    const w = carrionVisit({id: "h", flies: false, length: 1.3, walk: 1, from: {x: 0, z: -20, base: 0}, spot: {x: 0, z: 0, base: 0}, carcassLength: 1.5, feedSeconds: 20, ground});
    assert.equal(w.circle, null);
    assert.equal(carrionApproachAt(w, 1).state, "walk");
});

test("the hunting read: a carrion meal (no prey, its carcassOf) is kept with its `when`", () => {
    const read = decodeArkHunting({hunting: "encounter", meals: [{at: "2026-12-02T10:00:00Z", predator: HUNTER, prey: null, carcass_of: PREY, when: "carrion", encounter: {t: 1, predator: {x: 1, z: 2}, prey: {x: 3, z: 4, r: 2}, carcass: {died: 10, until: 14}}}]});
    const meal = read?.meals?.[0];
    if (!meal) return assert.fail("carrion meal dropped");
    assert.equal(meal.prey, PREY);
    assert.equal(meal.when, "carrion");
    assert.deepEqual(meal.encounter.carcass, {died: 10, until: 14});
});

test("voyage_carcasses_v1: decoded as the engine sends it; a malformed entry is dropped, not the read", async () => {
    const {decodeArkCarcasses} = await import("@/lib/ark-carcasses");
    const read = decodeArkCarcasses({
        arkDay: 631.2,
        carcasses: [
            {id: PREY, species: "5bec1e50-0000-4000-8000-000000000001", kind: "5bec1e50-0000-4000-8000-000000000001", model_slug: "impala", island: "wild", zone: "grassland", slot: 12, slot_rank: 3, died: 629.9, until: 633.1, kg: 24.5, left: 11.2, k: 0.406, stage: "flattened"},
            {id: HUNTER, species: "bad", model_slug: "impala", zone: "grassland", slot: 1, slot_rank: 0, died: 1, until: 2, k: 0.1, stage: "fresh"},
            {id: HUNTER, species: "5bec1e50-0000-4000-8000-000000000001", model_slug: "impala", zone: "grassland", slot: 1, slot_rank: 0, died: 1, until: 2, k: 0.1, stage: "rotten"}
        ]
    });
    assert.equal(read?.arkDay, 631.2);
    assert.equal(read?.carcasses.length, 1);
    assert.deepEqual(read?.carcasses[0], {id: PREY, species: "5bec1e50-0000-4000-8000-000000000001", modelSlug: "impala", island: "wild", zone: "grassland", slot: 12, slotRank: 3, died: 629.9, until: 633.1, kg: 24.5, left: 11.2, k: 0.406, stage: "flattened"});
    assert.equal(decodeArkCarcasses({arkDay: 1}), null);
    // (Engine 3631bcff: its spot and disc, `carcass {x, z, r}`, as a kill's `encounter.prey`.)
    const placed = decodeArkCarcasses({arkDay: 1, carcasses: [{id: PREY, species: "5bec1e50-0000-4000-8000-000000000001", model_slug: "impala", zone: "grassland", slot: 12, slot_rank: 3, died: 0.5, until: 4, k: 0.1, stage: "fresh", carcass: {x: 12.5, z: -40.25, r: 3}}]});
    assert.deepEqual(placed?.carcasses[0].at, {x: 12.5, z: -40.25, r: 3});
    // (And a carrion meal sent with `prey` (not `carcass_of`) and `when: 'carrion'`.)
    const {decodeArkHunting} = await import("@/lib/ark-hunting");
    const carrion = decodeArkHunting({hunting: "encounter", meals: [{at: "2026-12-03T10:00:00Z", predator: HUNTER, prey: PREY, when: "carrion", encounter: {t: 1, predator: {x: 1, z: 2}, prey: {x: 3, z: 4, r: 2}}}]});
    assert.deepEqual([carrion?.meals[0].prey, carrion?.meals[0].when], [PREY, "carrion"]);
});

test("the struggle records: a caught meal's subdue and a carrion meal's carcass clock (with what is left) decode from the event", async () => {
    const {decodeArkHunting: decode} = await import("@/lib/ark-hunting");
    const read = decode({hunting: "encounter", meals: [{at: "2026-12-03T10:00:00Z", predator: HUNTER, prey: PREY, encounter: {t: 1, predator: {x: 1, z: 2}, prey: {x: 3, z: 4, r: 0.5}, subdue: {m: "throat_hold", s: 7.36}}}, {at: "2026-12-03T10:00:00Z", predator: HUNTER, carcass_of: PREY, when: "carrion", encounter: {t: 1, predator: {x: 1, z: 2}, prey: {x: 3, z: 4, r: 2}, carcass: {died: 620.1, until: 628.4, left: 3.2}}}]});
    assert.deepEqual(read?.meals[0].encounter.subdue, {m: "throat_hold", s: 7.36});
    assert.deepEqual(read?.meals[1].encounter.carcass, {died: 620.1, until: 628.4, left: 3.2});
});
