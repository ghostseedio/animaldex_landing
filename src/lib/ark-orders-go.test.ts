/**
 * What an animal is told to do is really done, where everybody can see it (26 December 2026): it comes a few steps and looks
 * at you, goes round what stands in its way, leaves the ground when it is told to fly, goes under when it is told to dive, climbs
 * and comes down again. What it can't get to in time ends as that and never as done; what can't be acted at all is seen as
 * "can't", with its film, and told so. Through the live room itself (its start, its mover, its checks, its recorder).
 *
 * The made-up island is `GridTerrain`: a lake round (−20, −20), 8 m wide each way and 2 m deep; a wall at x ∈ [0, 1), z ∈ [−10, 10);
 * a tree at (5.5, −19.5); a steep ramp at x ∈ [10, 14), z ∈ [−40, −30); sea from x = 30.
 */
import assert from "node:assert/strict";
import test from "node:test";

import {AUTOPILOT_POLL_MS} from "@/ark-control/autopilot";
import type {KeptPlace} from "@/ark-control/kept-orders";
import {MemoryStore} from "@/ark-control/memory-store";
import {atALoss, orderPace, orderScript, walkSeconds, type OrderPlan, type OrderStep} from "@/ark-control/order-plans";
import {OrderRecorder, type OrderResult, type ReplayFile, type SinkAnswer} from "@/ark-control/order-recorder";
import {showsAct} from "@/ark-control/order-seen";
import {clearLine, look, lookedSoFar, remembered, wayTo} from "@/ark-control/order-way";
import {Room, type RoomOptions} from "@/ark-control/room";
import type {AnimalFacts} from "@/ark-control/rules";
import {SolidIndex, type Solid} from "@/ark-control/solids";
import {abilitiesOf} from "@/ark-control/species";
import type {Accepted} from "@/ark-control/validate";
import {FakeClock, FakeEngine, GridTerrain, settle, TEST_KEY, USER_A} from "@/lib/ark-control-fixtures";

const ID = "00000000-0000-4000-8000-0000000000d1";
const OPEN = {x: -10, z: -30};
/** On the shore, a step from the lake. */
const SHORE = {x: -20, z: -29.5};
/** On the lake. */
const LAKE = {x: -20, z: -20};

const plan = (over: Partial<OrderPlan> & Pick<OrderPlan, "kind" | "act">): OrderPlan => ({asked: 1, count: 1, give_up_at: null, engine: false, ...over});
const go = (act: string, place?: string) => plan({kind: "goto", act, ...(place ? {place: place as OrderPlan["place"]} : {})});

/** The island with its tree and its wall as things a body meets, not only as cells. */
class Wood extends GridTerrain {
    readonly solids = new SolidIndex([
        {kind: "trunk", id: "tree", y0: 0.5, y1: 9.5, gap: 0, shape: "circle", x: 5.5, z: -19.5, r: 0.35},
    ] as Solid[]);
    /** (The tree itself only: the wide blocked cell round it is the grid's stand-in for one.) */
    cell(x: number, z: number) {
        const c = super.cell(x, z);
        return c && Math.floor(x) === 5 && Math.floor(z) === -20 ? {...c, flags: super.cell(x + 1, z)!.flags, climbTop: 8} : c;
    }
}

type Seen = {poses: Accepted[]; steps: readonly OrderStep[]; result: OrderResult | null; file: ReplayFile | null; unshown: string[]; log: string[]; seconds: number};
type Told = {slug: string; plan: OrderPlan; at?: {x: number; z: number}; terrain?: GridTerrain; layer?: "scene" | "engine"; reportUnshown?: boolean; recorder?: boolean; kept?: {area: "house" | "farm" | "zoo"; box: [number, number, number, number]}; id?: string};

