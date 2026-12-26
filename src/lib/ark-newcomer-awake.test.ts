/**
 * Its first two hours aboard (the owner, 2026-12-26: an animal a person has just brought aboard is awake for them, whatever
 * its sleep hours say; then it sleeps exactly as before): the rule itself, and the schedule every viewer draws it by.
 */
import assert from "node:assert/strict";
import test from "node:test";
import {poseOnTrip, slotOffset} from "@/ark-scene/behaviour-schedule";
import {newcomerAwake, newcomerHoursOf, NEWCOMER_AWAKE_SECONDS} from "@/ark-scene/sleep-hours";
import {byHours, DAY, drawn, freshWorld, HOUR, isAsleep, iso, poseOf, sleepsFrom, SLEEPY_KIND, SLOT_SECONDS, tripOf, wire, type KitAnimal} from "@/lib/ark-newcomer-fixtures";

const world = freshWorld();
const slotStartOf = (id: string, t: number) => Math.floor((t + slotOffset(id)) / SLOT_SECONDS) * SLOT_SECONDS - slotOffset(id);
/** The fixture's animals, each one of `slugs` arriving at `at` (its own), the rest long aboard. */
const arriving = (slugs: ReadonlySet<string>, at: (i: KitAnimal) => number | null, change: (a: KitAnimal["a"]) => Partial<KitAnimal["a"]> = () => ({})) => {
    const before = wire(change);
    const when = new Map(before.filter((i) => slugs.has(i.a.model_slug)).map((i) => [i.a.id, at(i)]));
    const after = wire((a) => ({...change(a), ...(when.get(a.id) ? {arrived_at: iso(when.get(a.id)!), origin: "arrived" as const} : {})}));
    return after.map((now, k) => ({now, before: before[k], at: when.get(now.a.id) ?? null})).filter((i) => i.at !== null) as Array<{now: KitAnimal; before: KitAnimal; at: number}>;
};

test("the rule: from its arrival for two hours; one born aboard, or with no arrival, has none", () => {
    const at = DAY + 10 * HOUR;
    const hours = newcomerHoursOf({arrived_at: iso(at), origin: "arrived"})!;
    assert.equal(NEWCOMER_AWAKE_SECONDS, 7200);
    assert.deepEqual(hours, {from: at, until: at + 7200});
    assert.deepEqual(newcomerHoursOf({arrived_at: iso(at)}), hours, "an older server sends no origin: it arrived");
    assert.equal(newcomerHoursOf({arrived_at: iso(at), origin: "born"}), null);
    assert.equal(newcomerHoursOf({origin: "arrived"}), null);
    assert.equal(newcomerHoursOf({arrived_at: "not a time", origin: "arrived"}), null);
    for (const [t, up] of [[-1, false], [0, true], [7199, true], [7200, false], [3 * HOUR, false], [23 * HOUR, false], [24 * HOUR + 60, false], [25 * HOUR, false]] as const) assert.equal(newcomerAwake(hours, at + t), up, `${t} s after`);
    // (A slot is read whole from its start: the one it arrives in counts, the one that ended as it came does not.)
    assert.equal(newcomerAwake(hours, at - SLOT_SECONDS + 1, SLOT_SECONDS), true);
    assert.equal(newcomerAwake(hours, at - SLOT_SECONDS, SLOT_SECONDS), false);
    assert.equal(newcomerAwake(null, at), false);
});

/** Two hours up from its arrival, then an ordinary going to sleep, with no jump anywhere on the way. */
function twoHoursUp(i: {now: KitAnimal; before: KitAnimal; at: number}): void {
    const {now, before, at} = i;
    const name = `${now.a.model_slug} (${now.a.activity})`;
    const first = slotStartOf(now.a.id, at);
    assert.equal(byHours(before, first), false, `${name} came in its sleep hours`);
    let start = first;
    for (; start < at + NEWCOMER_AWAKE_SECONDS; start += SLOT_SECONDS) {
        const trip = tripOf(world, now, start + 0.5);
        assert.ok(!isAsleep(trip), `${name} ${trip.doing} ${Math.round(start - at)} s after it came`);
        const end = poseOnTrip(world, trip, trip.end - 0.001);
        const next = poseOf(world, now, trip.end);
        const gap = Math.hypot(next.x - end.x, next.y - end.y, next.z - end.z);
        assert.ok(gap < 0.3, `${name} jumps ${gap.toFixed(2)} m ${Math.round(trip.end - at)} s after it came`);
    }
    // The slot its two hours end in is lived out; the next one takes it to its roost, and it sleeps there.
    assert.ok(start - (at + NEWCOMER_AWAKE_SECONDS) < SLOT_SECONDS);
    const home = tripOf(world, now, start + 0.5);
    assert.equal(home.doing, "to_roost", `${name} goes to its roost`);
    const bed = tripOf(world, now, start + SLOT_SECONDS + 0.5);
    assert.ok(bed.doing === "sleep" || (now.animal.group && bed.doing === "watch"), `${name} sleeps then (${bed.doing})`);
    const a = poseOnTrip(world, home, home.end - 0.001);
    const b = poseOnTrip(world, bed, bed.start);
    assert.ok(Math.hypot(b.x - a.x, b.y - a.y, b.z - a.z) < 0.3, `${name} is at its roost before it sleeps`);
    assert.ok(tripOf(world, before, start + 0.5).doing === "sleep" || before.animal.group, `${name} would have been asleep`);
}

