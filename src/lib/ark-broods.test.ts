import assert from "node:assert/strict";
import {readdirSync, readFileSync} from "node:fs";
import path from "node:path";
import {test} from "node:test";
import {ARK_BROODS_OFF, ARK_BROOD_ENGLISH, fillBroodWords, ARK_BROOD_MEMBER_PREFIX, arkBroodCardLine, arkBroodLossStage, arkBroodUnlaid, arkBroodsDayAt, arkBroodMemberId, arkBroodOfMember, arkBroodsByParent, decodeArkBroods, type ArkBroodsRead} from "@/lib/ark-broods";
import {FIXTURE_ARK_DAY_SECONDS, rawBrood, rawBroodsRead, rawLoss, type RawBrood} from "@/ark-scene/fixtures/broods";
import {BROOD_EGGS_DRAWN, BROOD_FEEDS, BROOD_MODELS, BROOD_MODELS_MOST, DRIVE_SECONDS, FEED_CYCLE, HATCH_ROCK, LiveBroods, RAID_WALK, broodCareSex, broodDrawn, broodEggLook, broodFlees, broodModels, broodNestlings, broodSpeck, carerPose, driveGuardPose, driveHunterPose, driveStyle, eggSpot, feedCycleStart, feedPhase, feederOf, hatchPose, nestlingLength, preLayRecipe, raidPose, type BroodPlace, type BroodSink, type LiveBroodsHost} from "@/ark-scene/live-broods";
import {broodHeldOff, broodItems, broodRecruitIds, broodRecruits, broodText, freshBroodRows, isBroodActedRow, isBroodRow} from "@/ark-scene/live/brood-lines";
import {decodeDriveClips} from "@/ark-scene/drive-clips";
import {arkLiteFeedBroods, arkLiteFeedFromEvents} from "@/lib/ark-lite-feed";
import {decodeArkEvents} from "@/lib/ark-life";
import {ARK_ACT_HOLD_SECONDS} from "@/lib/ark-act-hold";
import {setRecordedSexes} from "@/ark-scene/behaviour-recipes";
import type {ActPose} from "@/ark-scene/acts";
import type {ArkAnimal, ArkSnapshot} from "@/ark-scene/types";
import type {ArkLiveText} from "@/lib/ark-live-log";

const T0 = Date.UTC(2026, 10, 20, 10) / 1000;
const DAY = 470;
const A = "0000feed-0000-4000-8000-000000000000";
const B = "0000feed-0000-4000-8000-000000000001";
const HUNTER = {id: "0000feed-0000-4000-8000-000000000100", species_profile_id: "5bec1e50-0000-4000-8000-000000000001", name: "Grey Heron", model_slug: "grey-heron"};
const ID = "b100d000-0000-4000-8000-000000000001";
const mallard = (given: Partial<RawBrood> = {}): RawBrood => rawBrood({id: ID, name: "Mallard", model_slug: "mallard", parents: [A, B], stage: "egg", count: 9, start: 9, zone: "wetland", care: "follow", hold: "sit", laid_ark_day: DAY - 10, stage_ark_day: DAY - 10, ...given});
const read = (epoch: number, broods: RawBrood[], ended: RawBrood[] = []): ArkBroodsRead => decodeArkBroods(JSON.parse(JSON.stringify(rawBroodsRead(epoch, DAY, broods, ended))));
const an = (name: string) => `${/^[aeiou]/i.test(name) ? "an" : "a"} ${name}`;
// (The record's sexes, as a snapshot carries them: A the duck, B the drake; the duck sits and leads, `broodCareSex`.)
setRecordedSexes([{id: A, sex: "f"}, {id: B, sex: "m"}]);

// MARK: The read

test("the read: off, absent or malformed is ARK_BROODS_OFF (the scene then loads nothing)", () => {
    for (const raw of [null, undefined, 3, "on", [], {}, {on: false, broods: [], ended: []}, {on: "true", broods: []}, {on: true}, {on: true, broods: "x"}]) assert.equal(decodeArkBroods(raw), ARK_BROODS_OFF);
    assert.equal(ARK_BROODS_OFF.on, false);
    assert.throws(() => ((ARK_BROODS_OFF as {on: boolean}).on = true), "frozen: shared and never changed");
});

test("the read: the contract's own example decodes field for field", () => {
    const raw = {
        on: true, as_of: "2026-12-01T10:00:00Z", ark_day: 480.25,
        broods: [{
            id: ID, kind: "kind-1", species_profile_id: "look-1", name: "Mallard", model_slug: "mallard", parents: [A, B], carer: A, care: "follow", hold: "sit", way: "mating", way_detail: null,
            stage: "egg", count: 7, start: 9, stage_count: 9, taken: 2, lost: 0, laid_ark_day: 471, stage_ark_day: 471, next_ark_day: 499, island: "wild", zone: "wetland", nest: {slot: 12, slot_rank: 3}, young_mass_g: 38,
            losses: [
                {id: 991, at: "2026-12-01T09:00:00Z", ark_day: 476.4, cause: "taken", count: 2, left: 7, hunter: HUNTER, encounter: {t: 1764500000.12, step: 45736, island: "wild", predator: {x: 10.2, z: -4.1}, prey: {x: 12, z: -3, r: 2.5}, d: 2.1}},
                {id: 987, at: "2026-12-01T08:00:00Z", ark_day: 475, cause: "did_not_survive", count: 1, left: 9, hunter: null}
            ]
        }],
        ended: []
    };
    const got = decodeArkBroods(raw);
    assert.equal(got.on, true);
    assert.equal(got.ark_day, 480.25);
    const b = got.broods[0];
    assert.deepEqual({id: b.id, kind: b.kind, carer: b.carer, care: b.care, hold: b.hold, stage: b.stage, count: b.count, start: b.start, nest: b.nest, island: b.island}, {id: ID, kind: "kind-1", carer: A, care: "follow", hold: "sit", stage: "egg", count: 7, start: 9, nest: {slot: 12, slot_rank: 3}, island: "wild"});
    assert.equal(b.losses.length, 2);
    assert.deepEqual(b.losses[0].hunter, HUNTER);
    assert.deepEqual(b.losses[0].encounter, {t: 1764500000.12, predator: {x: 10.2, z: -4.1}, prey: {x: 12, z: -3, r: 2.5}});
    assert.equal(b.losses[1].hunter, null);
    assert.equal(b.outcome, null);
});

test("the read: never more than it started with, a carer only among its parents, bad rows dropped, nothing private kept", () => {
    const got = decodeArkBroods({on: true, as_of: "2026-12-01T10:00:00Z", ark_day: 480, broods: [
        {...mallard(), count: 99, carer: "someone-else", user_id: "u-1", bringers: ["@ada"], fate: 0.4},
        {...mallard(), id: "no-stage", stage: "ended"},
        {...mallard(), id: "no-model", model_slug: null},
        {...mallard(), id: "huge", count: 3e9},
        {...mallard()},
        "junk"
    ], ended: []});
    assert.equal(got.broods.length, 1, "a duplicate id, an unknown stage, no model and an impossible count are dropped");
    const b = got.broods[0] as unknown as Record<string, unknown>;
    assert.equal(b.count, 9);
    assert.equal(b.carer, null);
    for (const key of ["user_id", "bringers", "fate"]) assert.equal(key in b, false);
});

test("the read as the engine builds it (voyage_brood_public): an ended brood has no stage, a census loss no id; both still drawn", () => {
    // (Field for field as jsonb_strip_nulls leaves them: hold, way_detail, nest, young_mass_g, outcome dropped when null; census rows' event id null.)
    const at = (m: number) => new Date((T0 + m * 60) * 1000).toISOString().replace(/\.\d+Z$/, "Z");
    const raw = {
        on: true, as_of: at(0), ark_day: DAY,
        broods: [{
            id: ID, kind: "k", species_profile_id: "s", name: "Mallard", model_slug: "mallard", way: "mating", care: "follow", stage: "young", island: "wild", zone: "wetland",
            parents: [A, B], carer: null, count: 5, start: 9, stage_count: 7, taken: 2, lost: 2, recruited: 0, unsettled: 0, laid_ark_day: DAY - 40, stage_ark_day: DAY - 12, next_ark_day: DAY + 30, unguarded: true,
            losses: [
                {at: at(-1), ark_day: DAY - 0.2, cause: "did_not_survive", count: 2, left: 5, stage: "young"},
                {id: 991, at: at(-30), ark_day: DAY - 5, cause: "taken", count: 2, left: 7, stage: "egg", egg: true, hunter: HUNTER}
            ]
        }],
        ended: [
            // A nest that failed in its eggs.
            {id: "e1", kind: "k", species_profile_id: "s", name: "American Robin", model_slug: "american-robin", way: "mating", care: "nest", hold: "sit", outcome: "failed", ended_ark_day: DAY - 0.1, island: "wild", zone: "farm_garden", nest: {slot: 4, slot_rank: 0},
                parents: [A, A], carer: A, count: 0, start: 4, stage_count: 4, taken: 0, lost: 4, recruited: 0, unsettled: 0, laid_ark_day: DAY - 5, stage_ark_day: DAY - 5, next_ark_day: DAY + 8, unguarded: false,
                losses: [{id: 995, at: at(-2), ark_day: DAY - 0.1, cause: "failed", count: 4, left: 0, stage: "egg"}]},
            // Young on their own: 3 recruited (each `birth` took one off the count), 2 did not settle.
            {id: "e2", kind: "k", species_profile_id: "s", name: "Mallard", model_slug: "mallard", way: "mating", care: "follow", outcome: "independent", ended_ark_day: DAY, island: "wild", zone: "wetland",
                parents: [A, B], carer: A, count: 0, start: 9, stage_count: 5, taken: 2, lost: 2, recruited: 3, unsettled: 2, laid_ark_day: DAY - 60, stage_ark_day: DAY - 32, next_ark_day: DAY, unguarded: false,
                losses: [{id: 996, at: at(-1), ark_day: DAY, cause: "unsettled", count: 2, left: 3, stage: "young"}]},
            // Ended with no loss that says its stage (closed): a stage change after laying made it young.
            {id: "e3", kind: "k", species_profile_id: "s", name: "Mallard", model_slug: "mallard", outcome: "closed", ended_ark_day: DAY, parents: [A, B], carer: null, count: 4, start: 4, stage_count: 4, taken: 0, lost: 0, recruited: 0, unsettled: 0, laid_ark_day: DAY - 30, stage_ark_day: DAY - 2, next_ark_day: DAY + 9, unguarded: false, losses: []}
        ]
    };
    const got = decodeArkBroods(raw);
    assert.equal(got.broods.length, 1);
    assert.equal(got.ended.length, 3, "no ended brood is dropped for having no stage");
    const live = got.broods[0];
    assert.equal(live.losses.length, 2, "the census loss is kept");
    assert.match(live.losses[0].id, /^census:/);
    assert.equal(decodeArkBroods(JSON.parse(JSON.stringify(raw))).broods[0].losses[0].id, live.losses[0].id, "the same census loss has the same id in the next read: acted once");
    assert.equal(live.losses[1].stage, "egg");
    assert.deepEqual({unguarded: live.unguarded, recruited: live.recruited, carer: live.carer, hold: live.hold, nest: live.nest}, {unguarded: true, recruited: 0, carer: null, hold: null, nest: null});
    const [failed, independent, closed] = got.ended;
    assert.deepEqual([failed.stage, independent.stage, closed.stage], ["egg", "young", "young"]);
    assert.equal(failed.outcome, "failed");
    assert.deepEqual(failed.parents, [A, A], "a solo breeder names itself twice");
    assert.deepEqual(arkBroodCardLine(failed, null, "en", an).notes, ["The nest failed"]);
    const line = arkBroodCardLine(independent, null, "en", an);
    assert.equal(line.head, "5 young · 3 left", "its recruits are what is left of it, not the read's count of 0");
    assert.deepEqual(line.notes.slice(0, 2), ["3 now on their own", "2 did not settle"]);
});