/** One order through the live room, from its claim to its end: what everybody watching saw, and what is told of it. */
async function told(o: Told): Promise<Seen> {
    const at = o.at ?? OPEN;
    const clock = new FakeClock();
    const store = new MemoryStore(clock.now);
    store.ordersOn = true;
    store.addAnimal({id: ID, slug: o.slug, zone: "grassland", area: o.kept?.area ?? null, island: "wild", enclosure: o.kept?.area === "zoo" ? "big_cat-1" : null, owners: [USER_A]});
    const results: OrderResult[] = [];
    let file: ReplayFile | null = null;
    let written = 0;
    const sink = {orderResult: async (_s: string, _o: string, result: OrderResult): Promise<SinkAnswer> => (results.push(result), {ok: true, outcome: "done", replay: "ready"})};
    const recorder = new OrderRecorder({island: "wild", sink, onWritten: (w) => ((file = w.file), written++)});
    const log: string[] = [];
    const [x0, x1, z0, z1] = o.kept?.box ?? [0, 0, 0, 0];
    const keptPlace = (): KeptPlace => ({x: at.x, y: 0.5, z: at.z, reach: 8, bound: "fenced", keep: (x, z) => x >= x0 && x < x1 && z >= z0 && z < z1});
    const options: RoomOptions = {
        island: "wild",
        terrain: o.terrain ?? new GridTerrain("wild"),
        ticketKey: TEST_KEY,
        store,
        engine: new FakeEngine(store),
        now: clock.now,
        epochBase: clock.ms - 5000,
        homeOf: () => ({...at, r: 0.01}),
        orders: true,
        log: (l) => log.push(l),
        ...(o.recorder === false ? {} : {orderRecorder: recorder}),
        ...(o.kept ? {keptPlace} : {})
    };
    const room = new Room(options);
    const poses: Accepted[] = [];
    let steps: readonly OrderStep[] = [];
    const r = room as unknown as {takePose: (s: {motion: {last: Accepted}; auto?: {order?: {run: {steps: readonly OrderStep[]}}}}, w: unknown, now: number, c: unknown) => boolean};
    const orig = r.takePose.bind(room);
    r.takePose = (s, w, now, c) => {
        const ok = orig(s, w, now, c);
        steps = s.auto?.order?.run.steps ?? steps;
        if (ok) poses.push({...s.motion.last});
        return ok;
    };
    store.ordersWaiting.push({orderId: o.id ?? "4242", userId: USER_A, animalId: ID, island: "wild", decision: "accept", layer: o.layer ?? "scene", plan: o.plan, askedMs: clock.ms, ...(o.reportUnshown === false ? {} : {reportUnshown: true as const}), ...(o.kept ? {kept: true as const} : {})});
    clock.advance(AUTOPILOT_POLL_MS);
    room.tick();
    await settle(20);
    let ticks = 0;
    for (; ticks < 1900 && room.sessionCount() > 0; ticks++) {
        clock.advance(100);
        room.tick();
        await settle(1);
    }
    assert.equal(room.sessionCount(), 0, "it ends");
    // (The film is packed on the real clock.)
    for (let i = 0; i < 400 && poses.length > 0 && o.recorder !== false && written === 0; i++) await new Promise((done) => setTimeout(done, 5));
    return {poses, steps, result: results[0] ?? null, file, unshown: store.ordersUnshown, log, seconds: ticks / 10};
}

const moved = (s: Seen) => Math.max(...s.poses.map((p) => Math.hypot(p.x - s.poses[0].x, p.z - s.poses[0].z)));
const high = (s: Seen) => Math.max(...s.poses.map((p) => p.y));
const low = (s: Seen) => Math.min(...s.poses.map((p) => p.y));
const last = (s: Seen) => s.poses[s.poses.length - 1];
function done(s: Seen, what: string) {
    assert.deepEqual([s.result?.ran_to_end ?? "no result", s.result?.by ?? null], [true, null], `${what}: ${JSON.stringify(s.result)} ${s.log.join(" | ")}`);
    assert.deepEqual(s.unshown, [], what);
}