test("a night animal that comes by day is up for two hours, then goes to its roost and sleeps", () => {
    const list = arriving(new Set(["barn-owl", "fennec-fox", "african-lion", "american-alligator"]), () => DAY + 10 * HOUR + 433);
    assert.ok(list.length >= 6);
    list.forEach(twoHoursUp);
});

test("one active at any hour that comes in a bout of its own sleep is up for two hours, then sleeps", () => {
    const slugs = new Set(["harbor-seal", "african-bush-elephant", "arctic-fox"]);
    const list = arriving(slugs, (i) => sleepsFrom(i), (a) => (slugs.has(a.model_slug) ? {activity: "any", species_profile_id: SLEEPY_KIND, kind_species_profile_id: null} : {}));
    assert.ok(list.length >= 4, `${list.length} have a long bout`);
    list.forEach(twoHoursUp);
});

test("a window over midnight: a day animal that comes at 23:10 is up until 01:10", () => {
    const list = arriving(new Set(["grey-heron", "meerkat", "dromedary-camel"]), () => DAY + 23 * HOUR + 600);
    assert.ok(list.length >= 6);
    list.forEach(twoHoursUp);
});

test("the same for every viewer and frame: a world of its own, asked in another order, gives the same trips and poses", () => {
    const at = DAY + 10 * HOUR + 433;
    const mine = arriving(new Set(["barn-owl", "fennec-fox"]), () => at);
    const theirs = arriving(new Set(["barn-owl", "fennec-fox"]), () => at);
    const other = freshWorld();
    const times = Array.from({length: 24}, (_, k) => at - 90 + k * 331);
    const back = new Map<string, unknown>();
    for (const t of [...times].reverse()) for (const i of theirs) back.set(`${i.now.a.id}@${t}`, [tripOf(other, i.now, t), poseOf(other, i.now, t)]);
    for (const t of times) for (const i of mine) assert.deepEqual([tripOf(world, i.now, t), poseOf(world, i.now, t)], back.get(`${i.now.a.id}@${t}`), `${i.now.a.model_slug} at ${t - at}`);
});

test("one born aboard sleeps, whatever its birthday; one that came 3, 23 or 25 hours ago is where it always was", () => {
    const slugs = new Set(["barn-owl", "african-lion", "grey-heron", "roe-deer", "atlantic-puffin"]);
    const now = DAY + 12 * HOUR + 211;
    const old = wire();
    const born = wire((a) => (slugs.has(a.model_slug) ? {arrived_at: iso(now - 600), origin: "born"} : {}));
    old.forEach((i, k) => slugs.has(i.a.model_slug) && assert.deepEqual(drawn(tripOf(world, born[k], now)), drawn(tripOf(world, i, now)), `${i.a.model_slug} born`));
    let checked = 0;
    for (const ago of [3, 23, 25]) {
        const came = wire((a) => (slugs.has(a.model_slug) ? {arrived_at: iso(now - ago * HOUR), origin: "arrived"} : {}));
        old.forEach((i, k) => {
            if (!slugs.has(i.a.model_slug)) return;
            // (Now, and what is ahead of it: its next night too.)
            for (const t of [now, now + 700, now + 1.5 * HOUR, now + 9 * HOUR]) {
                assert.deepEqual(drawn(tripOf(world, came[k], t)), drawn(tripOf(world, i, t)), `${i.a.model_slug} came ${ago} h ago, ${t - now} s on`);
                checked++;
            }
        });
    }
    assert.ok(checked > 200, `${checked}`);
});