test("a loss's stage: the read's own word, else from the days (eggs of a brood since hatched)", () => {
    const young = {stage: "young" as const, laid_ark_day: 460, stage_ark_day: 470};
    assert.equal(arkBroodLossStage(young, {stage: null, ark_day: 465}), "egg");
    assert.equal(arkBroodLossStage(young, {stage: null, ark_day: 471}), "young");
    assert.equal(arkBroodLossStage(young, {stage: "young", ark_day: 465}), "young");
    assert.equal(arkBroodLossStage({stage: "egg", laid_ark_day: 460, stage_ark_day: 460}, {stage: null, ark_day: 461}), "egg");
    // A live birth was never an egg.
    assert.equal(arkBroodLossStage({stage: "young", laid_ark_day: 470, stage_ark_day: 470}, {stage: null, ark_day: 469}), "young");
});

test("a stand-in's id is never an animal's, and names its brood", () => {
    const id = arkBroodMemberId(ID, 3);
    assert.equal(id.includes(":"), true);
    assert.equal(arkBroodOfMember(id), ID);
    assert.equal(arkBroodOfMember(A), null);
    assert.equal(arkBroodOfMember(`brood:${ID}:x991`), ID, "the eaten one of a crowd too");
    assert.equal(arkBroodOfMember(null), null);
});

test("the card: how many, how many left, who took them; losses with no cause said as recorded, never a cause made up", () => {
    const b = mallard({count: 6, taken: 2, lost: 1});
    b.losses = [rawLoss(3, T0, DAY, "did_not_survive", 1, 6), rawLoss(2, T0 - 60, DAY, "taken", 1, 7, HUNTER), rawLoss(1, T0 - 120, DAY, "taken", 1, 8, HUNTER)];
    const got = read(T0, [b]);
    const mine = arkBroodsByParent(got).get(A)!;
    assert.equal(mine.length, 1);
    assert.equal(arkBroodsByParent(got).get(B)!.length, 1, "both parents' cards");
    const line = arkBroodCardLine(mine[0], null, "en", an);
    assert.equal(line.head, "9 eggs · 6 left");
    assert.deepEqual(line.notes, ["2 taken by a Grey Heron", "1 did not survive"]);
    assert.equal(arkBroodCardLine(read(T0, [mallard()]).broods[0], null, "en", an).head, "9 eggs");
    assert.equal(arkBroodCardLine(read(T0, [mallard({stage: "young", count: 5, stage_count: 7, stage_ark_day: DAY})]).broods[0], null, "en", an).head, "7 young · 5 left");
    assert.equal(arkBroodCardLine(read(T0, [mallard({stage: "carried", count: 4, start: 4})]).broods[0], null, "en", an).head, "Carrying 4 young");
    assert.equal(arkBroodCardLine(read(T0, [mallard({count: 1200, start: 1200})]).broods[0], null, "en", an).head, "1,200 eggs", "the whole count is the card's, whatever the world draws");
    const failed = read(T0, [], [mallard({count: 0, outcome: "failed", ended_ark_day: DAY, losses: [rawLoss(9, T0, DAY, "failed", 9, 0)]})]).ended[0];
    assert.deepEqual(arkBroodCardLine(failed, null, "en", an).notes, ["The nest failed"]);
    for (const text of [line.head, ...line.notes, ...Object.values(ARK_BROOD_ENGLISH)]) assert.doesNotMatch(text, /died|killed|starv|disease|cold/i);
    // A bundle's own words win; a missing one reads English.
    assert.equal(arkBroodCardLine(mine[0], {eggs: "{start} œufs · {left} restants"}, "fr", an).head, "9 œufs · 6 restants");
});

// MARK: What is drawn

test("never more than the count is drawn, and a take from a clutch of thousands is still seen", () => {
    for (const cap of [6, 24, 60]) {
        for (const of of [1, 4, 9, 24, 25, 60, 1200, 2_000_000]) {
            let last = Infinity;
            for (let count = of; count >= 0; count -= Math.max(1, Math.floor(of / 97))) {
                const drawn = broodDrawn(count, of, cap);
                assert.ok(drawn <= count, `${drawn} drawn of ${count}`);
                assert.ok(drawn <= cap);
                assert.ok(drawn <= last, "monotone in the count");
                if (count > 0) assert.ok(drawn >= 1);
                last = drawn;
            }
            assert.equal(broodDrawn(0, of, cap), 0);
        }
    }
    assert.equal(broodDrawn(4, 4, 24), 4, "a small clutch: every egg");
    assert.equal(broodDrawn(1200, 1200, 60), 60);
    assert.equal(broodDrawn(900, 1200, 60), 45, "a quarter taken: a quarter fewer drawn");
});

test("the looks follow the MODEL's plan (ark.json behaviour.plan), never a rig contract name", () => {
    const brood = {way: "mating", way_detail: null, care: "nest" as const, hold: "sit" as const, model_slug: "american-robin"};
    assert.deepEqual(broodEggLook(brood, "bird", false), {nest: "nest", egg: "speckled", cap: BROOD_EGGS_DRAWN, layout: "heap"});
    assert.equal(broodEggLook({...brood, care: "follow"}, "bird", true)?.nest, "scrape", "a duck's scrape, also when its home is on the water");
    assert.equal(broodEggLook({...brood, model_slug: "mugger-crocodile", care: "guard"}, "reptile", true)?.nest, "scrape", "a crocodile lays on land");
    assert.equal(broodEggLook({...brood, model_slug: "common-frog", way: "amplexus", care: "none"}, "frog", true)?.layout, "clump");
    assert.equal(broodEggLook({...brood, model_slug: "american-toad", way: "amplexus", care: "none"}, "frog", true)?.layout, "string");
    assert.equal(broodEggLook({...brood, model_slug: "three-spined-stickleback", way: "spawn_pair", way_detail: "nest", care: "guard"}, "fish", true)?.layout, "patch");
    assert.equal(broodEggLook({...brood, model_slug: "carolina-wolf-spider", care: "carry"}, "arthropod", false)?.egg, "sac");
    // (The owner, 2026-12-01: a stag beetle's "round circle": an insect's eggs are hidden, in wood, soil or bark.)
    assert.equal(broodEggLook({...brood, model_slug: "golden-stag-beetle", care: "none"}, "arthropod", false), null);
    // Nothing lasting for drifting spawn; nothing outside the parent for a mouthbrooder or a pouch.
    for (const [way, detail] of [["broadcast", null], ["brooding", null], ["male_pregnancy", null], ["spawn_pair", "mouthbrood"], ["spawn_pair", "pouch"]] as const) assert.equal(broodEggLook({...brood, way, way_detail: detail}, "fish", true), null);
    // The young: the kind's own model only where a small adult is the young; a tadpole or a larva is a speck.
    for (const plan of ["mammal", "bird", "reptile", "snake", "turtle", "fish"]) assert.equal(broodModels({care: "none"}, plan), true, plan);
    for (const plan of ["frog", "arthropod", "insect", "sessile", "worm", null]) assert.equal(broodModels({care: "none"}, plan), false, String(plan));
    // The rig contract's names are not plans: nothing matches them (the scene would do nothing, so the test must say so).
    for (const rig of ["quadruped", "biped", "avian", "serpent", "hexapod", "piscine"]) {
        assert.equal(broodModels({care: "none"}, rig), false, rig);
        assert.equal(broodFlees({care: "follow"}, rig), false, rig);
        assert.equal(broodSpeck(rig, false), "grub", rig);
    }
    assert.equal(broodModels({care: "carry"}, "arthropod"), true, "carried young ride with their own model");
    assert.equal(broodFlees({care: "follow"}, "bird"), true);
    assert.equal(broodFlees({care: "nest"}, "bird"), false, "nestlings are taken where they are: a raid, not a chase");
    assert.deepEqual([broodSpeck("frog", true), broodSpeck("fish", true), broodSpeck("bird", true), broodSpeck("mammal", false), broodSpeck("arthropod", false), broodSpeck("reptile", true)], ["tadpole", "fry", "oval", "four", "grub", "scaly"], "a duckling on the water is still a duckling; a hatchling crocodile is no grub");
    // Every plan the models carry (2,632 local ark.json, 2026-11-27) draws its young somehow, and its eggs unless they drift.
    const every: Record<string, {models: boolean; speck: string; egg: string | null}> = {
        mammal: {models: true, speck: "four", egg: "shell"}, bird: {models: true, speck: "oval", egg: "speckled"}, arthropod: {models: false, speck: "grub", egg: null},
        fish: {models: true, speck: "fry", egg: "spawn"}, reptile: {models: true, speck: "scaly", egg: "shell"}, butterfly: {models: false, speck: "grub", egg: null},
        turtle: {models: true, speck: "scaly", egg: "shell"}, snake: {models: true, speck: "scaly", egg: "shell"}, slow_invertebrate: {models: false, speck: "grub", egg: null},
        frog: {models: false, speck: "tadpole", egg: "spawn"}, cetacean: {models: true, speck: "fry", egg: "spawn"}, sessile: {models: false, speck: "fry", egg: "spawn"},
        cephalopod: {models: false, speck: "fry", egg: "spawn"}, eel: {models: true, speck: "fry", egg: "spawn"}, ray: {models: true, speck: "fry", egg: "spawn"},
        jellyfish: {models: false, speck: "fry", egg: "spawn"}, worm: {models: false, speck: "grub", egg: null}, flatfish: {models: true, speck: "fry", egg: "spawn"}
    };
    for (const [plan, want] of Object.entries(every)) {
        const water = want.speck === "fry";
        const got = {models: broodModels({care: "none"}, plan), speck: broodSpeck(plan, water), egg: broodEggLook({...brood, model_slug: `x-${plan}`, care: "none", hold: null}, plan, water)?.egg ?? null};
        assert.deepEqual(got, want, plan);
    }
});

test("eggs keep their places as the clutch thins (the k-th egg does not move when another goes)", () => {
    for (const layout of ["heap", "clump", "string", "patch"] as const) {
        const before = eggSpot(layout, 2, 9, 0.3);
        assert.deepEqual(eggSpot(layout, 2, 9, 0.3), before);
        for (let k = 0; k < 60; k++) {
            const p = eggSpot(layout, k, 60, 0.7);
            assert.ok(Math.hypot(p.x, p.z) < 2.2 && Number.isFinite(p.y));
        }
    }
});

const NEST: BroodPlace = {x: 10, z: 20, y: 0.5, top: 0.5, yaw: 0, water: false};

test("the attending parent: on its eggs, beside them, or fanning them, for as long as it is asked", () => {
    for (const epoch of [T0, T0 + 3600, T0 + 86400 * 3]) {
        const sit = carerPose("sit", false, NEST, 0.5, ID, epoch);
        assert.deepEqual([sit.x, sit.z, sit.state], [10, 20, "rest"]);
        assert.ok(sit.base <= 0.5 && sit.base > 0.4, "low in the cup");
        const guard = carerPose("guard", false, NEST, 0.5, ID, epoch);
        assert.ok(Math.abs(Math.hypot(guard.x - 10, guard.z - 20) - 0.45) < 1e-9);
        assert.equal(guard.state, "scan");
        const fan = carerPose("guard", true, {...NEST, water: true}, 0.08, ID, epoch);
        assert.equal(fan.state, "swim");
        assert.ok(fan.base > NEST.y && fan.pitch > 0, "over the eggs, head down to them");
    }
    const a = carerPose("guard", true, NEST, 0.08, ID, T0).pitch;
    const b = carerPose("guard", true, NEST, 0.08, ID, T0 + 0.3).pitch;
    assert.notEqual(a, b, "the fanning moves");
});

test("a raid: the hunter comes to the brood, feeds there, and goes back to its day", () => {
    const from = {x: 0, z: 20, y: 0, yaw: 0};
    const ground = () => 0;
    const at = (s: number) => raidPose(s, 6, from, from, {...NEST, y: 0}, 1, 0.3, 1, false, ground);
    assert.equal(at(1)!.state, "walk");
    assert.ok(at(1)!.x < at(8)!.x, "towards the nest");
    const feeding = at(RAID_WALK + 2)!;
    assert.equal(feeding.state, "eat");
    assert.equal(feeding.meal, "eating");
    assert.ok(Math.hypot(feeding.x - 10, feeding.z - 20) < 1, "at the nest's edge");
    assert.equal(at(RAID_WALK + 6 + 3)!.state, "walk");
    assert.equal(at(RAID_WALK + 6 + 60), null, "back at its day: its own again");
    // Too far to walk in the time: it is at the nest from the start.
    const far = raidPose(1, 6, {x: -900, z: 20, y: 0, yaw: 0}, null, {...NEST, y: 0}, 1, 0.3, 1, false, ground)!;
    assert.ok(Math.hypot(far.x - 10, far.z - 20) < 1);
});