test("come: a few steps, then it looks at you; from every start and every kind that walks", async () => {
    for (const [slug, at] of [["red-fox", OPEN], ["african-elephant", OPEN], ["common-house-gecko", {x: 5, z: 25}], ["red-fox", {x: -1.2, z: 0}]] as const) {
        const s = await told({slug, plan: go("come", "me"), at});
        done(s, slug);
        // (Three body lengths at least, or a metre and a half: a gecko's few steps are a hand wide.)
        assert.ok(moved(s) >= Math.min(1.5, 3 * abilitiesOf(slug).D) && moved(s) < 8, `${slug} comes ${moved(s).toFixed(2)} m`);
        assert.equal(s.steps.at(-1)?.beat, "face", `${slug}: it looks at you at the end`);
    }
});

test("round the wall: a way is found, longer than straight through, and walked without a stop", () => {
    const terrain = new GridTerrain("wild");
    const a = abilitiesOf("red-fox");
    const facts: AnimalFacts = {id: ID, slug: "red-fox", zone: "grassland", area: null, enclosure: null, pen: null};
    const g = {terrain, a, facts};
    const from = {x: -4, z: 5}, to = {x: 6, z: 5, r: 1};
    assert.equal(clearLine(g, from, to), false, "the wall stands between");
    const way = wayTo(g, from, to);
    assert.ok(way && way.via.length > 0 && way.m > 13 && way.m < 22, JSON.stringify(way));
    assert.ok([from, ...way.via, to].every((p, i, all) => i === 0 || clearLine(g, all[i - 1], p)), "clear from one spot to the next");
    // Straight on where nothing stands between; none into the middle of a wall.
    assert.deepEqual(wayTo(g, OPEN, {x: -10, z: -36, r: 1})?.via, []);
    assert.equal(wayTo(g, from, {x: 0.5, z: 5, r: 0.2}), null);
});

test("round the wall in the live room: it gets to the animal it was sent to", async () => {
    // (Its goal is another animal's place: the plan is aimed, the room knows where that one is.)
    const terrain = new GridTerrain("wild");
    const a = abilitiesOf("red-fox");
    const facts: AnimalFacts = {id: ID, slug: "red-fox", zone: "grassland", area: null, enclosure: null, pen: null};
    const steps = orderScript(plan({kind: "goto", act: "approach", target: "plains-zebra", target_animal_id: "00000000-0000-4000-8000-0000000000d2"} as OrderPlan), {
        terrain, a, facts, from: {x: -4, y: 0.5, z: 5, yaw: 0, mode: "ground"}, home: {x: -4, z: 5, r: 20}, slug: "red-fox", orderId: "4242", decision: "accept", yaw: 0, toward: {x: 8, z: 5}
    });
    assert.ok(steps && steps[0].do === "walk" && (steps[0].via?.length ?? 0) > 0, JSON.stringify(steps));
});

test("fly: it leaves the ground, goes round in the air and lands again near where it began", async () => {
    for (const slug of ["domestic-pigeon", "great-egret", "bald-eagle", "monarch-butterfly"]) {
        const s = await told({slug, plan: go("fly")});
        done(s, slug);
        const air = s.poses.filter((p) => p.mode === "air").length / 10;
        assert.ok(air > 4, `${slug}: ${air} s in the air`);
        assert.ok(high(s) > 0.5 + 1.5, `${slug}: up to ${high(s).toFixed(1)} m`);
        assert.equal(last(s).mode, "ground", `${slug}: it is down again`);
        assert.ok(moved(s) < 60, `${slug}: ${moved(s).toFixed(1)} m off`);
    }
    // One that has no wings is never said to have flown.
    const fox = await told({slug: "red-fox", plan: go("fly")});
    assert.equal(fox.result?.did, 0);
    assert.equal(fox.result?.by, "cant");
});

