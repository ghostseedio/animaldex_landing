/**
 * COURTSHIP and CONTESTS (lane STRUGGLE, 2026-12-03): the record's `courting` and `contest` rows (AnimalDex
 * courtship-choice.ts, read by migration 20270111140000) said and acted: the male's display in his kind's recipe,
 * then her acceptance or walk-away as the row says; the rivals' clash, then the loser leaving.
 */
import assert from "node:assert/strict";
import test from "node:test";
import {contestActs, courtActs, courtItems, courtText} from "@/ark-scene/live/court-lines";
import {courtPlan, courtPoseAt, courtRecipeOf, LiveCourts, type CourtBody} from "@/ark-scene/live-courts";
import {ARK_LIVE_ENGLISH} from "@/lib/ark-live-words";

const MALE = "0000c0c0-0000-4000-8000-000000000001";
const FEMALE = "0000c0c0-0000-4000-8000-000000000002";
const RIVAL = "0000c0c0-0000-4000-8000-000000000003";
const animal = (id: string) => ({id, name: "Red Deer", species_profile_id: "5bec1e50-0000-4000-8000-000000000001", model_slug: "red-deer", zone: "temperate_forest"});
const rows = [
    {id: 11, kind: "courting", at: "2026-12-03T10:00:00Z", animal: animal(MALE), other: animal(FEMALE), court: {until: 623.4, accepted: false, attempt: 1}},
    {id: 12, kind: "courting", at: "2026-12-03T10:01:00Z", animal: animal(MALE), other: animal(FEMALE), court: {until: 625.4, accepted: true, attempt: 2, rebond: true}},
    {id: 13, kind: "contest", at: "2026-12-03T10:00:00Z", animal: animal(MALE), contest: {rivals: [RIVAL], system: "rut"}},
    {id: 14, kind: "contest", at: "2026-12-03T10:00:00Z", animal: animal(MALE), contest: {rivals: [], system: "rut"}},
    {id: 15, kind: "courting", at: "2026-12-03T10:00:00Z", animal: animal(MALE), other: animal(FEMALE)}
];
const text = {live: ARK_LIVE_ENGLISH, replay: {a: "a {animal}", an: "an {animal}"}} as unknown as Parameters<typeof courtText>[1];

test("court-lines: the rows read as the engine writes them; a row without its fields is not acted", () => {
    const courts = courtActs(rows, 0);
    assert.equal(courts.length, 2);
    assert.deepEqual([courts[0].male, courts[0].female, courts[0].accepted, courts[1].accepted, courts[1].rebond, courts[1].attempt], [MALE, FEMALE, false, true, true, 2]);
    assert.ok(courts[0].t0 > Date.parse(rows[0].at) / 1000, "held as the meals are");
    const contests = contestActs(rows, 0);
    assert.equal(contests.length, 1);
    assert.deepEqual([contests[0].winner, contests[0].rivals, contests[0].system], [MALE, [RIVAL], "rut"]);
});

test("court-lines: said as 'is courting' (the seen lines' translated word), 'again' for a pair bred before, 'won a rut contest'", () => {
    const items = courtItems(rows, 0, () => false);
    const said = items.map((item) => courtText(item, text));
    assert.deepEqual(said, ["A Red Deer is courting", "A Red Deer is courting its mate again", "A Red Deer won a rut contest"]);
    assert.equal(items[0].focus.animalId, MALE);
    assert.equal(courtText({animal: "Sage Grouse", say: "contest", court: {system: "lek", rivals: 3}}, text), "A Sage Grouse won the lek against 3 rivals");
    assert.equal(courtText({animal: "Red Deer"}, text), null);
});

const a: CourtBody = {x: 0, z: 0, base: 0, yaw: 0, length: 2};
const b: CourtBody = {x: 12, z: 3, base: 0, yaw: 0, length: 1.8};

test("courtPlan: he comes to her and displays in his kind's recipe; accepted, she comes to him; refused, she walks away", () => {
    assert.equal(courtRecipeOf("red-deer", "court"), "court_display");
    assert.equal(courtRecipeOf("red-crowned-crane", "court"), "court_dance");
    assert.equal(courtRecipeOf("red-deer", "contest", "rut"), "antler_clash");
    assert.equal(courtRecipeOf("bighorn-sheep", "contest", "rut"), "horn_clash");
    for (const accepted of [true, false]) {
        const plan = courtPlan({kind: "court", recipe: "court_display", accepted, a, b, walkA: 1, walkB: 1, runB: 4, seed: "s"});
        assert.ok(plan.seconds > 15 && plan.seconds < 90, `${plan.seconds}`);
        const states = plan.phases.map((p) => p.a.state);
        assert.ok(states.includes("display"), "his display");
        // (She waits where she is while he comes to her.)
        assert.deepEqual(plan.phases[0].b.from, plan.phases[0].b.to);
        const end = courtPoseAt(plan, plan.seconds, {a, b})!;
        const apart = Math.hypot(end.a.x - end.b.x, end.a.z - end.b.z);
        if (accepted) assert.ok(apart < 1.5, `together: ${apart}`);
        else assert.ok(apart > 8, `walked away: ${apart}`);
        assert.deepEqual(courtPlan({kind: "court", recipe: "court_display", accepted, a, b, walkA: 1, walkB: 1, runB: 4, seed: "s"}), plan, "pure");
    }
});

