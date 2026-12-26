/**
 * Its first two hours aboard are its own alone (the owner, 2026-12-26): a flock's leader that has just come wakes nobody, a
 * member that has just come is up among sleepers, and with no newcomer aboard every schedule is what it was.
 */
import assert from "node:assert/strict";
import test, {after} from "node:test";
import {awakeAt, awakeIn} from "@/ark-scene/behaviour-schedule";
import {DAY, drawn, FIXTURE, freshWorld, HOUR, hoursAt, isAsleep, iso, SLOT_SECONDS, tripOf, wire} from "@/lib/ark-newcomer-fixtures";

const flows = globalThis as {__arkFlows?: boolean};
after(() => delete flows.__arkFlows);

/** The fixture's groups of three and more, by their leader's place in the list. */
const groups = (() => {
    const items = wire();
    const by = new Map<string, number[]>();
    items.forEach((i, k) => i.animal.group && by.set(i.animal.group.leader.id, [...(by.get(i.animal.group.leader.id) ?? []), k]));
    return Array.from(by.entries()).map(([leader, members]) => ({leader: items.findIndex((i) => i.a.id === leader), members, slug: items.find((i) => i.a.id === leader)!.a.model_slug, activity: items.find((i) => i.a.id === leader)!.a.activity})).filter((g) => g.members.length >= 2);
})();
/** A time in the middle of its kind's sleep. */
const sleepTime = (activity: string | null | undefined): number | null => (activity === "nocturnal" ? DAY + 10 * HOUR : activity === "diurnal" || !activity ? DAY + 23 * HOUR + 1200 : activity === "crepuscular" ? DAY + 23 * HOUR + 1200 : null);

for (const on of [false, true]) {
    test(`a flock${on ? " (behaviour flows on)" : ""}: its leader just come is up alone, the others sleep on as they did; a member just come, the same`, () => {
        flows.__arkFlows = on;
        const world = freshWorld();
        const plainWorld = freshWorld();
        const plain = wire();
        let up = 0;
        let sleepers = 0;
        for (const group of groups) {
            const at = sleepTime(group.activity);
            if (at === null) continue;
            for (const newcomer of [group.leader, group.members[0]]) {
                const items = wire((a) => (a.id === plain[newcomer].a.id ? {arrived_at: iso(at), origin: "arrived"} : {}));
                for (let t: number = at + 60; t < at + 2 * HOUR; t += 23 * 60) {
                    for (const k of [group.leader, ...group.members]) {
                        const trip = tripOf(world, items[k], t);
                        if (k === newcomer) {
                            if (items[k].profile.move !== "sessile") assert.ok(!isAsleep(trip), `${group.slug} up at ${t - at}: ${trip.doing}`);
                            up++;
                        } else {
                            assert.deepEqual(drawn(trip), drawn(tripOf(plainWorld, plain[k], t)), `${group.slug}: another of its flock is as it was at ${t - at}`);
                            if (isAsleep(trip)) sleepers++;
                        }
                    }
                }
            }
        }
        flows.__arkFlows = false;
        assert.ok(up > 40 && sleepers > 100, `${up} up, ${sleepers} asleep beside them`);
    });
}

test("with no newcomer aboard every animal's day is the same as with no arrival known at all", () => {
    const world = freshWorld();
    const plainWorld = freshWorld();
    const items = wire();
    const plain = wire();
    for (const i of plain) i.animal.newcomer = null;
    assert.ok(items.filter((i) => i.animal.newcomer).length > 80, "the fixture's animals came aboard, weeks ago");
    let checked = 0;
    for (let k = 0; k < items.length; k++) {
        for (const h of [1.2, 6.4, 9.1, 12.7, 17.9, 21.3]) {
            assert.deepEqual(drawn(tripOf(world, items[k], DAY + h * HOUR)), drawn(tripOf(plainWorld, plain[k], DAY + h * HOUR)), items[k].a.model_slug);
            checked++;
        }
        for (let s = 0; s < 1080; s++) {
            const start = DAY + s * SLOT_SECONDS;
            assert.equal(awakeIn(items[k].profile, items[k].a.activity, items[k].animal, start, hoursAt), awakeAt(items[k].profile, items[k].a.activity, hoursAt(start), items[k].animal.sleep));
        }
    }
    assert.equal(checked, FIXTURE.length * 6);
});
