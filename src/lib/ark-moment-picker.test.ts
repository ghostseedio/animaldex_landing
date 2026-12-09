import assert from "node:assert/strict";
import test from "node:test";
import type {ArkAnimal, ArkSnapshot} from "@/ark-scene/types";
import {arkMomentLight, pickArkMoments, scoreArkMoments, type ArkMomentCandidate} from "@/lib/ark-clips/moment-picker";

/**
 * GROWTH item 1: the day's best Ark moments for short videos. Only filmable rows (the replay's kinds, nothing ahead of
 * now), ranked hunt > birth > courtship, big > speck, golden hour > night; the mix never repeats a species.
 */

const SPECIES = {zebra: "5bec1e50-0000-4000-8000-000000000001", lion: "5bec1e50-0000-4000-8000-000000000002", flea: "5bec1e50-0000-4000-8000-000000000003"};
const id = (n: number) => `0000feed-0000-4000-8000-${n.toString(16).padStart(12, "0")}`;

function aboard(n: number, name: string, slug: string, species: string): ArkAnimal {
    return {id: id(n), species_profile_id: species, name, scientific_name: null, model_slug: slug, zone: "grassland", arrived_at: "2026-11-01T00:00:00Z", brought_by: {label: "@someone", named: true}, mine: false, origin: "arrived", generation: 0, slot: n, slot_rank: 0, island: "wild", area: null};
}
function rowAnimal(n: number, name: string, slug: string, species: string, over: Record<string, unknown> = {}) {
    return {id: id(n), species_profile_id: species, name, model_slug: slug, zone: "grassland", island: "wild", area: null, enclosure: null, slot: n, slot_rank: 0, origin: "arrived", generation: 0, activity: "diurnal", sociality: null, arrived_at: "2026-11-01T00:00:00Z", status: "present", thrive: "ordinary", placeholder: false, ...over};
}
const zebra = (n: number, over: Record<string, unknown> = {}) => rowAnimal(n, "Plains Zebra", "plains-zebra", SPECIES.zebra, over);
const lion = (n: number, over: Record<string, unknown> = {}) => rowAnimal(n, "African Lion", "african-lion", SPECIES.lion, over);
const flea = (n: number, over: Record<string, unknown> = {}) => rowAnimal(n, "Common Water Flea", "common-water-flea", SPECIES.flea, {zone: "river_lake", ...over});
const row = (serial: number, kind: string, at: string, more: Record<string, unknown> = {}) => ({id: serial, kind, at, ark_day: 100, animal: null, other: null, parents: [], bringers: [{label: "@someone", named: true}], from_egg: false, clutch: null, phrase: null, source: null, thrive: null, species: "Plains Zebra", species_profile_id: SPECIES.zebra, ...more});

const snapshot: ArkSnapshot = {
    voyage: {slug: "first", name: "Ark", started_at: null},
    counts: {animals: 4, species: 3, founders: 1},
    zones: [],
    animals: [aboard(1, "Plains Zebra", "plains-zebra", SPECIES.zebra), aboard(2, "Plains Zebra", "plains-zebra", SPECIES.zebra), aboard(8, "African Lion", "african-lion", SPECIES.lion), aboard(40, "Common Water Flea", "common-water-flea", SPECIES.flea)],
    as_of: "2026-11-18T20:00:00Z",
    ark_day: 240
};
const NOW = Date.parse("2026-11-18T20:00:00Z");
const SINCE = NOW - 86_400_000;
const encounter = {t: Date.parse("2026-11-18T17:30:00Z") / 1000 - 30, step: 4, island: "wild", predator: {x: 10, z: 20}, prey: {x: 14, z: 26, r: 3}, d: 7.2};
const log = {
    events: [
        row(1, "arrival", "2026-11-01T00:00:00Z", {animal: zebra(3)}),
        // Golden hour (17:30 UTC = the island's 17:30): a lion's hunt with its chase.
        row(10, "meal", "2026-11-18T17:30:00Z", {animal: lion(8), other: zebra(4, {status: "eaten"}), phrase: "zebras", species: "African Lion", species_profile_id: SPECIES.lion, encounter}),
        // Noon: a zebra pair.
        row(11, "mated", "2026-11-18T12:00:00Z", {animal: zebra(1), other: zebra(2), parents: [id(1), id(2)]}),
        // Night: a lion pair (worth less at night).
        row(12, "mated", "2026-11-18T02:00:00Z", {animal: lion(8), other: lion(9), parents: [id(8), id(9)], species: "African Lion", species_profile_id: SPECIES.lion}),
        // A speck's courtship at golden hour still loses to the zebras at noon.
        row(13, "mated", "2026-11-18T17:00:00Z", {animal: flea(40), other: flea(41), parents: [id(40), id(41)], species: "Common Water Flea", species_profile_id: SPECIES.flea}),
        // Not filmable: a signature, a hungry row.
        row(14, "signature", "2026-11-18T17:10:00Z", {animal: lion(8), sig: {move: "display"}}),
        row(15, "hungry", "2026-11-18T17:11:00Z", {animal: zebra(1)}),
        // Too old for the day.
        row(16, "meal", "2026-11-16T17:30:00Z", {animal: lion(8), other: zebra(5, {status: "eaten"}), species: "African Lion", species_profile_id: SPECIES.lion}),
        // Ahead of now: never.
        row(17, "meal", "2026-11-18T21:00:00Z", {animal: lion(8), other: zebra(6, {status: "eaten"}), species: "African Lion", species_profile_id: SPECIES.lion})
    ]
};

