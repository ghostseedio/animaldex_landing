import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import path from "node:path";
import test from "node:test";
import fixtureV2 from "@/ark-scene/fixtures/snapshot-v2.json";
import fixtureEvents from "@/ark-scene/fixtures/events.json";
import {behaviourProfile} from "@/ark-scene/behaviour-profile";
import {drawnRecipeAt, flightSpan, forgetSchedules, groupSpread, pairMeetingsAt, poseOnTrip, rangeReach, slotPlanAt, slotPlanKnown, spaceHomes, stayIsFeeding, tripAt, warmSlotPlan, wireThreats, SLOT_SECONDS, type ArkDoing, type ScheduleAnimal} from "@/ark-scene/behaviour-schedule";
import {drinkArrival, DRINK_MOMENT_SECONDS, EATING, FLIGHT_MOMENT_SECONDS, MOMENT_WINDOW_SECONDS, momentKind, pickMoment, planOf, scheduleFed, scheduleStatus, slotStartIn, type MomentSubject} from "@/ark-scene/animal-status";
import {eats} from "@/ark-scene/food-links";
import {placeAnimals} from "@/ark-scene/placement";
import {TEMPLATES} from "@/ark-scene/recipe-templates";
import {decodeArkSnapshot} from "@/ark-scene/snapshot";
import {displayLength} from "@/ark-scene/sizes";
import {sceneSampler} from "@/ark-scene/world-sampler";
import {scheduleWorld} from "@/ark-scene/behaviour-schedule";
import type {ArkAnimal} from "@/ark-scene/types";
import {decodeArkEvents} from "./ark-life";
import {ArkLiveLog, ArkSeenMemory, arkLiveLineText, arkNowItems, type ArkLiveText} from "./ark-live-log";
import {ARK_LIVE_ENGLISH} from "./ark-live-words";
import {
    ARK_ACTIVITIES,
    ARK_ACTIVITY_ENGLISH,
    ARK_CARD_ENGLISH,
    ARK_ENERGY_FLOOR,
    ARK_FED_FLOOR,
    arkActivityKey,
    arkBarTone,
    arkEnergy,
    arkFed,
    arkFedRates,
    arkFeeder,
    arkOriginEntry,
    arkRecipeActivity,
    arkRecordNotesFromEvents,
    arkRecordNoteFromLife,
    arkStatusBars,
    arkStatusForHost,
    arkStatusLog,
    arkStatusText,
    arkStatusWords,
    type ArkAnimalStatus,
    type ArkStatusLogEntry
} from "./ark-animal-status";

const english = JSON.parse(readFileSync(path.join(__dirname, "..", "data", "locales", "en.json"), "utf8")).ark;
const snapshot = decodeArkSnapshot(fixtureV2)!;

// MARK: Words

test("English: the activity and card words in en.json are the ones the embed falls back to", () => {
    assert.deepEqual(english.activity, ARK_ACTIVITY_ENGLISH);
    // The carers' line (decision 418) falls back in the card's lazy block (`ark-time-left.tsx`), not in the static
    // ARK_CARD_ENGLISH (the page's static JavaScript is budgeted); en.json holds the same English.
    const {caredOwner, caredFarmer, caredKeeper, ...card} = english.card;
    assert.deepEqual(card, ARK_CARD_ENGLISH);
    assert.deepEqual([caredOwner, caredFarmer, caredKeeper], ["Cared for by its owner", "Cared for by the farmer", "Cared for by a keeper"]);
    for (const key of ARK_ACTIVITIES) assert.ok(typeof english.activity[key] === "string" && english.activity[key].trim(), `ark.activity.${key}`);
});

// MARK: The mapping

const DOINGS: ArkDoing[] = ["sleep", "to_roost", "watch", "rest", "wander", "forage", "graze", "browse", "drink", "perch", "fly", "soar", "swim", "breathe", "dive", "bask", "burrow", "climb", "groom", "hide", "visit_flowers", "circle_light", "crawl", "stalk", "play", "idle"];

test("every doing and every recipe of the schedule has its own words (none falls to 'out and about')", () => {
    for (const doing of DOINGS) assert.notEqual(arkActivityKey({doing}), "about", doing);
    for (const id of Object.keys(TEMPLATES)) {
        const doing = (TEMPLATES as Record<string, {doing: string}>)[id].doing;
        const key = arkActivityKey({doing, recipe: id});
        assert.ok((ARK_ACTIVITIES as readonly string[]).includes(key), `${id} → ${key}`);
        assert.notEqual(key, "about", id);
    }
});

test("the mapping: hunting and sleep first, a recipe says more than its doing, on the way to water, off the schedule", () => {
    assert.equal(arkActivityKey({doing: "forage", hunting: true}), "hunting");
    assert.equal(arkActivityKey({doing: "sleep", recipe: "incubate_sit"}), "sleeping");
    assert.equal(arkActivityKey({doing: "rest", recipe: "incubate_sit"}), "eggs");
    assert.equal(arkActivityKey({doing: "forage", recipe: "nest_build"}), "nest");
    assert.equal(arkActivityKey({doing: "forage", recipe: "wade_spear"}), "fishing");
    assert.equal(arkActivityKey({doing: "drink", travelling: true}), "toWater");
    assert.equal(arkActivityKey({doing: "drink"}), "drinking");
    assert.equal(arkActivityKey({doing: "watch", wary: true}), "wary");
    assert.equal(arkActivityKey({doing: "forage", feeding: true}), "feeding");
    assert.equal(arkActivityKey({doing: "to_roost", feeding: true}), "home");
    // The schedule's stalk is never "hunting" (card truth, 2026-11-13): visual only, nothing is chosen or caught. Held still where
    // it goes (in the water) it waits for prey; creeping on the ground, or on its way, it is on the prowl. "Hunting" is
    // the server's encounter hunt alone.
    assert.equal(arkActivityKey({doing: "stalk"}), "prowling");
    assert.equal(arkActivityKey({doing: "stalk", still: true}), "waiting");
    assert.equal(arkActivityKey({doing: "stalk", still: true, travelling: true}), "prowling");
    assert.equal(arkActivityKey({doing: "stalk", still: true, hunting: true}), "hunting");
    assert.equal(arkActivityKey({doing: "rest", still: true}), "resting", "still says nothing of anything but a stalk");
    assert.equal(arkActivityKey({doing: "graze"}), "grazing");
    assert.equal(arkActivityKey({doing: "graze", flyer: true}), "food", "a seed-eating bird looks for food");
    assert.equal(arkActivityKey({doing: null, asleep: true}), "sleeping");
    assert.equal(arkActivityKey({doing: null, airborne: true}), "flying");
    assert.equal(arkActivityKey({doing: null}), "about");
});