test("swim: into the lake, out and back to the shore; dive: under water for a while, whatever kind of plan says it", async () => {
    const swim = await told({slug: "mallard", plan: go("swim"), at: SHORE});
    done(swim, "mallard");
    assert.ok(swim.poses.filter((p) => p.mode === "paddle").length > 20, "on the water");
    assert.equal(last(swim).mode, "ground", "back on the shore");
    for (const p of [plan({kind: "routine", act: "dive", asked: 2, count: 2}), plan({kind: "own_way", act: "dive"}), go("dive")]) {
        const dive = await told({slug: "sea-otter", plan: p, at: SHORE});
        done(dive, `sea otter, ${p.kind}`);
        const under = dive.poses.filter((q) => q.mode === "swim").length / 10;
        assert.ok(under >= 1, `${p.kind}: ${under} s under water`);
        assert.ok(low(dive) < -0.3, `${p.kind}: down to ${low(dive).toFixed(2)} m`);
    }
    // From the water it floats on, too: it need not walk ashore first.
    const afloat = await told({slug: "mallard", plan: go("swim"), at: LAKE});
    done(afloat, "mallard on the lake");
    assert.ok(afloat.poses.every((p) => p.mode === "paddle"), "it stays on the water");
});

test("climb: up the tree and down again; up high with no hill near: a climber up the tree, a bird on its wings", async () => {
    const near = {x: 2.5, z: -19.5};
    const up = await told({slug: "eastern-gray-squirrel", plan: go("climb"), at: near, terrain: new Wood("wild")});
    done(up, "squirrel");
    assert.ok(up.poses.some((p) => p.mode === "climb"), "on the trunk");
    assert.ok(high(up) > 0.5 + 0.4 && last(up).y < 0.8, `up to ${high(up).toFixed(2)} m, down to ${last(up).y.toFixed(2)} m`);
    const bird = await told({slug: "domestic-pigeon", plan: go("go_to", "high_ground"), at: {x: -10, z: 5}});
    done(bird, "pigeon up high");
    assert.ok(bird.poses.some((p) => p.mode === "air"), "on its wings");
});

test("hide, flee, water: it goes there or away, and does what it went for", async () => {
    const flee = await told({slug: "plains-zebra", plan: go("flee")});
    done(flee, "zebra flees");
    assert.ok(moved(flee) > 10, `${moved(flee).toFixed(1)} m away`);
    const water = await told({slug: "red-fox", plan: go("go_to", "water"), at: {x: -20, z: -36}});
    done(water, "fox to the water");
    assert.ok(Math.hypot(last(water).x - LAKE.x, last(water).z - LAKE.z) < 11, "it stands by the lake");
});

test("too slow to get there: it never sets out for what it can't reach, and what is still on its way at the end is never told as done", async () => {
    // A slug is not sent to a lake it would reach in hours: nothing it could act but its being at a loss.
    const slug = abilitiesOf("banana-slug");
    assert.ok(walkSeconds(slug, 10) > 120, `${walkSeconds(slug, 10).toFixed(0)} s for 10 m`);
    const far = await told({slug: "banana-slug", plan: go("go_to", "water"), at: {x: -10, z: -36}});
    assert.deepEqual([far.result?.by, far.result?.did, far.result?.ran_to_end], ["cant", 0, false]);
    // A walk with a place to arrive at (`must`) that is not over in time is "it took too long".
    const steps = orderScript(go("go_to", "water"), {terrain: new GridTerrain("wild"), a: abilitiesOf("red-fox"), facts: {id: ID, slug: "red-fox", zone: "grassland", area: null, enclosure: null, pen: null}, from: {x: -20, y: 0.5, z: -40, yaw: 0, mode: "ground"}, home: {x: -20, z: -40, r: 1}, slug: "red-fox", orderId: "4242", decision: "accept", yaw: 0});
    assert.ok(steps && steps[0].do === "walk" && steps[0].must && steps[0].most <= 120);
    assert.ok(orderPace(abilitiesOf("red-fox")) < abilitiesOf("red-fox").walk, "an order's walk is a calm one");
});