test("the island's light from the hour (UTC)", () => {
    assert.equal(arkMomentLight(Date.parse("2026-11-18T17:30:00Z")), "golden");
    assert.equal(arkMomentLight(Date.parse("2026-11-18T06:30:00Z")), "golden");
    assert.equal(arkMomentLight(Date.parse("2026-11-18T12:00:00Z")), "day");
    assert.equal(arkMomentLight(Date.parse("2026-11-18T18:30:00Z")), "dusk");
    // (v2: the minutes round sunset are dusk: the otters at 18:01 were dark.)
    assert.equal(arkMomentLight(Date.parse("2026-11-18T18:01:00Z")), "dusk");
    assert.equal(arkMomentLight(Date.parse("2026-11-18T06:00:00Z")), "dusk");
    assert.equal(arkMomentLight(Date.parse("2026-11-18T02:00:00Z")), "night");
});

test("only the day's filmable rows, the hunt first, a speck last", () => {
    const scored = scoreArkMoments(log, snapshot, {sinceMs: SINCE, now: NOW});
    assert.deepEqual(scored.map((c) => c.eventId), ["10", "11", "12", "13"]);
    const hunt = scored[0];
    assert.equal(hunt.type, "hunt");
    assert.equal(hunt.light, "golden");
    assert.equal(hunt.chase, true);
    assert.equal(hunt.other, "Plains Zebra");
    assert.ok(scored[3].why.some((line) => line.startsWith("size") && line.includes("-")), "a speck loses points for its size");
});

test("the mix: no species twice, at most two of a type, nothing under the floor", () => {
    const c = (eventId: string, type: ArkMomentCandidate["type"], species: string, score: number, other: string | null = null): ArkMomentCandidate => ({eventId, type, at: "2026-11-18T12:00:00Z", species, other, lengthM: 1, light: "day", aboard: 3, chase: false, charisma: "plain" as const, facts: {}, score, why: []});
    const picks = pickArkMoments([
        c("1", "hunt", "Grey Heron", 90, "Guppy"),
        c("2", "hunt", "Grey Heron", 89, "Perch"),
        c("3", "hunt", "Pelican", 88, "Guppy"),
        c("4", "hunt", "Red Fox", 87, "Rabbit"),
        c("5", "hunt", "Hawk", 86, "Squirrel"),
        c("6", "birth", "Otter", 60),
        c("7", "courtship", "Otter", 55),
        c("8", "courtship", "Wolf", 20)
    ], 6);
    assert.deepEqual(picks.map((p) => p.eventId), ["1", "4", "6"]);
});

test("the words never read a bringer", () => {
    const scored = scoreArkMoments(log, snapshot, {sinceMs: SINCE, now: NOW});
    assert.ok(!JSON.stringify(scored).includes("@someone"));
});

/** Moments v2 (coordinator 70's review): charisma, action and light weigh in; the record's facts make the hook. */