// MARK: The schedule (the fixture's animals, wired as the scene wires them)

const world = scheduleWorld(sceneSampler());
const places = placeAnimals(snapshot.animals);
const SEA = new Set(["coral_reef", "open_ocean"]);
const GROUPED = new Set(["herd", "flock", "school", "troop", "pack", "group", "colony", "swarm"]);
const hoursAt = (epoch: number) => (((epoch / 3600) % 24) + 24) % 24;
type Item = {a: ArkAnimal; animal: ScheduleAnimal; subject: MomentSubject};

function wire(): Item[] {
    const items = snapshot.animals.map((a) => {
        const p = places.get(a.id)!;
        const profile = behaviourProfile(a.model_slug);
        const animal: ScheduleAnimal = {id: a.id, zone: a.zone, home: {x: p.x, y: p.ground, z: p.z}, length: displayLength(a), sea: SEA.has(a.zone), young: a.origin === "born"};
        return {a, animal, profile};
    });
    const byId = new Map(items.map((i) => [i.a.id, i]));
    const sizes = new Map<string, number>();
    for (const i of items) {
        const lead = places.get(i.a.id)!.leader;
        if (lead && lead !== i.a.id) sizes.set(lead, (sizes.get(lead) ?? 1) + 1);
    }
    for (const i of items) {
        const place = places.get(i.a.id)!;
        const leader = place.leader && place.leader !== i.a.id ? byId.get(place.leader) : null;
        if (leader && leader.a.model_slug === i.a.model_slug && GROUPED.has(i.profile.social)) i.animal.group = {leader: leader.animal, profile: leader.profile, activity: leader.a.activity, rank: Math.max(place.rank ?? 1, 1), size: sizes.get(leader.a.id) ?? 2};
    }
    const radius = new Map(items.map((i) => [i.a.id, rangeReach(i.profile, i.animal) + (sizes.has(i.a.id) ? groupSpread(i.animal.length, sizes.get(i.a.id)!) : 0)]));
    const spaced = spaceHomes(
        items.filter((i) => !i.animal.group).map((i) => ({id: i.a.id, slug: i.a.model_slug, home: i.animal.home, length: i.animal.length, walkable: (x: number, z: number) => (i.profile.move === "swim" || i.profile.seabed ? world.nav.swimmable(x, z, 0.5) : world.nav.walkable(x, z))})),
        eats,
        (id) => radius.get(id) ?? 3
    );
    for (const i of items) {
        const moved = spaced.get(i.a.id);
        if (!moved) continue;
        i.animal.home = {x: moved.home.x, y: Math.max(world.sampler.heightAt(moved.home.x, moved.home.z), 0), z: moved.home.z};
        i.animal.range = moved.range;
        i.animal.prey = moved.prey;
    }
    wireThreats(items.map((i) => ({slug: i.a.model_slug, animal: i.animal, profile: i.profile, activity: i.a.activity})), eats);
    return items.map((i) => ({a: i.a, animal: i.animal, subject: {id: i.a.id, world, profile: i.profile, animalAt: () => i.animal, activity: i.a.activity, hoursAt, young: Boolean(i.animal.young), leads: sizes.get(i.a.id) ?? 0, surfaces: i.profile.breathes && SEA.has(i.a.zone)}}));
}
const items = wire();
const DAY = Math.floor(Date.UTC(2026, 10, 12) / 1000);
const MOMENTS = [DAY + 6.5 * 3600, DAY + 12 * 3600 + 17, DAY + 19.25 * 3600, DAY + 23 * 3600 + 41];

/** What a slot's lines may say (truth rule, lane ark-activities): its goal; a flight slot waiting, flying, then down. */
function slotSays(i: Item, at: number): Set<string> {
    const plan = slotPlanAt(world, i.subject.profile, i.animal, at, hoursAt, i.a.activity);
    const key = arkActivityKey({doing: plan.doing, recipe: plan.recipe, wary: plan.wary, flyer: i.subject.profile.move === "fly", still: plan.still});
    return new Set(key === "flying" ? ["flying", "resting", "food"] : [key]);
}