test("can't: seen at a loss where it stands, with its film, and told as not done; not of an order the engine settles, nor without a film", async () => {
    const asked = go("fly");
    const s = await told({slug: "red-fox", plan: asked});
    assert.deepEqual(s.unshown, [], "it is not a silent 'nobody saw it'");
    assert.deepEqual([s.result?.did, s.result?.by, s.result?.ran_to_end], [0, "cant", false], JSON.stringify(s.result));
    assert.ok(s.seconds > 2 && s.seconds < 12, `${s.seconds} s`);
    assert.ok(moved(s) < 0.6, "it goes nowhere");
    assert.ok(s.file, "a film");
    assert.equal(s.file!.plan.kind, "none", "the film tells no walk that never was");
    assert.equal(s.file!.plan.act, "fly", "and still what it was asked");
    assert.deepEqual([...new Set(s.file!.beats.map((b) => b.beat))].filter((b) => b !== "settle"), ["cannot"]);
    // The engine tells its own; without the report asked for, or with no film kept: exactly as before.
    const engine = await told({slug: "red-fox", plan: asked, layer: "engine"});
    assert.deepEqual([engine.poses.length, engine.result, engine.unshown], [0, null, ["4242"]]);
    const quiet = await told({slug: "red-fox", plan: asked, reportUnshown: false});
    assert.deepEqual([quiet.poses.length, quiet.unshown], [0, []]);
    const filmless = await told({slug: "red-fox", plan: asked, recorder: false});
    assert.deepEqual([filmless.poses.length, filmless.unshown], [0, ["4242"]]);
});

test("can't, at home: an act its rig has no movement for is not a stand told as done", async () => {
    const box: [number, number, number, number] = [-43, -37, -43, -37];
    assert.equal(showsAct("goldfish", "roll"), false);
    const s = await told({slug: "domestic-cat", plan: go("go_to", "water"), at: {x: -40, z: -40}, kept: {area: "house", box}});
    assert.deepEqual([s.result?.by, s.result?.ran_to_end], ["cant", false]);
    assert.ok(s.poses.every((p) => p.x >= box[0] && p.x < box[1] && p.z >= box[2] && p.z < box[3]), "it stays inside its home");
    const come = await told({slug: "domestic-cat", plan: go("come", "me"), at: {x: -40, z: -40}, kept: {area: "house", box}});
    done(come, "a cat at home comes");
    assert.ok(moved(come) > 1 && come.poses.every((p) => p.x >= box[0] && p.x < box[1] && p.z >= box[2] && p.z < box[3]), "inside its home");
});

test("at a loss only where even that can be seen: a fish in its tank can't turn", () => {
    const terrain = new GridTerrain("wild");
    const of = (slug: string, at: {x: number; z: number}) => ({terrain, a: abilitiesOf(slug), facts: {id: ID, slug, zone: "grassland" as const, area: null, enclosure: null, pen: null}, from: {...at, y: 0.5, yaw: 0, mode: "ground" as const}, home: {...at, r: 1}, slug, orderId: "4242", decision: "accept" as const, yaw: 0});
    const fox = atALoss(go("fly"), of("red-fox", OPEN));
    assert.ok(fox && fox.plan.kind === "none" && fox.steps.every((s) => s.beat === "cannot"));
    assert.equal(atALoss(go("fly"), of("goldfish", OPEN)), null, "a fish on dry land");
});

test("one plan looks a fixed amount at most, however hard its way: the room has everybody to steer", () => {
    const kept = remembered(new GridTerrain("wild"));
    let looks = 0;
    while (look(kept)) looks++;
    assert.ok(looks >= 1000 && looks <= 10000, `${looks}`);
    assert.equal(look(kept), false);
    assert.equal(remembered(kept), kept, "one memory for one plan");
    assert.ok(lookedSoFar(kept) >= looks);
});