test("v2 charisma: big cats, wolves and raptors up; insects, spiders and anything under 20 cm out", async () => {
    const {arkMomentCharisma} = await import("@/lib/ark-clips/moment-picker");
    assert.equal(arkMomentCharisma("African Lion", 2.5), "top");
    assert.equal(arkMomentCharisma("Grey Wolf", 1.4), "top");
    assert.equal(arkMomentCharisma("Smooth-coated Otter", 1.1), "top");
    assert.equal(arkMomentCharisma("Red-tailed Hawk", 0.55), "high");
    assert.equal(arkMomentCharisma("Great Blue Heron", 1.2), "high");
    assert.equal(arkMomentCharisma("Plains Zebra", 2.3), "high");
    assert.equal(arkMomentCharisma("Eared Dove", 0.24), "plain");
    assert.equal(arkMomentCharisma("Giant Malaysian Leaf Insect", 0.2), "small");
    assert.equal(arkMomentCharisma("Golden Stag Beetle", 0.06), "small");
    assert.equal(arkMomentCharisma("Southern Lapwing", 0.33), "plain");
    assert.equal(arkMomentCharisma("Cetti's Warbler", 0.13), "small", "a small bird");
    assert.equal(arkMomentCharisma("Leopard Slug", 0.12), "small", "no leopard");
    assert.equal(arkMomentCharisma("Fox Squirrel", 0.35), "plain", "a squirrel");
    assert.equal(arkMomentCharisma("Sun Bear", 1.2), "top");
    assert.equal(arkMomentCharisma("Snow Leopard", 1.3), "top");
    assert.equal(arkMomentCharisma("Leopard Gecko", 0.22), "plain");
    assert.equal(arkMomentCharisma("Asiatic Rhinoceros Beetle", 0.04), "small", "no rhino");
});

test("v2 ranking: the lion's chase first; the flea's pair dropped; night all but out", () => {
    const scored = scoreArkMoments(log, snapshot, {sinceMs: SINCE, now: NOW});
    assert.equal(scored[0].eventId, "10");
    assert.ok(scored[0].why.includes("top +30") && scored[0].why.includes("chase +14"), scored[0].why.join("; "));
    const flea = scored.find((c) => c.eventId === "13")!;
    assert.equal(flea.charisma, "small");
    assert.ok(flea.score < 30, "below the picks' floor");
    const night = scored.find((c) => c.eventId === "12")!;
    const day = scored.find((c) => c.eventId === "11")!;
    assert.ok(night.why.includes("night -40"));
    assert.ok(!pickArkMoments(scored, 6).some((c) => c.eventId === "13"));
    assert.ok(day.score > 30);
});

test("v2 facts from the record: the hunter's hunger, a pair's tries, a litter, a generation", async () => {
    const {arkMomentFacts} = await import("@/lib/ark-clips/moment-picker");
    const rows = [
        row(1, "meal", "2026-11-16T10:00:00Z", {animal: lion(8), other: zebra(5)}),
        row(2, "hungry", "2026-11-17T08:00:00Z", {animal: lion(8)}),
        row(3, "hungry", "2026-11-17T20:00:00Z", {animal: lion(8)}),
        row(4, "courting", "2026-11-18T09:00:00Z", {animal: zebra(1), other: zebra(2), court: {attempt: 1, rebond: false}}),
        row(5, "courting", "2026-11-18T10:00:00Z", {animal: zebra(1), other: zebra(2), court: {attempt: 2, rebond: false}}),
        row(6, "courting", "2026-11-18T10:30:00Z", {animal: zebra(1), other: zebra(7), court: {attempt: 1, rebond: false}})
    ];
    const byAnimal = new Map<string, Array<Record<string, unknown>>>();
    for (const r of rows) {
        const key = String((r.animal as unknown as {id: string}).id);
        byAnimal.set(key, [...(byAnimal.get(key) ?? []), r]);
    }
    const at = Date.parse("2026-11-18T17:30:00Z");
    const cast = (roles: Array<[string, ReturnType<typeof lion>]>) => ({cast: roles.map(([role, record]) => ({role, record, aboard: true}))}) as never;
    const hunt = arkMomentFacts("hunt", row(10, "meal", "2026-11-18T17:30:00Z", {animal: lion(8), other: zebra(4, {origin: "born", arrived_at: "2026-11-15T17:30:00Z"})}), cast([["predator", lion(8)], ["prey", zebra(4)]]), {byAnimal}, at);
    assert.equal(hunt.hungryHours, 33, "hungry since its first hungry row after it last ate (11-17 08:00)");
    assert.equal(hunt.sinceMealHours, 55);
    assert.equal(hunt.preyDays, 3);
    const court = arkMomentFacts("courtship", row(11, "mated", "2026-11-18T12:00:00Z", {animal: zebra(1), other: zebra(2)}), cast([["pair", zebra(1)], ["pair", zebra(2)]]), {byAnimal}, Date.parse("2026-11-18T12:00:00Z"));
    assert.equal(court.attempts, 3, "two tries with this partner before, this the third");
    const birth = arkMomentFacts("birth", row(12, "birth", "2026-11-18T12:00:00Z", {animal: zebra(20, {origin: "born", generation: 3})}), cast([["parent", zebra(1)], ["young", zebra(20)], ["young", zebra(21)]]), {byAnimal}, Date.parse("2026-11-18T12:00:00Z"));
    assert.equal(birth.litter, 2);
    assert.equal(birth.generation, 3);
});