test("who attends: the sex that sits and leads in its kind (a duck, not the drake; an emu's father; a mammal's mother)", () => {
    assert.equal(broodCareSex({model_slug: "mallard", kind: "k"}, "bird"), "female", "a mallard duck incubates and leads the ducklings");
    assert.equal(broodCareSex({model_slug: "american-robin", kind: "k"}, "bird"), "female", "a robin's female incubates");
    assert.equal(broodCareSex({model_slug: "emu", kind: "k"}, "bird"), "male", "an emu's father sits (its recipe's maleSits)");
    assert.equal(broodCareSex({model_slug: "red-fox", kind: "k"}, "mammal"), "female");
    assert.equal(broodCareSex({model_slug: "rock-dove", kind: "k"}, "bird"), null, "both sit: the engine's carer as it is");
});

test("hatchlings come out scattered, each its own way; some make for the parent or the water", () => {
    const n = 6;
    const target = {x: 14, z: 20};
    const at = (s: number) => Array.from({length: n}, (_, k) => hatchPose(s, k, n, NEST, 0.6, ID, [target])!);
    // (All out of the egg by then: the last comes out up to 2.4 s after the first, and takes 1.4 s to be clear.)
    const out = at(HATCH_ROCK + 3.9);
    const bearings = out.map((p) => Math.atan2(p.x - NEST.x, p.z - NEST.z)).sort((a, b) => a - b);
    const gaps = bearings.map((b, i) => (i ? b - bearings[i - 1] : b + 2 * Math.PI - bearings[n - 1]));
    assert.ok(Math.max(...gaps) - Math.min(...gaps) > 0.3, "not evenly spaced round the nest");
    const radii = out.map((p) => Math.hypot(p.x - NEST.x, p.z - NEST.z));
    assert.ok(Math.max(...radii) - Math.min(...radii) > 0.05, "not on one ring");
    const later = at(11.5);
    assert.ok(later.some((p) => Math.hypot(p.x - target.x, p.z - target.z) < Math.hypot(NEST.x - target.x, NEST.z - target.z) - 0.1), "some head for the parent");
    assert.deepEqual(at(HATCH_ROCK + 3.9).map((p) => [p.x, p.z]), out.map((p) => [p.x, p.z]), "the same for every viewer");
});

test("nestlings are heads and gapes in the cup, not small birds: their size honest to the parent's", () => {
    assert.equal(broodNestlings({care: "nest"}, "bird"), true);
    assert.equal(broodModels({care: "nest"}, "bird"), false, "no stand-in model sits in the cup");
    assert.equal(broodNestlings({care: "follow"}, "bird"), false, "ducklings are walking models");
    assert.equal(nestlingLength(0.25, 0), 0.25 * 0.26);
    assert.ok(nestlingLength(0.25, 1) < 0.25 && nestlingLength(0.25, 1) > nestlingLength(0.25, 0.5));
    assert.equal(nestlingLength(0.25, 5), nestlingLength(0.25, 1));
});

// MARK: The layer

type E = {id: string; act: ActPose | null; x: number; z: number};

function world(tier: "high" | "medium" | "low" = "high", chases = true, plans: Record<string, string> = {mallard: "bird", "grey-heron": "bird", "common-frog": "frog", "red-fox": "mammal", "american-robin": "bird"}, waterTop: (x: number, z: number) => number = () => 0, ground: (x: number, z: number) => number = () => 0, opts: {place?: (i: number) => BroodPlace; drawn?: (e: E) => boolean} = {}) {
    const entries = new Map<string, E>();
    /** How often the layer asked the scene where something is or what is under a point (each a pose or a terrain sample there). */
    const asked = {body: 0, scheduleAt: 0, ground: 0, waterTop: 0};
    const meals: Array<{predator: string; prey: string; at: string}> = [];
    const dropped: string[] = [];
    let relayouts = 0;
    const host: LiveBroodsHost<E> = {
        find: (id) => entries.get(id) ?? null,
        out: (id) => entries.has(id),
        plan: (slug) => plans[slug] ?? null,
        place: (animals) => new Map(animals.map((a, i) => [a.id, opts.place ? opts.place(i) : {...NEST, y: 0, top: 0}])),
        adultLength: () => 0.5,
        body: (e) => (asked.body++, {x: e.act?.x ?? e.x, z: e.act?.z ?? e.z, base: 0, yaw: 0, length: 0.5}),
        drawn: opts.drawn,
        scheduleAt: (e) => (asked.scheduleAt++, {x: e.x, z: e.z, y: 0, yaw: 0}),
        ground: (x, z) => (asked.ground++, ground(x, z)),
        waterTop: (x, z) => (asked.waterTop++, waterTop(x, z)),
        walk: () => 1,
        flies: () => false,
        setAct: (e, pose) => void (e.act = pose),
        busy: () => false,
        addMeals: (acts) => void meals.push(...acts.map((m) => ({predator: m.predator.id, prey: m.prey.id, at: m.at}))),
        catchAt: (predator, prey) => (chases ? T0 + 60 + ARK_ACT_HOLD_SECONDS + 6 : (void predator, void prey, null)),
        dropMeal: (predator, prey) => void dropped.push(`${predator}>${prey}`),
        relayout: () => void relayouts++
    };
    const layer = new LiveBroods<E>(host);
    layer.tier = tier;
    const drawn = {nests: 0, eggs: 0, specks: 0};
    const sink: BroodSink = {nest: () => void drawn.nests++, egg: () => void drawn.eggs++, speck: () => void drawn.specks++, nestling: () => void drawn.specks++};
    const base = {animals: [{id: A, model_slug: "mallard"}, {id: B, model_slug: "mallard"}, {id: HUNTER.id, model_slug: "grey-heron"}] as unknown as ArkAnimal[]} as ArkSnapshot;
    const add = (id: string, x = 0, z = 0) => void entries.set(id, {id, act: null, x, z});
    /** The scene's side of a layout: every roster animal (the stand-ins too) gets an entry. */
    const layout = () => {
        const roster = layer.roster(base);
        for (const animal of roster.animals) if (!entries.has(animal.id)) add(animal.id, 10, 20);
        for (const id of Array.from(entries.keys())) if (!roster.animals.some((a) => a.id === id)) entries.delete(id);
        return roster;
    };
    const step = (epoch: number, view: {x: number; z: number} | null = null, reach = Infinity) => {
        drawn.nests = drawn.eggs = drawn.specks = 0;
        layer.step(epoch, sink, view, reach);
        return {...drawn};
    };
    return {layer, entries, meals, dropped, base, add, layout, step, asked, relayouts: () => relayouts};
}

test("a parent guarding a body length off its eggs stands on what is there: a slope's ground, or the water's top at a bank", () => {
    // (The nest at (10, 20) in a hollow: the ground rising half a metre a metre all round it; in the second world a pond's
    // top 0.3 m up from 0.3 m out, over a bed 0.1 m up.)
    const out = (x: number, z: number) => Math.hypot(x - 10, z - 20);
    for (const pond of [false, true]) {
        const ground = (x: number, z: number) => (pond ? Math.min(out(x, z) * 0.5, 0.1) : out(x, z) * 0.5);
        const top = (x: number, z: number) => (pond && out(x, z) > 0.3 ? 0.3 : -1);
        const w = world("high", true, undefined, top, ground);
        w.layer.set(read(T0, [mallard({laid_ark_day: DAY, stage_ark_day: DAY, hold: "guard"})]), T0);
        w.layout();
        let checked = 0;
        for (let t = 30; t <= 600; t += 37) {
            w.step(T0 + t);
            const act = w.entries.get(A)!.act!;
            if (act.state === "walk") continue;
            assert.ok(out(act.x, act.z) > 0.3, "a body length off the eggs");
            const under = top(act.x, act.z) > ground(act.x, act.z) ? top(act.x, act.z) : ground(act.x, act.z);
            assert.ok(Math.abs(act.base - under) < 1e-9, `on what is under it at t ${t}: ${act.base}, not ${under}`);
            assert.equal(act.state, pond ? "swim" : "scan");
            checked++;
        }
        assert.ok(checked > 5);
    }
});

test("off: no stand-ins, the roster is the read itself, nothing drawn, nothing posed", () => {
    const w = world();
    w.layer.set(ARK_BROODS_OFF, T0);
    assert.equal(w.layer.size, 0);
    assert.equal(w.layer.roster(w.base), w.base, "the very same object: nothing is laid out again");
    w.layout();
    assert.deepEqual(w.step(T0), {nests: 0, eggs: 0, specks: 0});
    assert.equal(w.entries.get(A)!.act, null);
    assert.deepEqual(w.layer.pins(T0), []);
});

test("eggs: the record's count where it was laid, the parent on them; a clutch seen laid comes egg by egg", () => {
    const w = world();
    w.layer.set(read(T0, [mallard({laid_ark_day: DAY, stage_ark_day: DAY})]), T0);
    w.layout();
    assert.equal(w.layer.roster(w.base), w.base, "eggs are no animals");
    assert.equal(w.step(T0 + 0.1).eggs < 9, true, "the first moment: not all laid yet");
    const later = w.step(T0 + 30);
    assert.deepEqual({nests: later.nests, eggs: later.eggs}, {nests: 1, eggs: 9});
    const sitter = w.entries.get(A)!;
    assert.equal(sitter.act?.state, "rest");
    assert.deepEqual([sitter.act!.x, sitter.act!.z], [10, 20], "on the nest, the record's place");
    assert.equal(w.entries.get(B)!.act, null, "only the attending parent");
    // Still there a real day later (the whole egg stage), and let go when the read no longer has the brood.
    w.step(T0 + 86400);
    assert.equal(w.entries.get(A)!.act?.state, "rest");
    w.layer.set(read(T0 + 86400, []), T0 + 86400);
    w.step(T0 + 86401);
    assert.equal(w.entries.get(A)!.act, null);
});

test("LAYING-DELAY: a brood made at the mating, its laying day 7 days ahead: no eggs, no sitter, 'Expecting eggs'; on the day, egg by egg", () => {
    // (The engine's `laying_delay`, app repo docs/ark/laying-delay.md: a bird's eggs come about 7 Ark days after the mating.)
    const LAY = T0 + 7 * FIXTURE_ARK_DAY_SECONDS;
    const brood = mallard({laid_ark_day: DAY + 7, stage_ark_day: DAY, next_ark_day: DAY + 7 + 28});
    const w = world();
    const got = read(T0, [brood]);
    w.layer.set(got, T0);
    w.layout();
    for (const t of [0.1, 30, 3600, 7 * FIXTURE_ARK_DAY_SECONDS - 1]) {
        assert.deepEqual(w.step(T0 + t), {nests: 0, eggs: 0, specks: 0}, `nothing laid at +${t} s: no eggs, no clutch`);
        assert.equal(w.entries.get(A)!.act, null, "nobody sits: the duck goes about her day");
        assert.equal(w.entries.get(B)!.act, null);
    }
    assert.deepEqual(w.layer.debug(T0 + 60).map((b) => [b.unlaid, b.eggs]), [[true, 0]]);
    assert.equal(w.layer.closeUp(10, 20, 30), 30, "no clutch to come close to");
    // (A Mallard's recipes have no nest-building: nothing extra is acted.)
    assert.equal(w.layer.preLayCue(A, T0 + 60), null);
    // The card: "Expecting eggs" until the day, the clutch's count after it.
    const card = got.broods[0];
    assert.equal(arkBroodUnlaid(card, arkBroodsDayAt(got, T0 * 1000)), true);
    assert.equal(arkBroodCardLine(card, null, "en", an, arkBroodsDayAt(got, T0 * 1000)).head, "Expecting eggs");
    assert.equal(arkBroodCardLine(card, null, "en", an, arkBroodsDayAt(got, (LAY + 1) * 1000)).head, "9 eggs");
    assert.equal(arkBroodCardLine(card, null, "en", an).head, "9 eggs", "no clock given: as before");
    // The day comes: the clutch is laid egg by egg (the `layAt` path) and the duck walks onto it.
    const first = w.step(LAY + 0.1).eggs;
    assert.ok(first > 0 && first < 9, `the first moment: some laid, not all (${first})`);
    const later = w.step(LAY + 30);
    assert.deepEqual({nests: later.nests, eggs: later.eggs}, {nests: 1, eggs: 9});
    assert.equal(w.entries.get(A)!.act?.state, "rest", "on her eggs");
    assert.deepEqual(w.layer.debug(LAY + 30).map((b) => [b.unlaid, b.eggs]), [[false, 9]]);
    // A clutch laid before the page opened is unchanged: all there at once, the parent on it.
    const old = world();
    old.layer.set(read(T0, [mallard({laid_ark_day: DAY - 2, stage_ark_day: DAY - 2})]), T0);
    old.layout();
    assert.equal(old.step(T0 + 0.1).eggs, 9);
});