test("the status is a pure function of the clock and the animal: the same on two runs, and it says what its trip is", () => {
    const run = () => items.flatMap((i) => MOMENTS.map((t) => scheduleStatus(i.subject, t, {trip: tripAt(world, i.subject.profile, i.animal, t, hoursAt, i.a.activity)})));
    forgetSchedules();
    const first = run();
    forgetSchedules();
    const second = run();
    assert.deepEqual(second, first);
    // Its activity is its trip's (the one the scene draws), and its log only its own earlier slots.
    for (const i of items) {
        for (const t of MOMENTS) {
            const trip = tripAt(world, i.subject.profile, i.animal, t, hoursAt, i.a.activity);
            const status = scheduleStatus(i.subject, t, {trip});
            const still = planOf(i.subject, t).still;
            const settled = arkActivityKey({doing: trip.doing, recipe: trip.recipe, flyer: i.subject.profile.move === "fly", still});
            // (Truth rule: what its pose plays now, a pair's meeting or its stay's episode, says more than its goal; a flight
            // slot is "flying" only while its trip has it in the air, else resting where it waits or what it does where it
            // came down; a flyer in the air on a settled slot is flying.)
            const drawn = arkRecipeActivity(drawnRecipeAt(world, trip, t)?.recipe);
            const span = flightSpan(trip);
            const aloft = Boolean(span && t >= span.from && t < span.to);
            const expected = drawn ?? (settled === "flying" ? (aloft ? "flying" : span && t >= span.to ? (stayIsFeeding(trip) ? "food" : "resting") : "resting") : null);
            if (expected) assert.equal(status.activity, expected, `${i.a.model_slug} at ${t}: drawn ${drawn}, flight ${JSON.stringify(span)}`);
            else assert.ok(status.activity === settled || status.activity === "wary" || (status.activity === "toWater" && trip.doing === "drink") || (status.activity === "prowling" && settled === "waiting") || (status.activity === "flying" && aloft), `${i.a.model_slug} at ${t}: ${status.activity} vs its trip's ${trip.doing}/${trip.recipe}`);
            assert.ok(status.since <= t && status.since > t - 11 * SLOT_SECONDS);
            for (const entry of status.log) {
                assert.equal(entry.source, "schedule");
                assert.ok(entry.at / 1000 < status.since + 0.001, "older than what it is doing now");
                // Each line is what its slot was for (a flight slot as it flew), or a pair's meeting it had then.
                const at = entry.at / 1000;
                const met = pairMeetingsAt(world, i.subject.profile, i.animal, at - 0.01, at + 0.01, hoursAt, i.a.activity).some((m) => arkRecipeActivity(m.recipe) === entry.activity);
                const after = pairMeetingsAt(world, i.subject.profile, i.animal, at - 200, at, hoursAt, i.a.activity).some((m) => Math.abs(m.t1 - at) < 0.01);
                assert.ok(met || slotSays(i, at + 0.01).has(entry.activity!) || (after && slotSays(i, at - 0.01).has(entry.activity!)), `${i.a.model_slug}: ${entry.activity} at ${at}`);
            }
            if (status.goal?.kind === "wakes") assert.equal(trip.doing, "sleep");
            if (status.goal) assert.ok(status.goal.at > t - SLOT_SECONDS);
        }
    }
});

test("a stalk says what the body does (card truth, 2026-11-13): held still in the water it waits for prey, moving it is on the prowl", () => {
    // Every stalk slot of the fixture's animals over a day and a night: a still one's stay never moves it from where it
    // arrives (the owner's electric eel: "hunting" and not moving), and once there the card says it is waiting; a moving
    // one creeps, and the card says it is on the prowl. Never "hunting".
    forgetSchedules();
    let still = 0;
    let moving = 0;
    const kinds = new Set<string>();
    for (const i of items) {
        if (!(i.subject.profile.weights.stalk ?? 0)) continue;
        for (let t = DAY; t < DAY + 86_400; t += SLOT_SECONDS) {
            const plan = planOf(i.subject, t);
            if (plan.doing !== "stalk") continue;
            const trip = tripAt(world, i.subject.profile, i.animal, t, hoursAt, i.a.activity);
            if (trip.doing !== "stalk") continue;
            const spread = Math.max(0, ...trip.stay.map((b) => Math.hypot(b.x - trip.to.x, b.z - trip.to.z)));
            const settled = scheduleStatus(i.subject, Math.min(Math.max(trip.arrive + 1, t), trip.end - 1), {trip});
            if (plan.still) {
                still++;
                kinds.add(i.a.model_slug);
                assert.ok(spread < 1e-6, `${i.a.model_slug}: a still stalk holds still (${spread.toFixed(2)} m)`);
                assert.equal(settled.activity, "waiting", i.a.model_slug);
            } else {
                moving++;
                assert.equal(settled.activity, "prowling", i.a.model_slug);
            }
            assert.notEqual(settled.activity, "hunting");
        }
    }
    assert.ok(still > 0 && moving > 0, `the fixture has both kinds of stalk (still ${still}, moving ${moving})`);
});

test("PERF 12-18: the slot plans worked out ahead (warmSlotPlan) are those pickMoment works out cold: the same moments", () => {
    const windows = Array.from({length: 120}, (_, k) => Math.floor((DAY + 9 * 3600) / MOMENT_WINDOW_SECONDS) + k);
    const subjects = items.map((i) => i.subject);
    forgetSchedules();
    const cold = windows.map((w) => pickMoment(w, subjects));
    forgetSchedules();
    // (As the scene's moments hold works them out, `index.ts` warmMoments: each window's start and end, a slot starting in it ±0.5 s.)
    let warmed = 0;
    for (const w of windows) {
        const start = w * MOMENT_WINDOW_SECONDS;
        const end = start + MOMENT_WINDOW_SECONDS;
        for (const subject of subjects) {
            const slot = slotStartIn(subject.id, start, end);
            for (const epoch of slot === null ? [start, end - 0.001] : [start, end - 0.001, slot + 0.5, slot - 0.5]) {
                if (slotPlanKnown(subject.world, subject.animalAt(epoch), epoch, subject.hoursAt)) continue;
                warmSlotPlan(subject.world, subject.profile, subject.animalAt(epoch), epoch, subject.hoursAt, subject.activity);
                warmed++;
                assert.ok(slotPlanKnown(subject.world, subject.animalAt(epoch), epoch, subject.hoursAt), "known once worked out");
            }
        }
    }
    assert.ok(warmed > subjects.length, "plans were worked out ahead");
    assert.deepEqual(windows.map((w) => pickMoment(w, subjects)), cold, "the same moments, window for window");
});