test("courtPlan: a rut clash, then the rival leaves and the winner calls; a lek side by side", () => {
    const plan = courtPlan({kind: "contest", recipe: "antler_clash", system: "rut", a, b, walkA: 1, walkB: 1, runB: 5, seed: "c"});
    const states = plan.phases.map((p) => p.a.state);
    assert.ok(states.includes("fight"));
    const flee = plan.phases.findIndex((p) => p.b.state === "run");
    assert.ok(flee > 0 && plan.phases.slice(0, flee).some((p) => p.a.state === "fight"), "the clash first, then the rival runs");
    assert.equal(plan.phases[plan.phases.length - 1].a.state, "call");
    const end = courtPoseAt(plan, plan.seconds, {a, b})!;
    assert.ok(Math.hypot(end.a.x - end.b.x, end.a.z - end.b.z) > 6);
    const lek = courtPlan({kind: "contest", recipe: "strut_display", system: "lek", a, b, walkA: 1, walkB: 1, runB: 5, seed: "l"});
    assert.ok(lek.phases.some((p) => p.a.state === "display" && p.b.state === "display"), "both display");
});

test("LiveCourts: acts the two from the record's step, hands them back to their days after", () => {
    type E = {id: string; act: unknown};
    const m: E = {id: MALE, act: null};
    const f: E = {id: FEMALE, act: null};
    const live = new LiveCourts<E>({
        find: (id) => (id === MALE ? m : id === FEMALE ? f : null),
        at: (e) => (e === m ? a : b),
        slug: () => "red-deer",
        ground: () => 0,
        walk: () => 1,
        run: () => 4,
        setAct: (e, pose) => {
            e.act = pose;
        },
        busy: () => false
    });
    const [court] = courtActs(rows, 0);
    live.addCourts([court]);
    live.step(court.t0 - 1);
    assert.equal(m.act, null);
    live.step(court.t0 + 1);
    assert.ok(m.act && f.act);
    assert.equal((m.act as {court?: boolean}).court, true);
    const seconds = live.debug()[0].seconds!;
    for (let t = 1; t < seconds + 20; t += 1) live.step(court.t0 + t);
    assert.equal(m.act, null);
    assert.equal(live.size, 0);
});

test("LiveCourts: an open window's display again while both are in view, her answer once at its close", () => {
    type E = {id: string; act: unknown};
    const m: E = {id: MALE, act: null};
    const f: E = {id: FEMALE, act: null};
    let seen = true;
    const T0 = 1_800_000_000;
    const live = new LiveCourts<E>({
        find: (id) => (id === MALE ? m : id === FEMALE ? f : null),
        at: (e) => (e === m ? a : b),
        slug: () => "red-deer",
        ground: () => 0,
        walk: () => 1,
        run: () => 4,
        setAct: (e, pose) => {
            e.act = pose;
        },
        busy: () => false,
        inView: () => seen,
        // (Ark day d starts d × 1000 s after T0 here: the window closes 2,000 s after the record.)
        dayEpoch: (day) => T0 + day * 1000
    });
    live.addCourts([{key: "courting:1", male: MALE, female: FEMALE, t0: T0, accepted: false, attempt: 1, rebond: false, until: 2}]);
    const rounds: Array<{round: number; final: boolean}> = [];
    let last = -1;
    for (let t = 0; t <= 2400; t++) {
        if (t === 700) seen = false;
        if (t === 1300) seen = true;
        live.step(T0 + t);
        const d = live.debug()[0];
        if (d && d.seconds !== null && d.round !== last) {
            rounds.push({round: d.round, final: d.final});
            last = d.round;
        }
    }
    // The record's own display, repeats every COURT_REPEAT after (none while out of view), the answer at the close.
    assert.ok(rounds.length >= 3, JSON.stringify(rounds));
    assert.equal(rounds[0].final, false);
    assert.equal(rounds[rounds.length - 1].final, true);
    assert.equal(rounds.filter((r) => r.final).length, 1);
    assert.equal(live.size, 0, "over after the answer");
    // A window too short to repeat in: all in one at the record.
    const once = new LiveCourts<E>({find: (id) => (id === MALE ? m : f), at: (e) => (e === m ? a : b), slug: () => "red-deer", ground: () => 0, walk: () => 1, run: () => 4, setAct: () => {}, busy: () => false, dayEpoch: (day) => T0 + day * 1000});
    once.addCourts([{key: "courting:2", male: MALE, female: FEMALE, t0: T0, accepted: true, attempt: 1, rebond: false, until: 0.1}]);
    assert.equal(once.debug()[0].final, true);
});

test("arkCourtsRecorded: the scene's own courtships give way within an Ark day of a courting row, and only then", async () => {
    const {arkCourtsRecorded, setArkCourtTimes} = await import("@/ark-scene/behaviour-recipes");
    setArkCourtTimes([]);
    assert.equal(arkCourtsRecorded(1000), false);
    setArkCourtTimes([1000]);
    assert.equal(arkCourtsRecorded(999), false);
    assert.equal(arkCourtsRecorded(1000 + 3000), true);
    assert.equal(arkCourtsRecorded(1000 + 3400), false);
    setArkCourtTimes([]);
});