test("LAYING-DELAY: before the laying day a nest-builder builds the brood's own nest (its kind's recipe); a sea turtle walks up the beach", () => {
    assert.equal(preLayRecipe("african-fish-eagle"), "nest_build", "a bird that builds");
    assert.equal(preLayRecipe("american-alligator"), "nest_build", "an alligator's mound");
    assert.equal(preLayRecipe("green-sea-turtle"), "beach_nest", "the nesting walk up the beach");
    assert.equal(preLayRecipe("leopard-tortoise"), "dig_burrow~nest");
    assert.equal(preLayRecipe("mallard"), null, "none in its recipes: nothing extra");
    const LAY = T0 + 7 * FIXTURE_ARK_DAY_SECONDS;
    const w = world("high", true, {"african-fish-eagle": "bird", "grey-heron": "bird"});
    w.layer.set(read(T0, [mallard({name: "African Fish Eagle", model_slug: "african-fish-eagle", care: "nest", hold: "sit", laid_ark_day: DAY + 7, stage_ark_day: DAY})]), T0);
    w.layout();
    // Its parents play the nest-building from the mating to the laying day, at the brood's own nest, which grows.
    assert.equal(w.layer.preLayCue(A, T0 + 60), "nest_build");
    assert.equal(w.layer.preLayCue(B, T0 + 60), "nest_build");
    assert.equal(w.layer.preLayCue(A, T0 - 60), null, "not before the mating");
    assert.equal(w.layer.preLayCue(A, LAY + 1), null, "laid: done");
    assert.equal(w.layer.preLayCue(HUNTER.id, T0 + 60), null, "nobody else's");
    w.step(T0 + 1);
    const early = w.layer.buildSite(A, T0 + 60)!;
    const late = w.layer.buildSite(A, LAY - 60)!;
    const place = w.layer.debug(T0 + 60)[0].place!;
    assert.deepEqual([early.x, early.y, early.z, early.eggs, early.chicks], [place.x, place.y, place.z, 0, 0], "the brood's own nest, empty");
    assert.ok(early.stage < late.stage && late.stage < 1, "built up over the days, never finished before the eggs");
    assert.equal(w.layer.buildSite(A, LAY + 1), null);
    assert.deepEqual(w.step(T0 + 3600), {nests: 1, eggs: 0, specks: 0}, "the cup being built, no eggs in it");
    assert.equal(w.entries.get(A)!.act, null, "nobody sits on it");
    assert.equal(w.step(LAY + 30).eggs, 9, "laid on the day");
});

test("the engine's carer is the drake: the duck of the pair sits; a pair with no duck out has no sitter drawn", () => {
    const w = world();
    w.layer.set(read(T0, [mallard({carer: B})]), T0);
    w.layout();
    w.step(T0 + 30);
    assert.equal(w.entries.get(A)!.act?.state, "rest", "the duck on the eggs");
    assert.equal(w.entries.get(B)!.act, null, "never the drake");
    w.entries.delete(A);
    w.step(T0 + 31);
    assert.equal(w.entries.get(B)!.act, null, "the duck not out: no drake sitting in her place");
});

test("a nest raid is acted: the hunter pinned, at the nest, and the record's count of eggs goes one by one", () => {
    const w = world();
    w.layer.set(read(T0, [mallard()]), T0);
    w.layout();
    assert.equal(w.step(T0 + 5).eggs, 9);
    const b = mallard({count: 6, taken: 3});
    b.losses = [rawLoss(991, T0 + 60, DAY, "taken", 3, 6, HUNTER)];
    w.layer.set(read(T0 + 61, [b]), T0 + 61);
    const start = T0 + 60 + ARK_ACT_HOLD_SECONDS;
    assert.equal(w.step(T0 + 62).eggs, 9, "held until the act: the eggs are still there though the record's count has dropped");
    assert.deepEqual(w.layer.pins(start - 30), [HUNTER.id], "the hunter is drawn for its act");
    assert.deepEqual(w.layer.raids(start + 1), [], "not a hunt until it is acted");
    w.step(start + 1);
    const hunter = w.entries.get(HUNTER.id)!;
    assert.equal(hunter.act?.state, "walk");
    assert.deepEqual(w.layer.raids(start + 2), [{predator: HUNTER.id, t0: start}], "WATCH ranks it as a hunt");
    const seen: number[] = [];
    for (let s = RAID_WALK - 1; s <= RAID_WALK + 6; s += 0.25) seen.push(w.step(start + s).eggs);
    assert.equal(hunter.act === null || hunter.act.state !== "eat", true);
    assert.deepEqual(Array.from(new Set(seen)), [9, 8, 7, 6], "one by one, never back up");
    assert.equal(w.step(start + RAID_WALK + 2).eggs < 9, true);
    w.step(start + RAID_WALK + 1);
    assert.equal(w.entries.get(HUNTER.id)!.act?.state, "eat");
    const giving = w.entries.get(A)!.act!;
    assert.ok(Math.hypot(giving.x - 10, giving.z - 20) > 0.5, "the parent gives way");
    // Over: the hunter its own again, the parent back on what is left.
    w.step(start + 200);
    assert.equal(w.entries.get(HUNTER.id)!.act, null);
    assert.equal(w.step(start + 201).eggs, 6);
    assert.deepEqual([w.entries.get(A)!.act!.x, w.entries.get(A)!.act!.z], [10, 20]);
    assert.deepEqual(w.layer.pins(start + 300), []);
});

test("a take read long after it happened is not replayed: the eggs are simply gone", () => {
    const w = world();
    const b = mallard({count: 6, taken: 3});
    b.losses = [rawLoss(991, T0 - 3600, DAY, "taken", 3, 6, HUNTER)];
    w.layer.set(read(T0, [b]), T0);
    w.layout();
    assert.equal(w.step(T0 + 1).eggs, 6);
    assert.deepEqual(w.layer.pins(T0 + 1), []);
});

test("young: stand-ins from the record, never more than the count, within the tier's caps; the rest instanced", () => {
    for (const tier of ["high", "medium", "low"] as const) {
        const w = world(tier);
        w.layer.set(read(T0, [mallard({stage: "young", count: 9, stage_count: 9, stage_ark_day: DAY, hold: null})]), T0);
        const roster = w.layout();
        const standIns = roster.animals.filter((a) => a.id.startsWith("brood:"));
        assert.equal(standIns.length, BROOD_MODELS[tier]);
        assert.equal(w.layer.roster(w.base), roster, "the same roster object until something changes");
        for (const s of standIns) {
            assert.equal(s.origin, "born");
            assert.equal(s.born_ark_day, DAY, "as old as its brood: drawn at young scale");
            assert.equal(s.mine, false);
            assert.deepEqual(w.layer.parentsOf(s.id), [A], "they keep to the parent the record says attends them");
            assert.equal(w.layer.parentFor(s.id), A, "a tap chooses the parent attending it");
        }
        assert.equal(w.layer.parentsOf(A), null);
        const drawn = w.step(T0 + 60);
        assert.equal(standIns.length + drawn.specks, 9, "every member is drawn once: a model or a speck");
        assert.equal(drawn.eggs, 0);
    }
    // Two members: two stand-ins, no specks.
    const w = world();
    w.layer.set(read(T0, [mallard({stage: "young", count: 2, stage_count: 2, start: 9, stage_ark_day: DAY, hold: null})]), T0);
    assert.equal(w.layout().animals.filter((a) => a.id.startsWith("brood:")).length, 2);
    assert.equal(w.step(T0 + 60).specks, 0);
    // Tadpoles are never small frogs: specks only, in proportion to what is left of 600.
    const frogs = world();
    frogs.layer.set(read(T0, [mallard({model_slug: "common-frog", name: "Common Frog", stage: "young", count: 300, start: 1200, stage_count: 600, care: "none", hold: null, carer: null, stage_ark_day: DAY})]), T0);
    assert.equal(frogs.layer.roster(frogs.base), frogs.base);
    assert.equal(frogs.step(T0 + 60).specks, 20);
});

test("the stand-ins of every brood together stay within the tier's share of the live budget", () => {
    const w = world("low");
    const many = Array.from({length: 60}, (_, i) => mallard({id: `${ID.slice(0, -3)}${String(i).padStart(3, "0")}`, stage: "young", count: 8, stage_count: 8, stage_ark_day: DAY, hold: null, nest: {slot: 90 + i, slot_rank: 0}}));
    w.layer.set(read(T0, many), T0);
    const standIns = w.layer.roster(w.base).animals.filter((a) => a.id.startsWith("brood:"));
    assert.equal(standIns.length, BROOD_MODELS_MOST.low);
    w.layout();
    assert.equal(w.step(T0 + 60).specks + standIns.length, 60 * 8, "the broods beyond the share are instanced whole");
});

test("a frame's work for broods out of the camera's reach does not grow with how many there are: nothing asked of the scene, posed or pinned (takes and drive-offs alike)", () => {
    // (Eggs with a parent sitting, guarding or with none; young led about or kept at the nest; each with a raid or a
    // chase in its time; nests 40 m apart far off, none of them drawn. The camera at the origin, its reach 80 m.)
    const run = (n: number, view: {x: number; z: number}) => {
        const w = world("low", true, undefined, undefined, undefined, {place: (i) => ({x: 1000 + (i % 20) * 40, z: 1000 + Math.floor(i / 20) * 40, y: 0, top: 0, yaw: 0, water: false}), drawn: () => false});
        const broods = Array.from({length: n}, (_, i) => {
            const young = i % 2 === 1;
            const b = mallard({id: `${ID.slice(0, -3)}${String(i).padStart(3, "0")}`, stage: young ? "young" : "egg", count: 6, stage_count: young ? 6 : 9, taken: 2, stage_ark_day: young ? DAY - 1 : DAY - 10, care: i % 4 === 1 ? "nest" : "follow", hold: young ? null : i % 4 === 2 ? "guard" : "sit", nest: {slot: 90 + i, slot_rank: 0}});
            b.losses = [rawLoss(1000 + i, T0 + 30 + (i % 7) * 20, DAY, "taken", 2, 6, HUNTER)];
            return b;
        });
        w.layer.set(read(T0 + 1, broods), T0 + 1);
        w.layout();
        // (And a raid held off at each, the guard driving the hunter off: phase B's drive-offs.)
        w.layer.heldOff(broods.map((b, i) => ({key: `held:${i}`, brood: b.id, hunter: HUNTER, guard: A, atMs: (T0 + 40 + (i % 5) * 30) * 1000})), T0 + 2);
        w.step(T0 + 2, view, 80);
        const before = {...w.asked};
        const pinned = new Set<string>();
        let posed = 0;
        for (let t = 3; t <= 600; t += 0.5) {
            w.step(T0 + t, view, 80);
            for (const id of w.layer.pins(T0 + t)) pinned.add(id);
            w.entries.forEach((e) => {
                if (e.act) posed++;
            });
        }
        const asked = Object.values(w.asked).reduce((a, b) => a + b, 0) - Object.values(before).reduce((a, b) => a + b, 0);
        return {asked, posed, pinned: pinned.size, relayouts: w.relayouts()};
    };
    const few = run(10, {x: 0, z: 0});
    const many = run(200, {x: 0, z: 0});
    assert.deepEqual(few, {asked: 0, posed: 0, pinned: 0, relayouts: few.relayouts});
    assert.deepEqual(many, {asked: 0, posed: 0, pinned: 0, relayouts: few.relayouts}, "as many layouts for 200 as for 10: the takes out of reach deal no stand-ins");
    // (The same broods with the camera among them: acted, so the test above is not empty.)
    const among = run(10, {x: 1000, z: 1000});
    assert.ok(among.asked > 0 && among.posed > 0 && among.pinned === 2, JSON.stringify(among)); // (the hunter, and the guard driving it off)
});