test("the live log's moments: the same on two runs, at most one a window, and each one is its animal's own new slot", () => {
    const windows = Array.from({length: 240}, (_, k) => Math.floor((DAY + 7 * 3600) / MOMENT_WINDOW_SECONDS) + k);
    const subjects = items.map((i) => i.subject);
    forgetSchedules();
    const first = windows.map((w) => pickMoment(w, subjects));
    forgetSchedules();
    const second = windows.map((w) => pickMoment(w, [...subjects].reverse()));
    assert.deepEqual(second, first, "the order the animals come in changes nothing");
    const said = first.filter((m) => m !== null);
    assert.ok(said.length > 0, "a morning of the fixture's 130 animals has moments");
    first.forEach((moment, k) => {
        if (!moment) return;
        const subject = subjects.find((s) => s.id === moment.animalId)!;
        const from = windows[k] * MOMENT_WINDOW_SECONDS;
        const plan = planOf(subject, moment.at + 0.5);
        assert.ok(moment.at >= from && moment.at < from + MOMENT_WINDOW_SECONDS, "it starts in its window");
        if (moment.activity === "flying") {
            // A flight is said at its take-off, and only one long enough to be seen (truth rule, lane ark-activities).
            const span = flightSpan(tripAt(world, subject.profile, subject.animalAt(moment.at), moment.at + 0.5, hoursAt, subject.activity));
            assert.ok(span && Math.abs(span.from - moment.at) < 1e-6 && span.to - span.from >= FLIGHT_MOMENT_SECONDS, `${moment.animalId}: a flight said at its take-off`);
            return;
        }
        const meeting = pairMeetingsAt(world, subject.profile, subject.animalAt(moment.at), moment.at - 0.01, moment.at + 0.01, hoursAt, subject.activity).find((m) => m.role === "a" && arkRecipeActivity(m.recipe) === moment.activity);
        if (meeting) return;
        if (moment.activity === "drinking" && moment.kind === "doing") {
            // One animal drinking is said when it is at the water (owner, 2026-11-16), at its drink slot's arrival.
            const trip = tripAt(world, subject.profile, subject.animalAt(moment.at), moment.at, hoursAt, subject.activity);
            assert.equal(trip.doing, "drink");
            assert.ok(moment.at >= trip.arrive - 1e-6 && drinkArrival(plan, trip) === moment.at, `${moment.animalId}: said at its arrival`);
            return;
        }
        // Else its slot starts in the window, and that slot's plan is the moment (not made up).
        assert.equal(slotStartIn(subject.id, from, from + MOMENT_WINDOW_SECONDS), moment.at);
        assert.equal(momentKind(subject, planOf(subject, moment.at + 0.5), planOf(subject, moment.at - 0.5)), moment.kind);
        assert.equal(arkActivityKey({doing: plan.doing, recipe: plan.recipe, wary: plan.wary, flyer: subject.profile.move === "fly", still: plan.still}), moment.activity, "its activity is its slot's");
        assert.ok(moment.kind !== "hunting" || plan.doing !== "stalk", "a stalk is never said as a hunt");
    });
    // A steady flow: most windows of a busy morning say something.
    assert.ok(said.length >= windows.length * 0.2, `${said.length} of ${windows.length} windows`);
});

test("drinking is said only at the water: at its trip's arrival, with time left there, never on its way", () => {
    // (Owner, 2026-11-16: "it said 'a roadside hawk is drinking' but it was nowhere near the water". It was said at its
    // drink slot's start, while it flew there.)
    assert.equal(drinkArrival({start: 100, end: 180}, {start: 100, arrive: 140, end: 180}), 140, "said when it gets there");
    assert.equal(drinkArrival({start: 100, end: 180}, {start: 100, arrive: 100, end: 180}), 100, "already there: at the slot's start");
    assert.equal(drinkArrival({start: 100, end: 180}, {start: 100, arrive: 180 - DRINK_MOMENT_SECONDS + 1, end: 180}), null, "too late in the slot to be seen drinking");
    let slots = 0;
    let said = 0;
    for (const i of items) {
        const subject = i.subject;
        if (subject.leads >= 3) continue;
        for (let k = 0; k < 160 && slots < 60; k++) {
            const plan = planOf(subject, DAY + 6 * 3600 + k * 80 + 0.5);
            if (plan.doing !== "drink" || plan.recipe) continue;
            slots++;
            // Never at its slot's start (unless it is already at the water then).
            assert.equal(momentKind(subject, planOf(subject, plan.start + 0.5), planOf(subject, plan.start - 0.5)), null, `${i.a.model_slug}: not at its slot's start`);
            const trip = tripAt(world, subject.profile, subject.animalAt(plan.start + 0.5), plan.start + 0.5, hoursAt, subject.activity);
            for (let w = Math.floor(plan.start / MOMENT_WINDOW_SECONDS); w * MOMENT_WINDOW_SECONDS < plan.end; w++) {
                const m = pickMoment(w, [subject]);
                if (!m || m.activity !== "drinking") continue;
                said++;
                assert.equal(m.kind, "doing");
                assert.ok(m.at >= trip.arrive - 1e-6, `${i.a.model_slug}: said ${(m.at - plan.start).toFixed(1)} s in, it arrives ${(trip.arrive - plan.start).toFixed(1)} s in`);
                const pose = poseOnTrip(world, trip, m.at + 0.01);
                assert.ok(Math.hypot(pose.x - trip.to.x, pose.z - trip.to.z) < Math.max(i.animal.length, 0.5) * 2, `${i.a.model_slug}: at its drinking spot`);
            }
        }
    }
    assert.ok(slots > 0, `the fixture has drink slots (${slots}, said ${said})`);
});