test("v2 hooks: the record's facts, specific, never the old generic lines", async () => {
    const {arkMomentHook} = await import("@/lib/ark-clips/moment-copy");
    const replay = (kind: string, roles: Array<[string, string]>) => ({kind, species: {id: "s", name: roles[0][1]}, cast: roles.map(([role, name], i) => ({role, record: {id: `r${i}`, name}, aboard: true}))}) as never;
    const hunt = replay("meal", [["predator", "Grey Wolf"], ["prey", "Red Deer"]]);
    assert.equal(arkMomentHook("hunt", hunt, {hungryHours: 50}).hook, "This Grey Wolf has been hungry for 2 days");
    assert.equal(arkMomentHook("hunt", hunt, {hungryHours: 20}).hook, "This Grey Wolf has been hungry for 20 hours");
    assert.equal(arkMomentHook("hunt", hunt, {preyDays: 4}).hook, "A Grey Wolf and a 4-day-old Red Deer");
    assert.equal(arkMomentHook("hunt", hunt, {}).hook, "A Grey Wolf picks out a Red Deer");
    const pair = replay("mated", [["pair", "Red Deer"], ["pair", "Red Deer"]]);
    assert.equal(arkMomentHook("courtship", pair, {attempts: 3}).hook, "Will the 3rd try work for these Red Deer?");
    assert.equal(arkMomentHook("courtship", pair, {rebond: true}).hook, "Two Red Deer find each other again");
    const birth = replay("birth", [["parent", "Smooth-coated Otter"], ["young", "Smooth-coated Otter"], ["young", "Smooth-coated Otter"]]);
    assert.equal(arkMomentHook("birth", birth, {litter: 2}).hook, "2 baby Smooth-coated Otters, born on the Ark");
    assert.equal(arkMomentHook("birth", birth, {litter: 2, generation: 3}).hook, "The 4th generation of Smooth-coated Otters born on the Ark");
    for (const type of ["hunt", "escape", "birth", "courtship"] as const) {
        const hook = arkMomentHook(type, type === "birth" ? birth : type === "courtship" ? pair : hunt, {}).hook;
        assert.ok(!/^New life on the Ark$|on the hunt$|^Two .* meet$/i.test(hook), hook);
    }
});

test("batch 2 punch hooks: five words or fewer on screen, the long hook kept for the posts' title", async () => {
    const {arkMomentHook, ARK_PUNCH_WORDS} = await import("@/lib/ark-clips/moment-copy");
    const replay = (kind: string, roles: Array<[string, string]>) => ({kind, species: {id: "s", name: roles[0][1]}, cast: roles.map(([role, name], i) => ({role, record: {id: `r${i}`, name}, aboard: true})), feed: {}}) as never;
    const hunt = replay("meal", [["predator", "Grey Wolf"], ["prey", "Red Deer"]]);
    const pair = replay("mated", [["pair", "Red Deer"], ["pair", "Red Deer"]]);
    const birth = replay("birth", [["parent", "Smooth-coated Otter"], ["young", "Smooth-coated Otter"], ["young", "Smooth-coated Otter"]]);
    assert.equal(arkMomentHook("hunt", hunt, {payoff: true}).hook, "Grey Wolf vs Red Deer");
    assert.equal(arkMomentHook("courtship", pair, {payoff: true}).hook, "Two Red Deer pair up");
    assert.equal(arkMomentHook("birth", birth, {litter: 2, payoff: true}).hook, "2 baby Smooth-coated Otters born");
    assert.equal(arkMomentHook("hunt", replay("meal", [["predator", "Great White Pelican"], ["prey", "Walking Catfish"]]), {payoff: true}).hook, "White Pelican vs Walking Catfish", "two words kept where five hold them");
    assert.equal(arkMomentHook("hunt", replay("meal", [["predator", "Spotted Wood Owl"], ["prey", "Common Wood Pigeon"]]), {payoff: true}).hook, "Wood Owl vs Wood Pigeon");
    const long = replay("meal", [["predator", "Greater Short-toed Snake Eagle"], ["prey", "Western Diamondback Rattlesnake"]]);
    for (const [type, r] of [["hunt", hunt], ["hunt", long], ["escape", long], ["courtship", pair], ["display", pair], ["contest", pair], ["play", pair], ["forage", long], ["birth", birth], ["extinction", long], ["death", long]] as const) {
        const hook = arkMomentHook(type, r, {payoff: true}).hook;
        assert.ok(hook.split(/\s+/).length <= ARK_PUNCH_WORDS && hook.length > 3, `${type}: ${hook}`);
        assert.equal(arkMomentHook(type, r, {payoff: true}).title, arkMomentHook(type, r, {}).hook, "the posts' title: the long hook");
        assert.equal(arkMomentHook(type, r, {payoff: true}).tease, arkMomentHook(type, r, {}).tease, "the tease as before");
        assert.equal(arkMomentHook(type, r, {}).title, undefined);
    }
});