test("while the kinds' models come in, broods placed out of reach are dealt their stand-ins in one layout, not one each; one within reach at once", () => {
    // (Twenty broods of young, each of its own kind, their models coming in one every two seconds after the read; the
    // camera at the origin, its reach 80 m. Each layout is the whole scene laid out again: a long frame.)
    const run = (at: {x: number; z: number}) => {
        const plans: Record<string, string> = {"grey-heron": "bird"};
        const w = world("low", true, plans, undefined, undefined, {place: () => ({...at, y: 0, top: 0, yaw: 0, water: false})});
        const broods = Array.from({length: 20}, (_, i) => mallard({id: `${ID.slice(0, -3)}${String(i).padStart(3, "0")}`, model_slug: `kind-${i}`, stage: "young", count: 6, stage_count: 6, stage_ark_day: DAY - 1, hold: null, nest: {slot: 90 + i, slot_rank: 0}}));
        w.layer.set(read(T0, broods), T0);
        w.layout();
        const first = w.relayouts();
        let dealtFirst = -1;
        for (let t = 0.5; t <= 90; t += 0.5) {
            if (Number.isInteger(t / 2) && t / 2 <= 20) plans[`kind-${t / 2 - 1}`] = "bird";
            w.step(T0 + t, {x: 0, z: 0}, 80);
            if (dealtFirst < 0 && w.layout().animals.some((a) => a.id === arkBroodMemberId(broods[0].id, 0))) dealtFirst = t;
        }
        return {layouts: w.relayouts() - first, dealtFirst, standIns: w.layout().animals.filter((a) => a.id.startsWith(ARK_BROOD_MEMBER_PREFIX)).length};
    };
    const far = run({x: 1000, z: 1000});
    assert.equal(far.layouts, 1, `one layout once the last is in, not one each: ${JSON.stringify(far)}`);
    assert.equal(far.standIns, 40, "all of them dealt (two each on the low tier)");
    const near = run({x: 10, z: 20});
    assert.ok(near.dealtFirst > 0 && near.dealtFirst <= 4.5, `within reach, dealt its own as its model is in: ${JSON.stringify(near)}`);
    assert.equal(near.standIns, 40);
});

test("a take of young that can run is a chase by live-meals; the others taken with it go at the catch", () => {
    const w = world();
    w.layer.set(read(T0, [mallard({stage: "young", count: 9, stage_count: 9, stage_ark_day: DAY - 1, hold: null})]), T0);
    w.layout();
    const b = mallard({stage: "young", count: 7, stage_count: 9, taken: 2, stage_ark_day: DAY - 1, hold: null});
    b.losses = [rawLoss(992, T0 + 60, DAY, "taken", 2, 7, HUNTER, {t: T0 + 60, predator: {x: 0, z: 0}, prey: {x: 10, z: 20, r: 2.5}})];
    w.layer.set(read(T0 + 61, [b]), T0 + 61);
    w.layout();
    const start = T0 + 60 + ARK_ACT_HOLD_SECONDS;
    assert.equal(w.step(start - 60).specks + 6, 9, "all nine still there before the act");
    assert.equal(w.meals.length, 0);
    w.step(start - 10);
    assert.equal(w.meals.length, 1, "handed to live-meals once, before its walk begins");
    assert.equal(w.meals[0].predator, HUNTER.id);
    assert.equal(w.meals[0].prey.startsWith("brood:"), true);
    w.step(start - 5);
    assert.equal(w.meals.length, 1);
    w.step(start + 60);
    w.layout();
    assert.equal(w.step(start + 61).specks + w.layer.roster(w.base).animals.filter((a) => a.id.startsWith("brood:")).length, 7);
});

test("a chase live-meals cannot act (a fox and ducklings on the water) becomes a raid where the brood is", () => {
    const w = world("high", false);
    w.layer.set(read(T0, [mallard({stage: "young", count: 9, stage_count: 9, stage_ark_day: DAY - 1, hold: null})]), T0);
    w.layout();
    w.entries.get(A)!.x = 40;
    const b = mallard({stage: "young", count: 7, stage_count: 9, taken: 2, stage_ark_day: DAY - 1, hold: null});
    b.losses = [rawLoss(992, T0 + 60, DAY, "taken", 2, 7, HUNTER)];
    w.layer.set(read(T0 + 61, [b]), T0 + 61);
    w.layout();
    const start = T0 + 60 + ARK_ACT_HOLD_SECONDS;
    w.step(start - 10);
    assert.equal(w.meals.length, 1);
    w.step(start + 1.5);
    assert.equal(w.dropped.length, 1, "live-meals lets it go");
    assert.deepEqual(w.layer.raids(start + 3).map((r) => r.predator), [HUNTER.id], "a hunt for WATCH all the same");
    w.step(start + 3);
    assert.equal(w.entries.get(HUNTER.id)!.act?.meal, "hunting");
    w.step(start + 1.5 + RAID_WALK + 1);
    const feeding = w.entries.get(HUNTER.id)!.act!;
    assert.equal(feeding.state, "eat");
    assert.ok(Math.hypot(feeding.x - 40, feeding.z - 20) < 2, `where the young are with their parent, not at the nest: ${feeding.x},${feeding.z}`);
    w.step(start + 120);
    w.layout();
    assert.equal(w.step(start + 121).specks + w.layer.roster(w.base).animals.filter((a) => a.id.startsWith("brood:")).length, 7, "the two are gone");
    assert.equal(w.entries.get(HUNTER.id)!.act, null);
});

test("a take of young out on the water by a hunter that cannot go there: acted at the record's place on dry ground, the taken ones come to it", () => {
    // (The pond from x 30 on; the duck and her young are out on it; the record has the take at the nest, on the bank.)
    const w = world("high", false, undefined, (x) => (x > 30 ? 0.4 : 0));
    w.layer.set(read(T0, [mallard({stage: "young", count: 9, stage_count: 9, stage_ark_day: DAY - 1, hold: null})]), T0);
    w.layout();
    w.entries.get(A)!.x = 40;
    for (let i = 0; i < 6; i++) w.entries.get(arkBroodMemberId(ID, i))!.x = 41 + i * 0.3;
    w.step(T0 + 30);
    const b = mallard({stage: "young", count: 7, stage_count: 9, taken: 2, stage_ark_day: DAY - 1, hold: null});
    b.losses = [rawLoss(993, T0 + 60, DAY, "taken", 2, 7, HUNTER, {t: T0 + 60, predator: {x: 0, z: 20}, prey: {x: 10, z: 20, r: 2.5}})];
    w.layer.set(read(T0 + 61, [b]), T0 + 61);
    w.layout();
    const start = T0 + 60 + ARK_ACT_HOLD_SECONDS;
    w.step(start - 10);
    w.step(start + 1.5);
    assert.equal(w.dropped.length, 1, "no chase onto the water");
    w.step(start + 3);
    const coming = w.entries.get(arkBroodMemberId(ID, 5))!.act!;
    assert.ok(coming && !coming.hidden && coming.x < 47, "the last stand-in leaves the brood for the take's place");
    w.step(start + 1.5 + RAID_WALK + 0.5);
    const feeding = w.entries.get(HUNTER.id)!.act!;
    assert.equal(feeding.state, "eat");
    assert.ok(Math.hypot(feeding.x - 10, feeding.z - 20) < 2, `at the record's place on the bank, never on the pond: ${feeding.x},${feeding.z}`);
    for (const i of [4, 5]) {
        const member = w.entries.get(arkBroodMemberId(ID, i))!.act!;
        assert.ok(Math.hypot(member.x - 10, member.z - 20) < 1.5 && member.state !== "swim", `the taken one is at the take: ${member.x},${member.z}`);
    }
    assert.equal(w.entries.get(arkBroodMemberId(ID, 0))!.act, null, "the others stay with their parent");
    // (Two members: four seconds of feeding; the first is gone halfway.)
    w.step(start + 1.5 + RAID_WALK + 2.5);
    assert.equal(w.entries.get(arkBroodMemberId(ID, 5))!.act!.hidden, true, "taken one by one as it feeds");
    assert.equal(w.entries.get(arkBroodMemberId(ID, 4))!.act!.hidden, false);
    w.step(start + 120);
    w.layout();
    assert.equal(w.step(start + 121).specks + w.layer.roster(w.base).animals.filter((a) => a.id.startsWith("brood:")).length, 7, "seven left");
});

test("losses with no cause: the members fade where they are; no hunter, no act, no pin", () => {
    const w = world();
    w.layer.set(read(T0, [mallard({stage: "young", count: 4, stage_count: 4, stage_ark_day: DAY - 1, hold: null})]), T0);
    w.layout();
    w.step(T0 + 30);
    const b = mallard({stage: "young", count: 2, stage_count: 4, lost: 2, stage_ark_day: DAY - 1, hold: null});
    b.losses = [rawLoss(993, T0 + 60, DAY, "did_not_survive", 2, 2)];
    w.layer.set(read(T0 + 61, [b]), T0 + 61);
    w.layout();
    assert.deepEqual(w.layer.pins(T0 + 62), []);
    w.step(T0 + 63);
    const fading = [2, 3].map((i) => w.entries.get(arkBroodMemberId(ID, i))!.act);
    assert.ok(fading.every((act) => act && act.scale < 1 && act.state === "rest"), "they fade in place");
    for (const act of fading) assert.equal(act!.lying, undefined, "no death act: nothing lies down");
    assert.equal(w.entries.get(arkBroodMemberId(ID, 0))!.act, null, "the survivors are untouched");
    w.step(T0 + 70);
    assert.equal(w.layout().animals.filter((a) => a.id.startsWith("brood:")).length, 2);
    assert.equal(w.meals.length, 0);
});

test("a failed nest stands empty, then fades; no eggs, no parent held on it", () => {
    const w = world();
    w.layer.set(read(T0, [mallard()]), T0);
    w.layout();
    w.step(T0 + 5);
    const gone = mallard({count: 0, lost: 9, outcome: "failed", ended_ark_day: DAY});
    gone.losses = [rawLoss(994, T0 + 60, DAY, "failed", 9, 0)];
    w.layer.set(read(T0 + 61, [], [gone]), T0 + 61);
    const soon = w.step(T0 + 120);
    assert.deepEqual({nests: soon.nests, eggs: soon.eggs}, {nests: 1, eggs: 0});
    assert.equal(w.entries.get(A)!.act, null, "the parent goes back to its day");
    assert.equal(w.step(T0 + 61 + 500).nests, 1, "still standing minutes later");
    assert.equal(w.step(T0 + 61 + 700).nests, 0, "then gone");
});

test("recruitment: no birth; each new animal takes over from a stand-in where it stood", () => {
    const w = world();
    w.layer.set(read(T0, [mallard({stage: "young", count: 3, stage_count: 3, stage_ark_day: DAY - 20, hold: null})]), T0);
    w.layout();
    w.step(T0 + 30);
    for (let i = 0; i < 3; i++) w.entries.get(arkBroodMemberId(ID, i))!.x = 30 + i;
    w.step(T0 + 31);
    const done = mallard({stage: "young", count: 3, stage_count: 3, stage_ark_day: DAY - 20, hold: null, outcome: "independent", ended_ark_day: DAY});
    w.layer.set(read(T0 + 60, [], [done]), T0 + 60);
    assert.equal(w.layout().animals.filter((a) => a.id.startsWith("brood:")).length, 3, "the stand-ins wait for their recruits");
    const recruits = ["r-1", "r-2"];
    w.layer.recruited(ID, recruits);
    for (const id of recruits) w.add(id, 50, 50);
    w.step(T0 + 61);
    const first = w.entries.get("r-1")!.act!;
    assert.ok(Math.abs(first.x - 30) < 1.5 && first.scale === 1 && !first.hidden, "where its stand-in stood, whole: not born again");
    assert.notEqual(first.meal, "birthing");
    assert.equal(w.layer.roster(w.base).animals.filter((a) => a.id.startsWith("brood:")).length, 1, "a stand-in goes as its recruit takes over");
    w.step(T0 + 70);
    assert.equal(w.entries.get("r-1")!.act, null, "then its own");
});