// MARK: The log: only the record's and the schedule's lines

test("the record's lines come only from the server's events, each about an animal the event names", () => {
    const events = decodeArkEvents(fixtureEvents, snapshot);
    const notes = arkRecordNotesFromEvents(events);
    const ids = new Set(events.map((e) => e.id));
    assert.ok(notes.length > 0);
    for (const note of notes) {
        const id = note.id.replace(/^(event|young|laid|mated):/, "").split(":")[0];
        assert.ok(ids.has(id), `${note.id} names an event`);
        const event = events.find((e) => e.id === id)!;
        const named = [event.animal?.id, ...event.parents].filter(Boolean);
        assert.ok(named.includes(note.animalId), `${note.id} is about an animal its event names`);
    }
    // A litter is one line per parent, its young counted.
    const births = events.filter((e) => e.kind === "birth" && e.parents.length);
    if (births.length) {
        const young = notes.filter((n) => n.kind === "young");
        assert.ok(young.every((n) => (n.count ?? 0) >= 1));
        assert.ok(young.length <= births.length * 2);
    }
    assert.equal(arkRecordNoteFromLife("a", {last_meal: null}, 0), null);
    assert.equal(arkRecordNoteFromLife("a", {last_meal: {at: null, prey: "Field Vole"}}, 0), null);
    const meal = arkRecordNoteFromLife("a", {last_meal: {at: "2026-11-10T00:00:00Z", prey: "Field Vole"}}, Date.parse("2026-11-08T21:45:21Z"))!;
    assert.equal(meal.kind, "meal");
    assert.equal(meal.day, Math.floor((Date.parse("2026-11-10T00:00:00Z") - Date.parse("2026-11-08T21:45:21Z")) / ((86_400_000 * 14) / 365)));
});

test("an animal's log: newest first, nothing but what it was given, and its arrival kept", () => {
    const origin = arkOriginEntry({id: "a", arrived_at: "2026-04-02T15:41:23Z", origin: "arrived", born_ark_day: 77.08, source: "capture"});
    assert.deepEqual({kind: origin.kind, day: origin.day, via: origin.via}, {kind: "arrived", day: 77, via: "capture"});
    const schedule: ArkStatusLogEntry[] = Array.from({length: 9}, (_, k) => ({id: `slot:a:${k}`, source: "schedule", at: Date.parse("2026-11-12T10:00:00Z") - k * 80_000, day: null, kind: "activity", activity: "grazing"}));
    const meal: ArkStatusLogEntry = {id: "meal:a", source: "record", at: Date.parse("2026-11-11T10:00:00Z"), day: 88, kind: "meal", other: "Field Vole"};
    const log = arkStatusLog(schedule, [origin, meal, meal]);
    assert.equal(log.length, 8);
    assert.ok(log.every((entry, k) => k === 0 || log[k - 1].at >= entry.at || entry.id === origin.id), "newest first");
    assert.equal(log[log.length - 1].id, origin.id, "its arrival stays");
    assert.equal(log.filter((e) => e.id === "meal:a").length, 1, "a line once");
    const given = new Set([...schedule, origin, meal].map((e) => e.id));
    assert.ok(log.every((entry) => given.has(entry.id)), "nothing made up");
});

test("the live log's now lines come only from the scene's moments, each said once", () => {
    const memory = new ArkSeenMemory();
    const moments = [
        {id: "now:x:1", kind: "hunting" as const, activity: "hunting" as const, animalId: "x", name: "African Lion", speciesId: "s1", zone: "grassland" as const, count: 1, at: 1},
        {id: "now:y:2", kind: "toWater" as const, activity: "drinking" as const, animalId: "y", name: "Plains Zebra", speciesId: "s2", zone: "grassland" as const, count: 12, at: 2}
    ];
    const items = arkNowItems(moments, memory);
    assert.deepEqual(items.map((i) => i.id), moments.map((m) => m.id));
    assert.ok(items.every((i) => i.source === "now"));
    assert.equal(arkNowItems(moments, memory).length, 0, "said once");
    const words: ArkLiveText = {live: ARK_LIVE_ENGLISH, replay: english.replay, activity: ARK_ACTIVITY_ENGLISH};
    assert.equal(arkLiveLineText(items[0], words, "en"), "An African Lion is hunting");
    assert.equal(arkLiveLineText(items[1], words, "en"), "12 Plains Zebras are heading to water");
    const everyday = arkNowItems([{id: "now:z:3", kind: "doing", activity: "drinking", animalId: "z", name: "Red Deer", speciesId: "s4", zone: "woodland", count: 1, at: 3}, {id: "now:q:4", kind: "group", activity: "grazing", animalId: "q", name: "Plains Zebra", speciesId: "s2", zone: "grassland", count: 8, at: 4}], memory);
    assert.equal(arkLiveLineText(everyday[0], words, "en"), "A Red Deer is drinking");
    assert.equal(arkLiveLineText(everyday[1], words, "en"), "8 Plains Zebras are grazing");
    // A now line waits for the record, and comes no sooner than the seen gap after the last non-record line.
    const log = new ArkLiveLog();
    log.push(items, 0);
    log.push([{id: "e1", kind: "arrival", source: "server", key: "arrival:s3", animal: "House Sparrow", other: null, count: 1, eggs: null, focus: {animalId: null, speciesId: null, zone: null}}], 0);
    log.step(0);
    assert.equal(log.lines[0].source, "server", "the record first");
    log.step(1_600);
    assert.equal(log.lines[1]?.source, "now");
    log.step(3_200);
    assert.equal(log.lines.length, 2, "the next now line waits its gap");
    log.step(1_600 + 3_600);
    assert.equal(log.lines.length, 3);
});

// MARK: The bars

