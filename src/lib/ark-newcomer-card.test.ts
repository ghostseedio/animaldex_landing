/**
 * Its first two hours aboard on everything that says how it is (the owner, 2026-12-26): the tap card's "Now", "Next" and
 * log, its day, its bars, and Talk, the chat bar and voice mode, which the scene's own "Asleep" closes (`ark-asleep.ts`).
 */
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import test, {afterEach, beforeEach} from "node:test";
import {dayCursor, scheduleFed, scheduleStatus, type ScheduleSubject} from "@/ark-scene/animal-status";
import {scheduleRhythm} from "@/ark-scene/rhythm-status";
import {followsSd} from "@/ark-scene/sd-rhythm";
import {newcomerHoursOf} from "@/ark-scene/sleep-hours";
import {behaviourState} from "@/ark-scene/behaviour-state";
import {zooSleepFrame} from "@/ark-scene/islands/town/zoo-swing";
import {arkTalkTargetOf, arkTalkNow, closeArkTalk, openArkTalk} from "@/components/ark/ark-talk-store";
import {arkTalkNoticeNow, installArkTalkVoice, setArkTalkGate, setArkTalkNotice} from "@/components/ark/ark-talk-voice";
import {arkAsleepLine} from "@/lib/ark-asleep";
import {arkDayEnergy} from "@/lib/ark-day-energy";
import {DAY, freshWorld, HOUR, hoursAt, iso, sleepsFrom, SLEEPY_KIND, SLOT_SECONDS, tripOf, wire, type KitAnimal} from "@/lib/ark-newcomer-fixtures";

const world = freshWorld();
const subjectOf = (i: KitAnimal): ScheduleSubject => ({id: i.a.id, world, profile: i.profile, animalAt: () => i.animal, feedingAt: null, activity: i.a.activity, hoursAt});
const WORDS = {asleep: "Asleep", wakes: "Wakes about {time}"};
const time = (at: number) => iso(at).slice(11, 16);
const statusAt = (i: KitAnimal, t: number) => scheduleStatus(subjectOf(i), t, {trip: tripOf(world, i, t)});
const ANY = new Set(["harbor-seal", "arctic-fox"]);
const NIGHT = new Set(["barn-owl", "fennec-fox", "african-lion", "american-alligator"]);
const DAYTIME = new Set(["grey-heron", "meerkat", "scarlet-macaw"]);
const kinds = (a: KitAnimal["a"]): Partial<KitAnimal["a"]> => (ANY.has(a.model_slug) ? {activity: "any", species_profile_id: SLEEPY_KIND, kind_species_profile_id: null} : {});
const plain = wire(kinds);
const comes = plain.map((i) => (NIGHT.has(i.a.model_slug) ? DAY + 10 * HOUR + 433 : DAYTIME.has(i.a.model_slug) ? DAY + 23 * HOUR + 600 : ANY.has(i.a.model_slug) ? sleepsFrom(i) : null));
const at = new Map(plain.map((i, k) => [i.a.id, comes[k]]));
const newcomers = wire((a) => ({...kinds(a), ...(at.get(a.id) ? {arrived_at: iso(at.get(a.id)!), origin: "arrived" as const} : {})}))
    .map((now, k) => ({now, before: plain[k], at: comes[k]!}))
    .filter((i) => i.at);

let uninstall: (() => void) | null = null;
beforeEach(() => {
    uninstall = installArkTalkVoice();
});
afterEach(() => {
    uninstall?.();
    setArkTalkGate(null);
    setArkTalkNotice(null);
    closeArkTalk();
});