// MARK: The log

const TEXT = {live: {}, replay: {a: "a {animal}", an: "an {animal}"}} as unknown as ArkLiveText;
const row = (id: number, kind: string, extra: Record<string, unknown>) => ({id, kind, at: new Date((T0 + id) * 1000).toISOString(), ark_day: DAY, ...extra});
const duck = {id: A, name: "Mallard", species_profile_id: "sp-mallard", model_slug: "mallard", zone: "wetland"};
const heron = {id: HUNTER.id, name: "Grey Heron", species_profile_id: "sp-heron", model_slug: "grey-heron", zone: "wetland"};

test("the log's brood lines: hatched, taken, held off, failed, recruited; census rows and other rows say nothing", () => {
    const rows = [
        row(1, "laid", {animal: duck, parents: [A, B], brood: {id: ID}, clutch: {eggs: 9, hatch_ark_day: DAY + 20}}),
        row(2, "meal", {animal: heron, other: null, brood: {id: ID, taken: 2, left: 7, stage: "egg", egg: true}, prey: {species_profile_id: "sp-mallard", name: "Mallard", model_slug: "mallard"}}),
        row(3, "escaped", {animal: null, other: heron, brood: {id: ID, defended: true, guard: A}, prey: {species_profile_id: "sp-mallard", name: "Mallard", model_slug: "mallard"}}),
        row(4, "brood_stage", {animal: duck, brood: {id: ID, from: "egg", count: 7, of: 9}}),
        row(5, "meal", {animal: heron, other: null, brood: {id: ID, taken: 14, left: 586, stage: "young"}, prey: {species_profile_id: "sp-frog", name: "Common Frog", model_slug: "common-frog"}}),
        row(6, "brood_loss", {animal: duck, brood: {id: ID, cause: "did_not_survive", count: 1, left: 6}}),
        row(7, "brood_loss", {animal: duck, brood: {id: ID, cause: "failed", count: 6, left: 0, stage: "egg"}}),
        row(8, "birth", {animal: {...duck, id: "r-1"}, parents: [A, B], recruit: true, brood: {id: ID, survivors: 3, of: 9}}),
        row(9, "birth", {animal: {...duck, id: "r-2"}, parents: [A, B], recruit: true, brood: {id: ID, survivors: 3, of: 9}}),
        row(10, "brood_loss", {animal: duck, brood: {id: ID, cause: "unsettled", count: 2, left: 0}}),
        row(11, "meal", {animal: heron, other: duck}),
        row(12, "birth", {animal: {...duck, id: "c-1"}, parents: [A, B]})
    ];
    assert.deepEqual(rows.map(isBroodRow), [true, true, true, true, true, true, true, true, true, true, false, false]);
    const {items, touched} = broodItems(rows, -Infinity, () => false, {words: null, text: TEXT, locale: "en", brood: () => null});
    assert.equal(touched, true);
    assert.deepEqual(items.map((item) => broodText(item)), [
        "Mallard: 2 eggs taken by a Grey Heron · 7 left",
        "Mallard: the parent drove off a Grey Heron",
        "Mallard: 7 eggs hatched",
        "Common Frog: 14 young taken by a Grey Heron · 586 left",
        "Mallard: the nest failed",
        "Mallard: 2 young now on their own",
        "Mallard: 2 young did not settle"
    ]);
    assert.equal(items[0].focus.animalId, HUNTER.id, "a take's tap goes to the hunter");
    assert.equal(items[1].focus.animalId, A, "a held-off raid's tap goes to the parent that stood");
    assert.deepEqual(Array.from(broodRecruitIds(rows)), ["8", "9"], "a recruit's birth is never said or acted as a birth");
    assert.deepEqual(broodRecruits(rows, -Infinity), [{brood: ID, young: ["r-1", "r-2"], parents: [A, B]}]);
    // Said once; nothing older than the cursor; a read with no brood row touches nothing.
    assert.equal(broodItems(rows, -Infinity, () => true, {words: null, text: TEXT, locale: "en", brood: () => null}).items.length, 0);
    assert.equal(broodItems(rows, (T0 + 100) * 1000, () => false, {words: null, text: TEXT, locale: "en", brood: () => null}).items.length, 0);
    assert.equal(broodItems([rows[10], rows[11]], -Infinity, () => false, {words: null, text: TEXT, locale: "en", brood: () => null}).touched, false);
    assert.equal(broodText({key: "meal:x", line: "something"}), null);
    for (const item of items) assert.doesNotMatch(item.line ?? "", /@|brought|user/i, "species only");
});

test("7.2 as of BROODS 3feb455cf: a brood's mated and laid stay the pair's; an escape with a guard and no animal; a carer-lost recruit; a stage past the young says nothing", () => {
    const rows = [
        row(1, "mated", {animal: duck, parents: [A, B], brood: {id: ID}}),
        // (The laying parent is now the row's `animal`, not an egg row: every reader takes its name, kind and parents.)
        row(2, "laid", {animal: duck, parents: [A, B], brood: {id: ID}, clutch: {eggs: 9, hatch_ark_day: DAY + 20}}),
        row(3, "escaped", {other: heron, brood: {id: ID, taken: 0, left: 9, stage: "egg", defended: true, guard: B}, prey: {species_profile_id: "sp-mallard", name: "Mallard", model_slug: "mallard"}}),
        row(4, "meal", {animal: heron, other: null, brood: {id: ID, taken: 2, left: 7, stage: "young"}, prey: {species_profile_id: "sp-mallard", name: "Mallard", model_slug: "mallard"}}),
        row(5, "brood_loss", {animal: duck, brood: {id: ID, cause: "parent_lost", count: 0, left: 7, of: 9, unguarded: true}}),
        row(6, "birth", {animal: {...duck, id: "r-1"}, parents: [A, B], recruit: true, carerLost: true, brood: {id: ID, survivors: 1, of: 9}}),
        row(7, "brood_stage", {animal: duck, brood: {id: ID, from: "young", count: 3, of: 9}})
    ];
    // Which the brood layer acts (the seen layers leave these alone): the take, the drive-off, the recruit. Not the mating or the laying.
    assert.deepEqual(rows.map(isBroodActedRow), [false, false, true, true, false, true, false]);
    const {items} = broodItems(rows, -Infinity, () => false, {words: null, text: TEXT, locale: "en", brood: () => null});
    assert.deepEqual(items.map((item) => broodText(item)), [
        "Mallard: the parent drove off a Grey Heron",
        "Mallard: 2 young taken by a Grey Heron · 7 left",
        "Mallard: the brood goes on without a parent",
        "Mallard: 1 young now on their own"
    ], "the mated and laid rows are the log's own lines; a brood that carries on unguarded was not lost: it goes on without a parent; a stage change past the young says nothing yet");
    // (Unguarded with none of it left: nothing goes on, nothing is said.)
    const none = broodItems([row(9, "brood_loss", {animal: duck, brood: {id: ID, cause: "parent_lost", count: 0, left: 0, of: 9, unguarded: true}})], -Infinity, () => false, {words: null, text: TEXT, locale: "en", brood: () => null}).items;
    assert.deepEqual(none, []);
    // (A brood lost with its parent is still said so.)
    const lost = broodItems([row(8, "brood_loss", {animal: duck, brood: {id: ID, cause: "parent_lost", count: 7, left: 0, of: 9}})], -Infinity, () => false, {words: null, text: TEXT, locale: "en", brood: () => null}).items;
    assert.deepEqual(lost.map((item) => broodText(item)), ["Mallard: the brood was lost with its parent"]);
    assert.equal(items[0].focus.animalId, B, "the drive-off's tap goes to the row's guard");
    assert.deepEqual(broodRecruits(rows, -Infinity), [{brood: ID, young: ["r-1"], parents: [A, B]}], "a recruit whose carers were lost is handed over as any other");
    // A live brood at a stage this client does not know is not drawn (and nothing throws); the others are.
    const later = decodeArkBroods(rawBroodsRead(T0, DAY, [mallard({id: "b100d000-0000-4000-8000-0000000000f1", stage: "floater" as never}), mallard()]));
    assert.deepEqual(later.broods.map((b) => b.id), [ID]);
});

test("every Ark locale has the broods' words, each with its placeholders", () => {
    const root = path.join(process.cwd(), "src/data/locales");
    const files = [path.join(root, "en.json"), path.join(root, "id.json"), ...readdirSync(path.join(root, "ark")).filter((name) => name.endsWith(".json")).map((name) => path.join(root, "ark", name))];
    assert.equal(files.length, 45);
    // (The placeholders' names, also the ones a plural block reads: "{count, plural, one {# egg} other {# eggs}}" has `count`.)
    const holes = (text: string) => Array.from(new Set(Array.from(text.matchAll(/\{\s*(\w+)\s*[,}]/g), (m) => m[1]))).sort().join(",");
    for (const file of files) {
        const words = (JSON.parse(readFileSync(file, "utf8")) as {ark?: {broods?: Record<string, string>}}).ark?.broods;
        assert.ok(words, `${path.basename(file)} has ark.broods`);
        for (const [key, english] of Object.entries(ARK_BROOD_ENGLISH)) {
            assert.equal(typeof words[key], "string", `${path.basename(file)} ${key}`);
            assert.ok(words[key].trim().length > 0, `${path.basename(file)} ${key}`);
            assert.equal(holes(words[key]), holes(english), `${path.basename(file)} ${key}: ${words[key]}`);
        }
        assert.deepEqual(Object.keys(words).sort(), Object.keys(ARK_BROOD_ENGLISH).sort(), path.basename(file));
    }
    assert.deepEqual((JSON.parse(readFileSync(files[0], "utf8")) as {ark: {broods: unknown}}).ark.broods, ARK_BROOD_ENGLISH, "en.json is the English");
});

test("a count beside its noun reads in its language's plural form: 1 egg hatched, 1 egg taken, in the log and on the card", () => {
    const heron = {...HUNTER};
    const duck = {id: A, name: "Mallard", species_profile_id: "sp-mallard", model_slug: "mallard"};
    const rows = [
        row(1, "brood_stage", {animal: duck, brood: {id: ID, from: "egg", count: 1, of: 1}}),
        row(2, "meal", {animal: heron, other: null, brood: {id: ID, taken: 1, left: 0, stage: "egg", egg: true}, prey: {species_profile_id: "sp-mallard", name: "Mallard", model_slug: "mallard"}}),
        row(3, "brood_stage", {animal: duck, brood: {id: ID, from: "egg", count: 2, of: 2}}),
        row(4, "meal", {animal: heron, other: null, brood: {id: ID, taken: 3, left: 1, stage: "egg", egg: true}, prey: {species_profile_id: "sp-mallard", name: "Mallard", model_slug: "mallard"}})
    ];
    const {items} = broodItems(rows, -Infinity, () => false, {words: null, text: TEXT, locale: "en", brood: () => null});
    assert.deepEqual(items.map((item) => broodText(item)), ["Mallard: 1 egg hatched", "Mallard: 1 egg taken by a Grey Heron · 0 left", "Mallard: 2 eggs hatched", "Mallard: 3 eggs taken by a Grey Heron · 1 left"]);
    // The card: a clutch of one that is gone says "1 egg", not "1 eggs".
    const one = arkBroodCardLine(read(T0, [mallard({count: 0, start: 1})]).broods[0], null, "en", an);
    assert.equal(one.head, "1 egg · 0 left");
    // A bundle's own plural words (French: 0 and 1 are singular; Russian: 1 and 21 are one).
    const fr = {logHatched: "{animal} : {count, plural, one {# œuf éclos} other {# œufs éclos}}"};
    const frItems = broodItems(rows.slice(0, 1), -Infinity, () => false, {words: fr, text: TEXT, locale: "fr", brood: () => null}).items;
    assert.deepEqual(frItems.map((item) => broodText(item)), ["Mallard : 1 œuf éclos"]);
});