test("the bars: fed from its day (the server's hungry over it), health from the server's condition", () => {
    const day = (value: number, eating = false) => arkStatusBars({condition: "well_fed", arkDay: 100, fed: {value, eating}}).fed!;
    assert.deepEqual(day(1), {value: 1, tone: "good", state: "fed"});
    assert.deepEqual(day(0.72), {value: 0.72, tone: "good", state: "fed"});
    assert.deepEqual(day(0.45), {value: 0.45, tone: "warn", state: "low"});
    assert.deepEqual(day(0.45, true), {value: 0.45, tone: "warn", state: "eating"});
    assert.equal(day(0.1).value, ARK_FED_FLOOR, "never below the floor: nothing starves of its day");
    assert.deepEqual(arkStatusBars({condition: "hungry", arkDay: 100, fed: {value: 0.9, eating: false}}).fed, {value: 0.12, tone: "bad", state: "hungry"}, "the server's hungry first");
    assert.equal(arkStatusBars({condition: "well_fed", arkDay: 100}).fed, null, "no day of its own given: no fed bar");
    const health = (condition: "well_fed" | "hungry" | "old") => arkStatusBars({condition, arkDay: 100}).health!;
    assert.deepEqual(health("well_fed"), {value: 1, tone: "good", state: "good"});
    assert.deepEqual(health("hungry"), {value: 0.45, tone: "warn", state: "hungry"});
    assert.deepEqual(health("old"), {value: 0.2, tone: "bad", state: "old"});
    // Age only with a lifespan (the reads don't send one: no bar).
    assert.equal(arkStatusBars({condition: "well_fed", arkDay: 100}).age, null);
    assert.deepEqual(arkStatusBars({condition: "well_fed", arkDay: 100, bornDay: 25, lifespanDays: 300}).age, {value: 0.75, tone: "good", state: "life"});
    assert.equal(arkStatusBars({condition: "well_fed", arkDay: 100, bornDay: 0, lifespanDays: 90}).age!.value, 0);
    // An estimated lifespan (2026-11-15 fill): the same bar, said "about".
    assert.deepEqual(arkStatusBars({condition: "well_fed", arkDay: 100, bornDay: 25, lifespanDays: 300, lifespanEstimate: true}).age, {value: 0.75, tone: "good", state: "life", estimate: true});
    // An older server (no condition): no health bar.
    assert.deepEqual(arkStatusBars({condition: null, arkDay: 100}), {fed: null, health: null, energy: null, age: null});
    assert.deepEqual([0, 0.29, 0.3, 0.59, 0.6, 1].map(arkBarTone), ["bad", "bad", "warn", "warn", "good", "good"]);
});

test("fed over its day (card truth, 2026-11-13): down while awake and not eating, up while eating, held asleep, a kill fills it", () => {
    // Rates from the stored diet and the body's length: a plant-eater empties fastest, a predator slowest; small bodies faster.
    assert.deepEqual(["grazer", "browser", "meat", "fish", "insects", "seeds", null].map(arkFeeder), ["plants", "plants", "prey", "prey", "mixed", "mixed", "mixed"]);
    const perMinute = (diet: string, length: number) => Math.round(arkFedRates(diet, length).drain * 60 * 1000) / 10;
    assert.deepEqual([perMinute("grazer", 1), perMinute("insects", 1), perMinute("meat", 1)], [5, 4, 3], "percent a minute at a metre");
    assert.ok(perMinute("insects", 0.1) > perMinute("insects", 1) && perMinute("meat", 3) < perMinute("meat", 1));
    assert.equal(perMinute("insects", 0.01), 8, "held to double");
    const t0 = 1_000_000;
    const slot = (k: number, awake: boolean, eating: boolean) => ({start: t0 + k * 80, end: t0 + (k + 1) * 80, awake, eating});
    const rates = arkFedRates("insects", 1);
    // Ninety waking slots not eating: down to the floor, and there it stays (the floor, never empty).
    const idle = Array.from({length: 90}, (_, k) => slot(k, true, false));
    assert.equal(arkFed(idle, t0 + 90 * 80 - 1, rates)!.value, ARK_FED_FLOOR);
    // Then eating: up, quickly at first, towards full; a few percent a minute down when it stops.
    const meal = [...idle, slot(90, true, true), slot(91, true, true), slot(92, true, true), slot(93, true, false)];
    const at = (s: number) => arkFed(meal, t0 + s, rates)!;
    assert.ok(at(90 * 80 + 40).value > at(90 * 80 + 1).value && at(90 * 80 + 79).value > at(90 * 80 + 40).value, "rising through a meal");
    assert.ok(at(93 * 80).value > 0.7, `filled most of the way after four minutes (${at(93 * 80).value})`);
    assert.equal(at(90 * 80 + 40).eating, true);
    assert.equal(at(93 * 80 + 60).eating, false);
    const drop = at(93 * 80 + 1).value - at(93 * 80 + 61).value;
    assert.ok(Math.abs(drop - 0.04) < 0.002, `four percent in a minute after it (${drop})`);
    // Asleep: held.
    const night = [...meal, slot(94, false, false), slot(95, false, false)];
    assert.equal(arkFed(night, t0 + 96 * 80 - 1, rates)!.value, arkFed(night, t0 + 94 * 80, rates)!.value);
    // A kill (the server's meal) fills it.
    assert.ok(arkFed(idle, t0 + 60 * 80 + 1, rates, [t0 + 60 * 80])!.value >= 0.999, "full a second after the kill");
    assert.equal(arkFed(idle, t0 + 60 * 80 + 1, rates, [t0 + 99 * 80])!.value, ARK_FED_FLOOR, "a meal after now is not yet");
    // Where the reckoning starts hardly shows two waking hours on: the same day read from a longer look back (its own
    // balance from a few more slots) is within a percent or two; one slot more, under a percent (under a pixel of a bar).
    const mixed = Array.from({length: 150}, (_, k) => slot(k, k % 37 > 3, k % 7 === 2 || k % 11 === 0));
    const read = (from: number) => arkFed(mixed.slice(from), t0 + 150 * 80 - 5, rates)!.value;
    assert.ok(Math.abs(read(60) - read(30)) < 0.02, `${read(60)} vs ${read(30)}`);
    assert.ok(Math.abs(read(60) - read(59)) < 0.01, `${read(60)} vs ${read(59)}`);
    assert.equal(arkFed([], t0, rates), null);
});