test("the card and Talk: never \"Asleep\", never \"Wakes about\", for its two hours; then both, with its ordinary waking time", () => {
    assert.ok(newcomers.length >= 14, `${newcomers.length}`);
    let read = 0;
    for (const i of newcomers) {
        const name = i.now.a.model_slug;
        // (By its hours it sleeps then; one of a flock may have the night's watch.)
        const by = statusAt(i.before, i.at + 300);
        assert.ok(arkAsleepLine(by, WORDS, "en", time)?.startsWith("Asleep") || (i.before.animal.group && tripOf(world, i.before, i.at + 300).doing === "watch"), `${name}: ${by.activity}`);
        for (let t = i.at + 1; t < i.at + 2 * HOUR; t += t < i.at + 900 ? 40 : 300) {
            const status = statusAt(i.now, t);
            assert.notEqual(status.activity, "sleeping", `${name} ${Math.round(t - i.at)} s after it came`);
            assert.equal(arkAsleepLine(status, WORDS, "en", time), null, "Talk is open");
            assert.notEqual(status.goal?.kind, "wakes");
            // (The next thing it does may be to sleep only as its two hours run out.)
            if (status.goal?.kind === "next" && status.goal.activity === "sleeping") assert.ok(t > i.at + 2 * HOUR - 5 * SLOT_SECONDS, `${name} next: asleep, ${Math.round(t - i.at)} s after it came`);
            assert.ok(!status.log.some((line) => line.activity === "sleeping"), `${name}'s log has it asleep before it came`);
            read++;
        }
        // Asleep again, in the third slot after at the latest, and it says when it wakes: when it always would have.
        const later = i.at + 2 * HOUR + 3 * SLOT_SECONDS;
        const was = statusAt(i.before, later);
        const is = statusAt(i.now, later);
        assert.equal(is.activity, was.activity, name);
        assert.deepEqual(is.goal, was.goal, `${name} wakes when it always would have`);
        if (was.activity === "sleeping") assert.match(arkAsleepLine(is, WORDS, "en", time)!, /^Asleep · Wakes about \d\d:\d\d$/);
    }
    assert.ok(read > 400, `${read}`);
});

test("Talk's own gate: it opens the newcomer's chat in its sleep hours, and says so again once its two hours are over", () => {
    const i = newcomers.find((n) => n.now.a.model_slug === "barn-owl")!;
    const target = arkTalkTargetOf(i.now.a);
    let t = i.at + 600;
    setArkTalkGate((asked) => (asked.animalId === i.now.a.id ? arkAsleepLine(statusAt(i.now, t), WORDS, "en", time) : null));
    openArkTalk(target);
    assert.equal(arkTalkNow().target?.animalId, i.now.a.id, "its chat is open");
    assert.equal(arkTalkNoticeNow(), null);
    closeArkTalk();
    t = i.at + 2 * HOUR + 3 * SLOT_SECONDS;
    openArkTalk(target);
    assert.equal(arkTalkNow().target, null);
    assert.match(arkTalkNoticeNow() ?? "", /^Asleep · Wakes about/);
});

test("its day, its rhythm, its Fed and its Energy have it awake for the two hours", () => {
    for (const slug of ["barn-owl", "fennec-fox", "grey-heron", "harbor-seal"]) {
        const i = newcomers.find((n) => n.now.a.model_slug === slug)!;
        const subject = subjectOf(i.now);
        const now = i.at + 1.9 * HOUR;
        const day = dayCursor(subject, i.at, now);
        while (!day.done) day.step();
        assert.ok(day.runs.length > 0 && day.runs[0].from === i.at && !day.runs.some((run) => run.key === "sleeping"), `${slug}: ${day.runs.filter((r) => r.key === "sleeping").length} stretches asleep`);
        assert.ok(scheduleFed(subject, now) !== null, `${slug} has been up`);
        const slot = i.now.a.activity === "any" ? null : arkDayEnergy({id: i.now.a.id, arrived_at: i.now.a.arrived_at, origin: "arrived"}, i.now.a.activity, now);
        if (slot) assert.ok(slot.awake && slot.since <= i.at && slot.since > i.at - SLOT_SECONDS * 2, `${slug} awake since it came (${slot.since - i.at})`);
        if (slot) assert.equal(arkDayEnergy({id: i.now.a.id}, i.now.a.activity, now)!.awake, false, "with no arrival told, by its hours, as before");
    }
    const walker = newcomers.find((n) => NIGHT.has(n.now.a.model_slug) && followsSd(n.now.profile) && scheduleRhythm(subjectOf(n.now), n.at + 1.9 * HOUR, {}));
    if (walker) {
        const busy = (i: KitAnimal) => scheduleRhythm(subjectOf(i), walker.at + 1.9 * HOUR, {})!.line.slice(-3).reduce((a, b) => a + b, 0);
        assert.ok(busy(walker.now) > 0, `${walker.now.a.model_slug}'s rhythm has its last hours awake`);
    }
});