test("v2 pace: the wait always cut (the act by ~2 s in), never under 15 s; a moment is filmed low and close with a depth of field", async () => {
    const {arkTrimCuts, ARK_MOMENT_PACE} = await import("@/lib/ark-clips/trim");
    const marks = {start: 0, act: 6, actEnd: 14, end: 18, total: 20.6};
    assert.deepEqual(arkTrimCuts(marks, 20, ARK_MOMENT_PACE), [{from: 0, to: 5.2}], "v3: the clip opens 0.8 s before the act");
    const short = {start: 0, act: 6, actEnd: 10, end: 14, total: 16.6};
    assert.deepEqual(arkTrimCuts(short, 20, ARK_MOMENT_PACE), [{from: 0, to: 1.6}], "only as far as 15 s");
    assert.deepEqual(arkTrimCuts(short, 20), [], "without a pace: as before");
    const {readFileSync} = await import("node:fs");
    const shots = readFileSync("src/lib/ark-clips/replay-shots.ts", "utf8");
    assert.match(shots, /\.\.\.\(moment \? \{look: "cinematic" as const, focus: ARK_MOMENT_APERTURE\} : \{\}\)/);
    const director = readFileSync("src/ark-scene/director.ts", "utf8");
    assert.match(director, /\.\.\.\(next\.look \? \{look: next\.look\} : \{\}\)/);
    assert.match(director, /handle\.filmFocus\?\.\(\{distance: replayView\.distance, aperture: d\.focus\}\)/);
});

// GROWTH v3 (coordinator 70: contests and displays are the most shareable): a `courting` row is a display (his display
// to her, `live-courts.ts`), a `contest` row the winner and his rivals; each fed to the live layer with the live log's key.
test("v3: a courtship display and a contest are replayable moments, framed as their live acts", async () => {
    const {planArkEventReplay} = await import("@/ark-scene/replay/event-replay");
    const {arkMomentHook} = await import("@/lib/ark-clips/moment-copy");
    const {arkReplayText} = await import("@/ark-scene/replay/text");
    const v3 = {
        events: [
            row(30, "courting", "2026-11-18T17:20:00Z", {animal: lion(8), other: lion(9, {sex: "f"}), court: {accepted: true, attempt: 3, rebond: false, until: null}, species: "African Lion", species_profile_id: SPECIES.lion}),
            row(31, "contest", "2026-11-18T17:25:00Z", {animal: zebra(1), contest: {rivals: [id(1), id(2), id(3)], system: "contest"}}),
            // (No court of its own: not a display.)
            row(32, "courting", "2026-11-18T17:26:00Z", {animal: lion(8), other: lion(9)})
        ]
    };
    const display = planArkEventReplay("30", v3, snapshot, {now: NOW});
    assert.equal(display.kind, "courting");
    assert.deepEqual(display.cast.map((m) => [m.role, m.record.id]), [["pair", id(8)], ["pair", id(9)]]);
    assert.equal(display.feed.courts?.[0].key, "courting:30");
    assert.equal(display.feed.courts?.[0].male, id(8));
    assert.match(arkReplayText(display, null, "en").headline, /African Lion/);
    const contest = planArkEventReplay("31", v3, snapshot, {now: NOW});
    assert.equal(contest.kind, "contest");
    // (A rival with no record in the log read is not drawn; the feed keeps the record's own list.)
    assert.deepEqual(contest.cast.map((m) => m.role), ["subject", "rival"]);
    assert.deepEqual(contest.feed.contests?.[0].rivals, [id(2), id(3)]);
    assert.throws(() => planArkEventReplay("32", v3, snapshot, {now: NOW}), /no courtship of its own/);
    const scored = scoreArkMoments(v3, snapshot, {sinceMs: SINCE, now: NOW});
    const lionDisplay = scored.find((c) => c.eventId === "30")!;
    assert.equal(lionDisplay.type, "display");
    assert.equal(lionDisplay.facts.attempts, 3);
    assert.equal(arkMomentHook("display", display, lionDisplay.facts).hook, "His 3rd try. Will she say yes?");
    assert.equal(scored.find((c) => c.eventId === "31")?.type, "contest");
    assert.equal(arkMomentHook("contest", contest, null).hook, "3 Plains Zebras. Only one wins");
});