test("fed over its day on the fixture's schedules: between the floor and full, moving, rising while it eats, the same on two runs", () => {
    forgetSchedules();
    const day = (i: Item) => Array.from({length: 24 * 6}, (_, k) => scheduleFed(i.subject, DAY + k * 600 + 17));
    const first = items.map(day);
    forgetSchedules();
    // (A sample of them again from nothing: about 0.3 ms a slot's plan, and a day is hundreds of them.)
    assert.deepEqual(items.slice(0, 24).map(day), first.slice(0, 24), "a pure function of the clock and its schedule");
    let moving = 0;
    let fed = 0;
    first.forEach((values, n) => {
        const known = values.filter((v) => v !== null).map((v) => v!.value);
        if (!known.length) return;
        fed++;
        assert.ok(known.every((v) => v >= ARK_FED_FLOOR && v <= 1), items[n].a.model_slug);
        if (Math.max(...known) - Math.min(...known) >= 0.2) moving++;
    });
    assert.ok(fed >= items.length * 0.9, `${fed} of ${items.length} have a day`);
    assert.ok(moving >= fed * 0.8, `most move over a day (${moving} of ${fed})`);
    // Rising while it eats, falling while it is awake and not: every animal's slots at 10:00–12:00.
    let rose = 0;
    let fell = 0;
    for (const i of items) {
        for (let t = DAY + 10 * 3600; t < DAY + 12 * 3600; t += SLOT_SECONDS) {
            const plan = planOf(i.subject, t);
            const a = scheduleFed(i.subject, plan.start + 5);
            const b = scheduleFed(i.subject, plan.start + 70);
            if (!a || !b || plan.doing === "sleep" || plan.doing === "to_roost") continue;
            const eating = EATING.has(arkActivityKey({doing: plan.doing, recipe: plan.recipe, wary: plan.wary, flyer: i.subject.profile.move === "fly", still: plan.still}));
            if (eating) {
                assert.ok(b.value >= a.value, `${i.a.model_slug} eating at ${t}`);
                if (b.value > a.value) rose++;
            } else if (a.value > ARK_FED_FLOOR) {
                assert.ok(b.value <= a.value, `${i.a.model_slug} idle at ${t}`);
                if (b.value < a.value) fell++;
            }
        }
    }
    assert.ok(rose > 0 && fell > 0, `rose ${rose}, fell ${fell}`);
});

test("energy over its day, from its schedule's own sleep and wake (card truth, 2026-11-13)", () => {
    const day0 = Date.UTC(2026, 10, 13) / 1000;
    const hours = (t: number) => (((t - day0) / 3600) % 24 + 24) % 24;
    // Awake 06:00–18:00 (twelve hours), asleep the other twelve.
    const diurnal = (t: number) => hours(t) >= 6 && hours(t) < 18;
    const at = (h: number) => arkEnergy(diurnal, day0 + h * 3600)!;
    assert.ok(Math.abs(at(6).value - 1) < 0.01, `just woke: full (${at(6).value})`);
    assert.ok(Math.abs(at(12).value - 0.65) < 0.01, `midday: half-way down (${at(12).value})`);
    assert.ok(Math.abs(at(18).value - ARK_ENERGY_FLOOR) < 0.01, `bedtime: the floor (${at(18).value})`);
    assert.ok(Math.abs(at(24).value - 0.65) < 0.01, `midnight: half-way back (${at(24).value})`);
    assert.deepEqual([at(12).awake, at(24).awake], [true, false]);
    assert.equal(at(12).since, day0 + 6 * 3600, "awake since 06:00");
    assert.equal(at(23).since, day0 + 18 * 3600, "asleep since 18:00");
    // Down while awake, up while asleep, the same on two runs, and never below the floor.
    for (let h = 6.5; h < 18; h += 0.5) assert.ok(at(h).value < at(h - 0.5).value);
    for (let h = 18.5; h < 30; h += 0.5) assert.ok(at(h).value > at(h - 0.5).value);
    assert.deepEqual(at(13.3), at(13.3));
    // Two waking spells (crepuscular: dawn and dusk, five hours each, ten in all): each runs it down by half its day's
    // drain, and the sleep between fills it again.
    const twilight = (t: number) => (hours(t) >= 4 && hours(t) < 9) || (hours(t) >= 16 && hours(t) < 21);
    const e = (h: number) => arkEnergy(twilight, day0 + h * 3600)!.value;
    assert.ok(Math.abs(e(9) - 0.65) < 0.01 && Math.abs(e(21) - 0.65) < 0.01, `after each spell (${e(9)}, ${e(21)})`);
    assert.ok(e(16) > e(9) && Math.abs(e(16) - 1) < 0.01, `the midday sleep filled it (${e(16)})`);
    // One that never sleeps (or is never awake) in a day has no energy bar.
    assert.equal(arkEnergy(() => true, day0), null);
    assert.equal(arkEnergy(() => false, day0), null);
    // As a bar: amber at the lowest, never red; the bars without it as before.
    const bars = arkStatusBars({condition: "well_fed", arkDay: 100, energy: at(17.9)});
    assert.equal(bars.energy!.tone, "warn");
    assert.equal(bars.energy!.state, "awake");
    assert.equal(arkStatusBars({condition: "well_fed", arkDay: 100}).energy, null);
});