test("off its schedule (motion reduced, a pet in its room, a tank): up by its arrival, asleep after", () => {
    const night = {activity: "nocturnal" as const, elevation: 50, flyer: false};
    assert.equal(behaviourState({...night, asleepOwn: false}).asleep, false);
    assert.equal(behaviourState(night).asleep, true);
});

test("a zoo climber: up, it is not on its bed; as its two hours end it climbs there on its own feet, and is on it when they are over", () => {
    const climbs = [{a: [0, 3, 0], b: [6, 3, 0], posts: [[0, 3.5, 0], [6, 3.5, 0]], feet: [[0, 0, 0], [6, 0, 0]]}] as never;
    const macaque = {id: "m1", model_slug: "long-tailed-macaque", scientific_name: "Macaca fascicularis"};
    const came = DAY + 23 * HOUR;
    const newcomer = newcomerHoursOf({arrived_at: iso(came), origin: "arrived"});
    const over = came + 2 * HOUR;
    const bedtime = (epoch: number, one = newcomer) => ({limbs: [], mates: [], length: 0.5, spot: {x: 3, y: 0, z: 4}, epoch, activity: "diurnal" as const, newcomer: one});
    const frame = (epoch: number) => zooSleepFrame(macaque, climbs, epoch < over, "tree", bedtime(epoch));
    assert.equal(frame(came + HOUR), null, "up: about its floor and its frames");
    const bed = frame(over + 1)!;
    assert.equal(bed.phase, "sleep");
    let last = frame(over - 0.05)!;
    assert.ok(Math.hypot(last.x - bed.x, last.y - bed.y, last.z - bed.z) < 0.2, "at its bed as they end");
    let climbed = 0;
    for (let t = over - 0.3; t > over - 60; t -= 0.25) {
        const f = frame(t);
        if (!f) break;
        assert.ok(Math.hypot(f.x - last.x, f.y - last.y, f.z - last.z) < 0.6, "no jump on its way up");
        last = f;
        climbed++;
    }
    assert.ok(climbed > 8 && last.y < 1, `it set out from its floor (${last.y})`);
    // One long aboard, by night: asleep, whatever its arrival.
    assert.equal(zooSleepFrame(macaque, climbs, false, "tree", bedtime(came + HOUR, newcomerHoursOf({arrived_at: iso(came - 9 * HOUR)})))!.phase, "sleep");
});

test("the wiring: the scene's state, figures, dormant kinds, its day and the quick stage all ask its first two hours", () => {
    const scene = readFileSync("src/ark-scene/index.ts", "utf8");
    assert.match(scene, /sleep: arkSleepOf\(animal\), newcomer: newcomerHoursOf\(animal\), condition/, "its schedule");
    assert.match(scene, /asleepOwn: newcomerAwake\(newcomerHoursOf\(entry\.animal\), worldMs\(\) \/ 1000\) \? false :/, "its state off the schedule");
    assert.equal(scene.match(/schedAwake\(own, entry\.animal\)/g)?.length, 4, "its canopy range (three) and its feeding");
    assert.match(scene, /if \(newcomerAwake\(newcomerHoursOf\(e\.animal\), epoch\)\) continue;\n\s+if \(e\.act && !dormantHeld\.has\(e\)\) continue;/, "a kind asleep for the season");
    assert.equal(scene.match(/awakeNowOf\(member\.activity \?\? null, member\.sleep, member\.newcomer\)/g)?.length, 2, "the herds' and the pens' figures");
    assert.match(scene, /arkDayWindow\(newcomerAwake\(here, worldMs\(\) \/ 1000\) \? Math\.max\(fromMs, here!\.from \* 1000\) : fromMs, toMs, worldMs\(\)\)/, "its day");
    assert.match(readFileSync("src/ark-scene/lite/arrival-stage.ts", "utf8"), /newcomerAwake\(newcomerHoursOf\(animal\), arkNowMs\(\) \/ 1000\) \|\| awakeAt\(/);
    // The engine's hours stay the engine's: what it hunts by is not touched by an arrival.
    assert.doesNotMatch(readFileSync("src/ark-scene/hunting.ts", "utf8").replace(/\/\/.*$/gm, ""), /newcomer/);
});