test("every Ark locale's broods' words read at 1, 2, 5, 21 and 1,200 with no placeholder or # left over, and say the count", () => {
    const root = path.join(process.cwd(), "src/data/locales");
    const files = [path.join(root, "en.json"), path.join(root, "id.json"), ...readdirSync(path.join(root, "ark")).filter((name) => name.endsWith(".json")).map((name) => path.join(root, "ark", name))];
    const countKeys = ["eggs", "eggsAll", "young", "youngAll", "takenBy", "didNotSurvive", "unsettled", "independent", "logHatched", "logBorn", "logRaid", "logTaken", "logRecruited", "logUnsettled", "carried"] as const;
    let plurals = 0;
    for (const file of files) {
        const lang = path.basename(file, ".json");
        const locale = lang;
        const words = (JSON.parse(readFileSync(file, "utf8")) as {ark: {broods: Record<string, string>}}).ark.broods;
        for (const key of countKeys) {
            if (/\{\s*\w+\s*,\s*plural\s*,/.test(words[key])) plurals++;
            for (const n of [1, 2, 5, 21, 1200]) {
                const text = fillBroodWords(words[key], {animal: "Mallard", aPredator: "PREDATOR", count: String(n), start: String(n), left: "3"}, {count: n, start: n, left: 3}, locale);
                assert.doesNotMatch(text, /[{}#]/, `${lang} ${key} at ${n}: ${text}`);
                // (A one may be said in words: "ביצה אחת".)
                if (n > 1) assert.ok(/\p{Nd}/u.test(text), `${lang} ${key} at ${n} says the count: ${text}`);
            }
        }
    }
    assert.ok(plurals >= 100, `the inflecting languages' counts are ICU plurals (${plurals})`);
});

// MARK: Phase B: the drive-off, feeding, Ark Lite

test("a drive-off's style is its kind's: a songbird mobs, a plover leads off, a duck with its young or a fox charges", () => {
    assert.equal(driveStyle("bird", "american-robin", true), "mob", "an American Robin at its nest");
    assert.equal(driveStyle("bird", "killdeer", true), "distract", "a Killdeer (it wades, it flies): the broken-wing display");
    assert.equal(driveStyle("bird", "ruffed-grouse", true), "distract");
    assert.equal(driveStyle("bird", "mallard", true), "charge", "a Mallard with her ducklings");
    assert.equal(driveStyle("bird", "emu", false), "charge", "a bird that does not fly");
    assert.equal(driveStyle("mammal", "red-fox", false), "charge", "a Red Fox at its den");
    assert.equal(driveStyle("reptile", "mugger-crocodile", false), "charge", "a crocodile at its mound");
});

test("the drive-off: the guard faces the hunter, makes its stand at it, and goes back; the hunter stands, gives ground, and goes", () => {
    const home = {x: 0, z: 0, base: 0, yaw: 0, length: 0.5};
    const hunter = {x: 0, z: 3, base: 0, yaw: Math.PI, length: 0.9};
    const ground = () => 0;
    // Before: it stops where it is and faces the hunter.
    const before = driveGuardPose(-2, "charge", home, hunter, ground, null)!;
    assert.deepEqual([before.x, before.z, before.state], [0, 0, "scan"]);
    assert.ok(Math.abs(before.yaw) < 1e-9, "facing it");
    // A rush at it, then the stand face to face, its threat a lunge of the head where there is no clip.
    const rush = driveGuardPose(0.4, "charge", home, hunter, ground, null)!;
    assert.equal(rush.state, "run");
    const stand = driveGuardPose(1.0, "charge", home, hunter, ground, null)!;
    assert.equal(stand.state, "drive_charge");
    assert.ok(Math.hypot(stand.x - hunter.x, stand.z - hunter.z) < 1, "close in at it");
    assert.ok(stand.pitch >= 0);
    // With its kind's clip: the rush stops short, and the clip's own lunge carries it there over the clip's moving share.
    const clip = {seconds: 1.452, moving: [0.1791, 0.3582] as [number, number], distance: 0.26};
    const lungeA = driveGuardPose(0.8 + 0.1, "charge", home, hunter, ground, clip)!;
    const lungeB = driveGuardPose(0.8 + 0.6, "charge", home, hunter, ground, clip)!;
    assert.equal(lungeA.state, "drive_charge");
    assert.ok(lungeB.z - lungeA.z > 0.2, "on toward it as the clip lunges");
    assert.equal(lungeA.pitch, 0, "the clip's own threat, nothing added");
    // On the water it swims at it (the clips are made on foot).
    const wet = driveGuardPose(1.0, "charge", home, hunter, () => 0.4, clip, () => true)!;
    assert.equal(wet.state, "swim");
    // Then back where it was, and done.
    const back = driveGuardPose(DRIVE_SECONDS + 1, "charge", home, hunter, ground, null)!;
    assert.equal(back.state, "walk");
    assert.equal(driveGuardPose(DRIVE_SECONDS + 3, "charge", home, hunter, ground, null), null);
    // A mob: in by air, scolding and jabbing beside it on the ground, a swoop low over its head, and away.
    assert.equal(driveGuardPose(0.5, "mob", home, hunter, ground, null)!.state, "fly");
    const mob = driveGuardPose(2.5, "mob", home, hunter, ground, null)!;
    assert.equal(mob.state, "drive_mob");
    assert.equal(mob.base, 0, "on the ground beside it");
    assert.ok(Math.hypot(mob.x - hunter.x, mob.z - hunter.z) < 2);
    const swoop = driveGuardPose(4.2 + 0.9, "mob", home, hunter, ground, null)!;
    assert.equal(swoop.state, "fly");
    assert.ok(swoop.base > hunter.base + hunter.length * 0.6, "over its head");
    // At a raised nest (the hunter up beside it): scolding from the rim across the cup, a pass over its head and back, again.
    const sitting = {x: 0, z: 0, base: 2, yaw: 0, length: 0.25};
    const perched = {x: 0, z: 0.6, base: 2, yaw: Math.PI, length: 0.45};
    const rimScold = driveGuardPose(1.5, "mob", sitting, perched, ground, null)!;
    assert.equal(rimScold.state, "drive_mob");
    assert.equal(rimScold.base, 2, "on the nest's rim, at its height");
    assert.ok(rimScold.z < 0, "on the far side of the cup from it");
    assert.ok(rimScold.pitch > 0 || driveGuardPose(1.6, "mob", sitting, perched, ground, null)!.pitch > 0, "jabbing at it, without its clip");
    const over = driveGuardPose(3 + 0.6, "mob", sitting, perched, ground, null)!;
    assert.equal(over.state, "fly");
    assert.ok(over.base > perched.base + perched.length * 0.6, "low over its head");
    assert.equal(driveGuardPose(7, "mob", sitting, perched, ground, null)!.state, "drive_mob", "and scolding again");
    assert.equal(driveGuardPose(DRIVE_SECONDS + 3, "mob", sitting, perched, ground, null), null, "then on its eggs again");
    // A broken-wing display: dragging a wing, a few steps, dragging again, ever further off; the hunter following.
    const drag = driveGuardPose(0.5, "distract", home, hunter, ground, null)!;
    assert.equal(drag.state, "drive_distract");
    assert.ok(drag.roll > 0, "a wing down, without its clip");
    const farther = driveGuardPose(7.5, "distract", home, hunter, ground, null)!;
    assert.ok(Math.hypot(farther.x, farther.z) > Math.hypot(drag.x, drag.z) + 0.5, "leading it off");
    // The hunter: in to the brood's edge (a raid's way), its ground stood, then giving ground, then gone.
    const nest: BroodPlace = {x: 0, z: 0, y: 0, top: 0, yaw: 0, water: false};
    const from = {x: 0, z: 10, y: 0, yaw: 0};
    const at = driveHunterPose(RAID_WALK + 1, "charge", from, from, nest, 0.9, 0.3, 1, false, ground, null)!;
    assert.equal(at.state, "scan");
    const giving = driveHunterPose(RAID_WALK + 6, "charge", from, from, nest, 0.9, 0.3, 1, false, ground, null)!;
    assert.ok(Math.hypot(giving.x, giving.z) > Math.hypot(at.x, at.z) + 0.3, "it backs off");
    assert.equal(driveHunterPose(RAID_WALK + DRIVE_SECONDS + 13, "charge", from, from, nest, 0.9, 0.3, 1, false, ground, null), null);
    const lured = driveHunterPose(RAID_WALK + 6, "distract", from, from, nest, 0.9, 0.3, 1, false, ground, {x: 5, z: 0})!;
    assert.ok(lured.x > at.x + 1, "it follows the parent that leads it off");
});

test("a raid held off is acted at the brood from the record: the guard drives the hunter off; nothing is taken", () => {
    const rows = [row(3, "escaped", {animal: null, other: heron, brood: {id: ID, taken: 0, left: 9, stage: "egg", defended: true, guard: A}, prey: {species_profile_id: "sp-mallard", name: "Mallard", model_slug: "mallard"}})];
    const held = broodHeldOff(rows, -Infinity);
    assert.deepEqual(held.map((h) => [h.key, h.brood, h.hunter.id, h.guard]), [["held:3", ID, HUNTER.id, A]]);
    assert.deepEqual(broodHeldOff([row(4, "escaped", {animal: duck, other: heron})], -Infinity), [], "an escape of a prey is the escapes' own");
    const w = world();
    w.layer.set(read(T0, [mallard()]), T0);
    w.layout();
    assert.equal(w.step(T0 + 5).eggs, 9);
    w.layer.heldOff(held, T0 + 4);
    const start = T0 + 3 + ARK_ACT_HOLD_SECONDS;
    assert.deepEqual(w.layer.pins(start - 30).sort(), [A, HUNTER.id].sort(), "the hunter and the guard are drawn for it");
    w.step(start + 1);
    assert.equal(w.entries.get(HUNTER.id)!.act?.state, "walk", "the hunter on its way in");
    assert.equal(w.entries.get(A)!.act?.state, "rest", "the duck sits on until it is close");
    w.step(start + RAID_WALK - 2);
    assert.equal(w.entries.get(A)!.act?.state, "scan", "up, facing it");
    const states = new Set<string>();
    let eggs = Infinity;
    for (let s = RAID_WALK; s < RAID_WALK + DRIVE_SECONDS; s += 0.2) {
        eggs = Math.min(eggs, w.step(start + s).eggs);
        states.add(w.entries.get(A)!.act?.state ?? "");
    }
    assert.ok(Array.from(states).some((state) => state.startsWith("drive_")), `its stand: ${Array.from(states).join(", ")}`);
    assert.equal(eggs, 9, "held off: none of them taken");
    assert.deepEqual(w.layer.raids(start + RAID_WALK + 1), [{predator: HUNTER.id, t0: start}], "WATCH ranks it as a hunt");
    // Over: the hunter its own again, the duck back on her eggs.
    w.step(start + RAID_WALK + DRIVE_SECONDS + 30);
    w.step(start + RAID_WALK + DRIVE_SECONDS + 40);
    assert.equal(w.entries.get(HUNTER.id)!.act, null);
    assert.equal(w.entries.get(A)!.act?.state, "rest");
    assert.deepEqual(w.layer.pins(start + 300), []);
    // One read long after it happened is the log's line alone; the guard not out: nothing acted, nobody else standing in.
    const late = world();
    late.layer.set(read(T0, [mallard()]), T0);
    late.layout();
    late.layer.heldOff(held, T0 + 1000);
    late.step(T0 + 1001);
    assert.equal(late.entries.get(HUNTER.id)!.act, null);
});

test("nestlings fed: a parent comes to the rim by turns, they beg toward it; nothing while asleep", () => {
    // The cycle: away most of it; in, feeding, staying, going; the begging from when it is heard until it has fed.
    assert.equal(feedPhase(10).phase, "away");
    assert.equal(feedPhase(10).beg, 0);
    assert.equal(feedPhase(52).phase, "in");
    assert.equal(feedPhase(58).phase, "feed");
    assert.equal(feedPhase(58).beg, 1);
    assert.equal(feedPhase(68).phase, "stay");
    assert.equal(feedPhase(72).phase, "out");
    assert.equal(feedPhase(58 + FEED_CYCLE).phase, "feed", "every cycle");
    // Both parents by turns, where both feed; the female alone where she does.
    assert.deepEqual([0, 1, 2, 3].map((n) => feederOf(n, A, B, "american-robin")), [A, B, A, B]);
    assert.deepEqual([0, 1].map((n) => feederOf(n, A, B, "ruby-throated-hummingbird")), [A, A]);
    assert.deepEqual([0, 1].map((n) => feederOf(n, A, null, "american-robin")), [A, A], "one parent out: it feeds them all");
});

test("a feeding visit asks where its parent's day has it twice a visit (as it sets off, once it is back), not each frame", () => {
    // (Each is the day's pose worked out in full in the scene: four a frame for two visiting parents cost phone-low fps.)
    const w = world();
    w.layer.set(read(T0, [mallard({name: "American Robin", model_slug: "american-robin", care: "nest", stage: "young", count: 3, start: 4, stage_count: 3, stage_ark_day: DAY - 5, next_ark_day: DAY + 8})]), T0);
    w.layout();
    const states = new Set<string>();
    let frames = 0;
    for (let s = 0; s < FEED_CYCLE * 2; s += 0.1, frames++) {
        w.step(T0 + 1 + s);
        for (const id of [A, B]) if (w.entries.get(id)?.act) states.add(w.entries.get(id)!.act!.state ?? "");
    }
    assert.ok(states.has("eat"), `a parent fed them: ${Array.from(states).join(", ")}`);
    assert.ok(w.asked.scheduleAt <= 6, `${w.asked.scheduleAt} day poses asked over ${frames} frames and about two visits`);
});

test("feeding visits: at most the tier's few acted at once, a visit under way kept, then the nearest nest", () => {
    // Eight robins' nests in a row 4 m apart, the camera at the first; each brood its own parents.
    const ids = Array.from({length: 8}, (_, i) => `b100d000-0000-4000-8000-00000000020${i}`);
    const parentOf = (i: number, k: number) => `0000feed-0000-4000-8000-0000000003${i}${k}`;
    const due = (epoch: number) => ids.filter((id) => feedPhase(epoch - feedCycleStart(id)).phase !== "away").length;
    for (const tier of ["low", "medium", "high"] as const) {
        const w = world(tier, true, undefined, undefined, undefined, {place: (i) => ({...NEST, x: NEST.x + i * 4})});
        w.layer.set(read(T0, ids.map((id, i) => mallard({id, name: "American Robin", model_slug: "american-robin", care: "nest", stage: "young", count: 3, start: 4, stage_count: 3, stage_ark_day: DAY - 5, next_ark_day: DAY + 8, parents: [parentOf(i, 0), parentOf(i, 1)], carer: parentOf(i, 0)}))), T0);
        w.layout();
        for (let i = 0; i < ids.length; i++) for (const k of [0, 1]) w.add(parentOf(i, k), NEST.x + i * 4, NEST.z + 5);
        let most = 0;
        let crowded = 0;
        let swapped = 0;
        let last: string[] = [];
        for (let s = 0; s < FEED_CYCLE * 2; s += 0.25) {
            const epoch = T0 + 1 + s;
            w.step(epoch, {x: NEST.x, z: NEST.z}, 60);
            const acted = ids.flatMap((_, i) => [parentOf(i, 0), parentOf(i, 1)].filter((id) => w.entries.get(id)?.act).map(() => ids[i]));
            most = Math.max(most, acted.length);
            if (due(epoch) > BROOD_FEEDS[tier]) crowded++;
            // (A visit under way is not cut short for a nearer one that comes due.)
            if (acted.length === BROOD_FEEDS[tier] && last.length === BROOD_FEEDS[tier] && last.some((id) => !acted.includes(id) && feedPhase(epoch - feedCycleStart(id)).phase !== "away")) swapped++;
            // (None under way: the nearest of those due is the one begun.)
            if (!last.length && acted.length) assert.equal(acted[0], ids.find((id) => feedPhase(epoch - feedCycleStart(id)).phase !== "away"), `${tier}: the nearest nest first`);
            last = acted;
        }
        assert.ok(crowded > 0, `${tier}: more visits due at once than the tier acts, at some point (else the test proves nothing)`);
        assert.equal(most, BROOD_FEEDS[tier], `${tier}: at most ${BROOD_FEEDS[tier]} acted at once, and as many when more are due`);
        assert.equal(swapped, 0, `${tier}: a visit under way kept`);
    }
});

test("Ark Lite: the record's brood lines in the 3D log's words, and a recruit is never said as a birth", () => {
    const rows = [
        row(3, "escaped", {animal: null, other: heron, brood: {id: ID, defended: true, guard: A}, prey: {species_profile_id: "sp-mallard", name: "Mallard", model_slug: "mallard"}}),
        row(4, "brood_stage", {animal: duck, brood: {id: ID, from: "egg", count: 7, of: 9}}),
        row(8, "birth", {animal: {...duck, id: "r-1"}, parents: [A, B], recruit: true, brood: {id: ID, survivors: 3, of: 9}}),
        row(12, "birth", {animal: {...duck, id: "c-1"}, parents: [A, B]})
    ];
    const lines = arkLiteFeedBroods(rows, {words: null, text: TEXT, locale: "en", brood: () => null});
    assert.deepEqual(lines.map((entry) => [entry.id, broodText(entry.item), entry.slug]), [
        ["event:3", "Mallard: the parent drove off a Grey Heron", "mallard"],
        ["event:4", "Mallard: 7 eggs hatched", "mallard"],
        ["event:8", "Mallard: 1 young now on their own", "mallard"]
    ]);
    assert.equal(lines[0].at, rows[0].at, "at its row's time");
    const snapshot = {animals: [{id: A, model_slug: "mallard", name: "Mallard"}], voyage: {started_at: new Date(T0 * 1000).toISOString()}} as unknown as ArkSnapshot;
    const events = decodeArkEvents(rows, snapshot);
    const plain = arkLiteFeedFromEvents(events, rows).map((entry) => entry.id);
    assert.equal(plain.includes("event:8") || plain.some((id) => id.includes("r-1")), false, "the recruit's birth is the brood line's");
    // (No rows given, as before: unchanged.)
    assert.deepEqual(arkLiteFeedFromEvents(events.filter((e) => String(e.id) !== "8")).map((entry) => entry.id), arkLiteFeedFromEvents(events, rows).map((entry) => entry.id));
});

test("the drive-off clips: the list as the Blender lane writes it; a bad file or a name that is not a drive's is left out", () => {
    const list = decodeDriveClips({kind: "ark-drive-clips", version: 1, species: {
        mallard: {rig: "5c5b46711068", file: "0eb23247defe.drive.bin", bones: 19, rows: 109, drive_clips: [
            {name: "drive_charge", duration: 1.452, row: 0, rows: 68, loop: false, moving: [0.1791, 0.3582], distance: 0.2566},
            {name: "drive_mob", duration: 2, row: 68, rows: 41, loop: true},
            {name: "walk", duration: 1, row: 0, rows: 10}
        ]},
        killdeer: {rig: "c79e68302077", file: "bfcd468d7531.drive.bin", bones: 19, rows: 58, drive_clips: [{name: "drive_distract", duration: 1.6, row: 41, rows: 17, loop: true, flight: true}]},
        bad: {rig: "x", file: "../../etc.bin", bones: 19, rows: 10, drive_clips: [{name: "drive_mob", duration: 2, row: 0, rows: 10}]}
    }})!;
    assert.deepEqual(Array.from(list.keys()).sort(), ["killdeer", "mallard"]);
    assert.deepEqual(list.get("mallard")!.clips.map((c) => [c.name, c.loop, c.moving, c.distance]), [["drive_charge", false, [0.1791, 0.3582], 0.2566], ["drive_mob", true, undefined, undefined]]);
    assert.equal(list.get("killdeer")!.clips[0].flight, true);
    assert.equal(decodeDriveClips({kind: "ark-power-clips", version: 1, species: {}}), null);
});

test("PERF: a brood out of the camera's reach that is doing nothing is stepped one frame in four; in reach, with no view, or in a recording: every frame", () => {
    // (Tadpoles, nobody attending: specks within reach, nothing at all beyond it. The layer asks the model's plan once per
    // brood stepped: counted through the plans handed to the world.)
    let asked = 0;
    const plans = new Proxy({"common-frog": "frog"} as Record<string, string>, {get: (target, key) => (key === "common-frog" ? (asked++, target[key]) : target[key as string])});
    const w = world("high", true, plans);
    w.layer.set(read(T0, [mallard({model_slug: "common-frog", name: "Common Frog", stage: "young", count: 300, start: 1200, stage_count: 600, care: "none", hold: null, carer: null, stage_ark_day: DAY})]), T0);
    w.layout();
    const far = {x: NEST.x + 1000, z: NEST.z};
    const frames = (n: number, view: {x: number; z: number} | null, from: number) => {
        const before = asked;
        let specks = 0;
        for (let i = 0; i < n; i++) specks += w.step(from + i / 60, view, 80).specks;
        return {steps: asked - before, specks};
    };
    // In reach: every frame, drawn every frame.
    const near = frames(8, {x: NEST.x, z: NEST.z}, T0 + 60);
    assert.equal(near.specks, 8 * 20);
    // Out of reach: the first frame steps it (its last step drew), finds nothing to do; from then one frame in four.
    const first = frames(1, far, T0 + 61);
    assert.equal(first.specks, 0);
    const rested = frames(8, far, T0 + 62);
    assert.equal(rested.specks, 0);
    assert.equal(near.steps - rested.steps, (near.steps / 8) * 6, "two of eight frames");
    // A recording: every frame.
    w.layer.everyFrame = true;
    assert.equal(frames(8, far, T0 + 63).steps, near.steps);
    w.layer.everyFrame = false;
    // No view (everywhere is in reach): every frame.
    assert.equal(frames(8, null, T0 + 64).specks, 8 * 20);
    // Back in reach: drawn within four frames, and every frame from the first it is stepped in.
    frames(1, far, T0 + 65);
    frames(4, far, T0 + 65.1);
    const back = frames(4, {x: NEST.x, z: NEST.z}, T0 + 66);
    assert.ok(back.specks >= 20, `drawn again within four frames (${back.specks})`);
    assert.equal(frames(8, {x: NEST.x, z: NEST.z}, T0 + 67).specks, 8 * 20);
});

test("PERF: the brood read is asked again for a new brood row only, not for the same tick's rows coming back with every poll", () => {
    const tick = [
        {id: 501, kind: "brood_loss", at: "2026-12-22T02:10:00.290037Z", brood: {id: ID}},
        {id: 502, kind: "courting", at: "2026-12-22T02:10:00.290037Z"},
        {id: 503, kind: "meal", at: "2026-12-22T02:10:00.290037Z", brood: {id: ID, taken: 1}}
    ];
    const asked = new Set<string>();
    assert.equal(freshBroodRows({events: tick}, asked), true, "a tick with brood rows: asked");
    // (The events read answers from its cursor inclusive: the same rows again, every 12 s, until the next tick.)
    for (let poll = 0; poll < 10; poll++) assert.equal(freshBroodRows({events: tick}, asked), false, "the same rows: not again");
    assert.equal(freshBroodRows([{id: 504, kind: "courting", at: "2026-12-22T02:12:00Z"}], asked), false, "no brood row");
    assert.equal(freshBroodRows({events: [...tick, {id: 505, kind: "brood_stage", at: "2026-12-22T02:12:00.1Z", brood: {id: ID}}]}, asked), true, "the next tick's");
    assert.deepEqual(Array.from(asked).sort(), ["501", "503", "505"]);
    // The controller asks through it, and for nothing else.
    const controller = readFileSync(path.join(process.cwd(), "src/ark-scene/live/controller.ts"), "utf8");
    assert.match(controller, /if \(freshBroodRows\(raw, this\.broodRowsAsked\)\) this\.broodsDue = Math\.min\(this\.broodsDue, performance\.now\(\) \+ BROODS_SOON_MS\);/);
    assert.equal(controller.split("BROODS_SOON_MS").length - 1, 2, "defined, and used once");
});