test("a status in words: now, next or when it wakes, its log stamped, its bars said", () => {
    const status: ArkAnimalStatus = {
        id: "a",
        activity: "food",
        since: 0,
        goal: {kind: "next", activity: "nest", at: Date.parse("2026-11-12T10:05:00Z") / 1000},
        log: [
            {id: "slot:a:1", source: "schedule", at: Date.parse("2026-11-12T10:01:20Z"), day: null, kind: "activity", activity: "drinking"},
            {id: "meal:a", source: "record", at: 1, day: 88, kind: "meal", other: "Field Vole"},
            {id: "origin:a", source: "record", at: 0, day: 77, kind: "arrived", via: "capture"}
        ],
        bars: arkStatusBars({condition: "well_fed", arkDay: 100, fed: {value: 0.48, eating: false}, energy: {value: 0.62, awake: true, since: Date.parse("2026-11-12T06:12:40Z") / 1000}})
    };
    const words = arkStatusWords(english);
    const text = arkStatusText(status, words, "en-GB");
    assert.equal(text.now, "Now: looking for food");
    assert.equal(text.next, "Next: building a nest");
    assert.deepEqual(text.log.map((l) => [l.stamp, l.text]), [["10:01", "Drinking"], ["Day 88", "Ate a Field Vole"], ["Day 77", "Came aboard with a capture"]]);
    assert.deepEqual(text.bars.map((b) => [b.key, b.text, b.tone]), [["fed", "Getting hungry", "warn"], ["health", "In good health", "good"], ["energy", "Awake since 06:12", "good"]]);
    assert.equal(arkStatusText({...status, bars: arkStatusBars({condition: "well_fed", arkDay: 100, fed: {value: 0.91, eating: true}})}, words, "en-GB").bars[0].text, "Well-fed");
    const asleep = arkStatusText({...status, activity: "sleeping", goal: {kind: "wakes", at: Date.parse("2026-11-12T06:40:00Z") / 1000}}, words, "en-GB");
    assert.equal(asleep.now, "Now: sleeping");
    assert.equal(asleep.next, "Wakes about 06:40");
    // The apps' copy: the status as it is, and its words (English where the app's lack one).
    const host = arkStatusForHost(status, {activity: {food: "sucht Futter"}}, "de")!;
    assert.equal(host.text.now, "Now: sucht Futter");
    assert.equal(host.activity, "food");
    assert.equal(arkStatusForHost(null, null, "en"), null);
});

test("real values (2026-11-15): a step's meal is in its log and fills its day; the age bar says \"about\" for an estimate; the read's lifespan decodes", () => {
    // A step's meal (`fed`, source step: AnimalDex docs/ark/step-feeds.md); a `fed` row without it says nothing in the log.
    const at = "2026-11-15T01:00:00Z";
    const row = (id: number, source: unknown) => ({id, kind: "fed", at, ark_day: 160.2, animal: {id: "a1", species_profile_id: "s", name: "Lion", model_slug: "african-lion", zone: "grassland"}, payload: source ? {source} : {}});
    const events = decodeArkEvents({events: [row(1, "step"), row(2, null)]}, null);
    assert.deepEqual(events.map((e) => e.source), ["step", null]);
    const notes = arkRecordNotesFromEvents(events);
    assert.equal(notes.length, 1);
    assert.deepEqual({kind: notes[0].kind, animalId: notes[0].animalId, day: notes[0].day}, {kind: "stepFed", animalId: "a1", day: 160});
    // Its day: the meal fills it from that moment, then it runs down by its normal rule.
    const t0 = 1_000_000;
    const slots = Array.from({length: 40}, (_, k) => ({start: t0 + k * 80, end: t0 + (k + 1) * 80, awake: true, eating: false}));
    const rates = arkFedRates("meat", 1);
    const without = arkFed(slots, t0 + 3000, rates)!;
    const fedAt = t0 + 2900;
    const withMeal = arkFed(slots, t0 + 3000, rates, [fedAt])!;
    assert.ok(withMeal.value > without.value);
    assert.ok(Math.abs(withMeal.value - (1 - rates.drain * 100)) < 0.002, "full at the meal, then its drain");
    // The card's words for both.
    const status: ArkAnimalStatus = {id: "a1", activity: null, since: null, goal: null, log: [{id: "event:1", source: "record", at: Date.parse(at), day: 160, kind: "stepFed"}], bars: arkStatusBars({condition: "well_fed", arkDay: 100, bornDay: 25, lifespanDays: 300, lifespanEstimate: true})};
    const text = arkStatusText(status, arkStatusWords(english), "en");
    assert.equal(text.log[0].text, "Fed after a Trial that worked");
    assert.equal(text.bars.find((bar) => bar.key === "age")!.text, "About 75% of its life left");
    const sourced = arkStatusText({...status, bars: arkStatusBars({condition: "well_fed", arkDay: 100, bornDay: 25, lifespanDays: 300})}, arkStatusWords(english), "en");
    assert.equal(sourced.bars.find((bar) => bar.key === "age")!.text, "75% of its life left");
    // The read's lifespan (voyage_public_animal_extras, AnimalDex 20261119100000), only when it sends one.
    const base = (fixtureV2 as {animals: Array<Record<string, unknown>>}).animals[0];
    const decoded = decodeArkSnapshot({...(fixtureV2 as object), animals: [{...base, lifespan_days: 5478.75, lifespan_estimate: true}, {...base, id: "x2"}]})!;
    assert.deepEqual([decoded.animals[0].lifespan_days, decoded.animals[0].lifespan_estimate], [5478.75, true]);
    assert.equal(decoded.animals[1].lifespan_days, undefined);
});
