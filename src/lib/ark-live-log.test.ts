import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import path from "node:path";
import test from "node:test";
import {ArkLiveLog, ArkSeenMemory, arkLiveArrivalsFromSnapshot, arkNewArrivals, arkLiveLineText, arkLiveServerItems, arkSeenItems, arkSeenKind, ARK_LIVE_LOG_DEFAULTS, type ArkLiveItem, type ArkLiveText} from "./ark-live-log";
import {ArkLiveFixtureFeed} from "./ark-live-fixture";
import {ARK_LIVE_ENGLISH} from "./ark-live-words";
import {STEERED_LINES_ENGLISH} from "@/ark-scene/live/steered-lines";
import {ARK_DROUGHT_ENGLISH} from "@/ark-scene/live/drought-lines";
import {ARK_FIRE_ENGLISH} from "@/ark-scene/live/fire-lines";
import {ARK_BLOOM_ENGLISH} from "@/ark-scene/live/bloom-lines";
import {decodeArkEvents} from "./ark-life";
import {arkPopulation} from "./ark-population";
import {decodeArkSnapshot} from "@/ark-scene/snapshot";
import fixtureV2 from "@/ark-scene/fixtures/snapshot-v2.json";
import fixtureEvents from "@/ark-scene/fixtures/events.json";

const english = JSON.parse(readFileSync(path.join(__dirname, "..", "data", "locales", "en.json"), "utf8")).ark as ArkLiveText;
const snapshot = decodeArkSnapshot(fixtureV2)!;

function item(partial: Partial<ArkLiveItem> & Pick<ArkLiveItem, "id" | "key">): ArkLiveItem {
    return {kind: "arrival", source: "server", animal: "House Sparrow", other: null, count: 1, eggs: null, focus: {animalId: null, speciesId: null, zone: null}, ...partial};
}

test("English: the live words in en.json are the ones the embed falls back to", () => {
    // (ark.live.steered, the named steered lines, keeps its English in `live/steered-lines.ts`, a lazy chunk's: not the page's.
    // So do the environment layer's drought, fire, crop and swarm lines, in `live/drought-lines.ts`, `live/fire-lines.ts` and
    // `live/bloom-lines.ts`, the environment's lazy chunk's.)
    const {steered, droughtBegan, droughtEnded, fireStarted, fireSpread, fireOut, fireBurned, fireWarning, fireLived, mastBegan, bloomBegan, superbloomBegan, mastEnded, bloomEnded, superbloomEnded, alatesFlew, mayfliesRose, ...live} = english.live as typeof english.live & Record<"steered" | "droughtBegan" | "droughtEnded" | keyof typeof ARK_FIRE_ENGLISH | keyof typeof ARK_BLOOM_ENGLISH, unknown>;
    assert.deepEqual(live, ARK_LIVE_ENGLISH);
    assert.deepEqual(steered, {...STEERED_LINES_ENGLISH});
    assert.deepEqual({droughtBegan, droughtEnded}, {...ARK_DROUGHT_ENGLISH});
    assert.deepEqual({fireStarted, fireSpread, fireOut, fireBurned, fireWarning, fireLived}, {...ARK_FIRE_ENGLISH});
    assert.deepEqual({mastBegan, bloomBegan, superbloomBegan, mastEnded, bloomEnded, superbloomEnded, alatesFlew, mayfliesRose}, {...ARK_BLOOM_ENGLISH});
});

test("the Ark's record: a meal names the predator and is one line with its eaten row; a litter is one line", () => {
    const events = decodeArkEvents(fixtureEvents, snapshot);
    const items = arkLiveServerItems(events);
    const meals = events.filter((e) => e.kind === "meal").length;
    assert.equal(items.filter((i) => i.kind === "meal").length, meals, "one line per meal, its `eaten` half not said again");
    const meal = items.find((i) => i.kind === "meal")!;
    assert.equal(meal.animal, "African Lion");
    assert.equal(meal.other, "Plains Zebra");
    assert.equal(arkLiveLineText(meal, english, "en"), "The African Lion ate a Plains Zebra");
    assert.ok(items.every((i) => i.source === "server"));
    assert.ok(!items.some((i) => ["milestone", "hungry", "fed", "eaten", "revised"].includes(i.kind)));
    // A litter of two born at once: one item counting both.
    const litter = arkLiveServerItems(decodeArkEvents([
        {id: 1, kind: "birth", at: "2026-11-11T10:00:00Z", animal: {id: "y1", species_profile_id: "z", name: "Plains Zebra", model_slug: "plains-zebra", zone: "grassland"}, parents: ["p1", "p2"]},
        {id: 2, kind: "birth", at: "2026-11-11T10:00:00Z", animal: {id: "y2", species_profile_id: "z", name: "Plains Zebra", model_slug: "plains-zebra", zone: "grassland"}, parents: ["p2", "p1"]}
    ], null));
    assert.equal(litter.length, 1);
    assert.equal(litter[0].count, 2);
    assert.equal(arkLiveLineText(litter[0], english, "en"), "2 Plains Zebra young were born");
});

test("mated: a pair that bred is one line, before its young; folded pairs counted", () => {
    const zebra = (id: string) => ({id, species_profile_id: "z", name: "Plains Zebra", model_slug: "plains-zebra", zone: "grassland"});
    const items = arkLiveServerItems(decodeArkEvents([
        {id: 10, kind: "mated", at: "2026-11-11T10:00:00Z", animal: zebra("p1"), other: zebra("p2"), payload: {parents: ["p1", "p2"]}},
        {id: 11, kind: "birth", at: "2026-11-11T10:00:00Z", animal: zebra("y1"), parents: ["p1", "p2"]},
        // The server's shape (AnimalDex 568af01b): the first parent as `animal`, the second as `other`, `parents` and the pair's `bringers` at the top.
        {id: 13, kind: "mated", at: "2026-11-11T10:02:00Z", species_profile_id: "z", species: "Plains Zebra", animal: {...zebra("q1"), thrive: "thriving", area: "wild"}, other: {...zebra("q2"), thrive: "doing_well", area: "wild"}, parents: ["q1", "q2"], bringers: [{label: "Voyager 9", named: false}, {label: "Voyager 4", named: false}]},
        // A server that sends only the species and the parents' ids still gets its line.
        {id: 12, kind: "mated", at: "2026-11-11T10:05:00Z", species_profile_id: "c", species: "Mallard", payload: {parents: ["m1", "m2"]}}
    ], null));
    assert.deepEqual(items.map((i) => i.kind), ["mated", "birth", "mated", "mated"]);
    assert.equal(items[0].focus.animalId, "p1");
    assert.equal(arkLiveLineText(items[0], english, "en"), "Two Plains Zebras mated");
    assert.equal(arkLiveLineText(items[2], english, "en"), "Two Plains Zebras mated", "the server's shape");
    assert.deepEqual(items[2].focus, {animalId: "q1", speciesId: "z", zone: "grassland"}, "the first parent, its zone from animal.zone");
    assert.ok(!arkLiveLineText(items[2], english, "en").includes("Voyager"), "the pair's bringers are never said");
    assert.equal(arkLiveLineText(items[3], english, "en"), "Two Mallards mated");
    assert.equal(items[3].focus.animalId, "m1");
    assert.equal(arkLiveLineText({...items[0], count: 3}, english, "en"), "3 pairs of Plains Zebras mated");
    const log = new ArkLiveLog();
    log.push(items.slice(0, 2), 0);
    log.step(0);
    log.step(ARK_LIVE_LOG_DEFAULTS.gap);
    assert.deepEqual(log.lines.map((l) => l.kind), ["mated", "birth"], "the pair's line comes first");
});

test("the arrival notice: arrivals only, never the young born aboard", () => {
    const before = snapshot.animals.slice(0, 3);
    const born = {...snapshot.animals[3], origin: "born" as const};
    const arrived = {...snapshot.animals[4], origin: "arrived" as const};
    const legacy = {...snapshot.animals[5], origin: undefined};
    assert.deepEqual(arkNewArrivals(before, [...before, born, arrived, legacy]).map((a) => a.id), [arrived.id, legacy.id]);
    assert.deepEqual(arkNewArrivals(before, [...before, born]), []);
});

test("privacy: no line carries a bringer, a person or a place", () => {
    const events = decodeArkEvents(fixtureEvents, snapshot);
    const labels = new Set(snapshot.animals.flatMap((a) => [a.brought_by.label, ...(a.bringers ?? []).map((b) => b.label)]).filter(Boolean));
    for (const line of arkLiveServerItems(events)) {
        const text = arkLiveLineText(line, english, "en");
        for (const label of Array.from(labels)) assert.ok(!text.includes(label), `"${text}" names ${label}`);
        assert.ok(!/Voyager|@/.test(text), text);
    }
});

test("words: English plurals for a group, the replay's articles, eggs, a kind gone", () => {
    assert.equal(arkLiveLineText(item({id: "a", key: "k", count: 3}), english, "en"), "3 House Sparrows came aboard");
    assert.equal(arkLiveLineText(item({id: "a", key: "k", animal: "Arctic Fox"}), english, "en"), "An Arctic Fox came aboard");
    assert.equal(arkLiveLineText(item({id: "a", key: "k", kind: "hatched", animal: "Mallard"}), english, "en"), "A Mallard hatched");
    assert.equal(arkLiveLineText(item({id: "a", key: "k", kind: "laid", animal: "Mallard", eggs: 4}), english, "en"), "A Mallard laid 4 eggs");
    assert.equal(arkLiveLineText(item({id: "a", key: "k", kind: "death", animal: "Roe Deer", count: 2}), english, "en"), "2 Roe Deer died of old age");
    assert.equal(arkLiveLineText(item({id: "a", key: "k", kind: "starved", animal: "Jaguar"}), english, "en"), "The Jaguar starved");
    assert.equal(arkLiveLineText(item({id: "a", key: "k", kind: "contest", source: "seen", animal: "Red Deer"}), english, "en"), "Red Deer rivals are clashing");
    assert.equal(arkLiveLineText(item({id: "a", key: "k", kind: "fishing", source: "seen", animal: "Grey Heron", count: 2}), english, "en"), "A Grey Heron caught a fish ×2");
    assert.equal(arkLiveLineText(item({id: "a", key: "k", kind: "more", count: 12}), english, "en"), "+12 more");
    // Another language: the name as it is, the language's own words.
    const german = JSON.parse(readFileSync(path.join(__dirname, "..", "data", "locales", "ark", "de.json"), "utf8")).ark as ArkLiveText;
    assert.equal(arkLiveLineText(item({id: "a", key: "k", count: 3, animal: "Haussperling"}), german, "de"), "Haussperling: 3 sind an Bord gekommen");
});

test("swatted: a mosquito killed by the host it came to bite is one line, the host named; its hearts left on one it recovers from", () => {
    const mosquito = (id: string) => ({id, species_profile_id: "ym", name: "Yellow Fever Mosquito", model_slug: "yellow-fever-mosquito", zone: "wetland"});
    const human = {id: "h1", species_profile_id: "hu", name: "Human", model_slug: "human", zone: "farm_garden"};
    const events = decodeArkEvents([
        {id: 20, kind: "swatted", at: "2026-12-05T10:00:00Z", animal: mosquito("m1"), other: human, payload: {hostSpecies: "0b6d3b4e-0000-4000-8000-000000000001", phase: "feeding", t: 1_796_464_800}},
        {id: 21, kind: "swatted", at: "2026-12-05T10:05:00Z", animal: mosquito("m2")},
        {id: 22, kind: "swatted", at: "2026-12-05T10:10:00Z", animal: mosquito("m3"), other: human, payload: {phase: "approach", lives: {heartsLeft: 2, returnsDay: 4, final: false, cause: "swatted"}}}
    ], null);
    assert.deepEqual(events.map((e) => e.kind), ["swatted", "swatted", "swatted"]);
    assert.deepEqual(events[0].swat, {hostSpecies: "0b6d3b4e-0000-4000-8000-000000000001", phase: "feeding", t: 1_796_464_800});
    assert.equal(events[2].lives?.cause, "swatted");
    const items = arkLiveServerItems(events);
    assert.deepEqual(items.map((i) => i.kind), ["swatted", "swatted", "swatted"]);
    assert.equal(items[0].animal, "Yellow Fever Mosquito");
    assert.equal(items[0].other, "Human");
    assert.equal(items[0].focus.animalId, null, "a dead animal has no one to fly to");
    assert.equal(arkLiveLineText(items[0], english, "en"), "A Human swatted a Yellow Fever Mosquito");
    assert.equal(arkLiveLineText({...items[0], count: 3}, english, "en"), "A Human swatted a Yellow Fever Mosquito ×3");
    assert.equal(arkLiveLineText(items[1], english, "en"), "A Yellow Fever Mosquito was swatted", "no host named");
    assert.equal(arkLiveLineText(items[2], english, "en"), "A Human swatted a Yellow Fever Mosquito · 2 ♥ left");
    assert.ok(items[2].key.includes(":h"), "one it recovers from is never folded into the others");
    // Another language's words (the host and the mosquito stay as named).
    const german = JSON.parse(readFileSync(path.join(__dirname, "..", "data", "locales", "ark", "de.json"), "utf8")).ark as ArkLiveText;
    assert.ok(arkLiveLineText(items[0], german, "de").includes("Yellow Fever Mosquito"));
    assert.notEqual(arkLiveLineText(items[0], german, "de"), arkLiveLineText(items[0], english, "en"));
});

test("seen: an episode is said once, only at its characteristic part; fishing only with its fish; alarms once", () => {
    assert.equal(arkSeenKind("antler_clash"), "contest");
    assert.equal(arkSeenKind("court_dance"), "courting");
    assert.equal(arkSeenKind("graze"), null);
    const memory = new ArkSeenMemory();
    const act = {id: "d1", name: "Red Deer", speciesId: "deer", zone: "woodland" as const, recipe: "antler_clash", episode: "pair#1", block: "walk", fish: false};
    assert.equal(arkSeenItems({acts: [act], alarms: []}, memory).length, 0, "walking to meet is not the clash");
    const clash = arkSeenItems({acts: [{...act, block: "fight"}, {...act, id: "d2", block: "fight"}], alarms: []}, memory);
    assert.equal(clash.length, 1, "two rivals in one episode: one line");
    assert.equal(clash[0].source, "seen");
    assert.equal(arkSeenItems({acts: [{...act, block: "fight"}], alarms: []}, memory).length, 0, "said once");
    const heron = {id: "h1", name: "Grey Heron", speciesId: "heron", zone: "wetland" as const, recipe: "wade_spear", episode: "h#1", block: "strike", fish: false};
    assert.equal(arkSeenItems({acts: [heron], alarms: []}, memory).length, 0, "a strike that missed is not a catch");
    assert.equal(arkSeenItems({acts: [{...heron, fish: true}], alarms: []}, memory)[0].kind, "fishing");
    const alarm = {id: "m1", name: "Meerkat", speciesId: "meerkat", zone: "desert" as const, at: 12.34, threat: "lion"};
    assert.equal(arkSeenItems({acts: [], alarms: [alarm, alarm]}, memory).length, 1);
    assert.equal(arkSeenItems({acts: [], alarms: [{...alarm, at: 30}]}, memory).length, 0, "the same caller at the same threat within the minute: not again");
    assert.equal(arkSeenItems({acts: [], alarms: [{...alarm, at: 75}]}, memory).length, 1, "a call a minute later is a new line");
});

test("the log: repeats fold into one line, bursts end in +N more, seen lines wait their turn and go stale", () => {
    const log = new ArkLiveLog();
    let now = 0;
    log.push([item({id: "1", key: "arrival:sparrow"}), item({id: "2", key: "arrival:sparrow"}), item({id: "3", key: "arrival:sparrow"})], now);
    log.step(now);
    assert.equal(log.lines.length, 1);
    assert.equal(log.lines[0].count, 3, "three arrivals of one kind waiting: one line of three");
    now += 2000;
    log.push([item({id: "4", key: "arrival:sparrow"})], now);
    assert.equal(log.lines[0].count, 4, "another soon after folds into the line on screen");
    // A burst bigger than the log.
    const burst = Array.from({length: 12}, (_, i) => item({id: `b${i}`, key: `birth:k${i}`, kind: "birth"}));
    burst.push(item({id: "meal", key: "meal:lion:zebra", kind: "meal", animal: "African Lion", other: "Plains Zebra"}));
    log.push(burst, now);
    assert.ok(log.waiting <= ARK_LIVE_LOG_DEFAULTS.maxQueue + 1, `${log.waiting} waiting`);
    const shown = new Set<string>();
    for (let i = 0; i < 20; i++) {
        now += ARK_LIVE_LOG_DEFAULTS.gap;
        log.step(now);
        for (const line of log.lines) shown.add(line.kind);
    }
    assert.ok(shown.has("meal"), "the rare kind stays");
    assert.ok(shown.has("more"), "the rest fold into +N more");
    assert.ok(log.lines.length <= ARK_LIVE_LOG_DEFAULTS.maxLines);
    // Lines go when their time is up.
    now += ARK_LIVE_LOG_DEFAULTS.serverLife + 1;
    log.step(now);
    assert.equal(log.lines.length, 0);
    // Seen: one at a time, a gap between them, stale ones dropped.
    log.push([item({id: "s1", key: "courting:crane", kind: "courting", source: "seen"}), item({id: "s2", key: "nest:sparrow", kind: "nest", source: "seen"}), item({id: "s3", key: "alarm:meerkat", kind: "alarm", source: "seen"})], now);
    log.step(now);
    assert.equal(log.lines.length, 1);
    now += ARK_LIVE_LOG_DEFAULTS.seenGap - 1;
    log.step(now);
    assert.equal(log.lines.length, 1, "seen lines keep their gap");
    now += 1;
    log.step(now);
    assert.equal(log.lines.length, 2, "the next seen line after the gap");
    now += ARK_LIVE_LOG_DEFAULTS.seenStale;
    log.step(now);
    assert.equal(log.waiting, 0, "the third waited past its moment and is dropped");
    // Alarms: one line, then none for a while however many call.
    const alarms = new ArkLiveLog();
    alarms.push([item({id: "a1", key: "alarm:horse", kind: "alarm", source: "seen"})], 0);
    alarms.step(0);
    alarms.push([item({id: "a2", key: "alarm:goose", kind: "alarm", source: "seen"})], ARK_LIVE_LOG_DEFAULTS.seenGap);
    alarms.step(ARK_LIVE_LOG_DEFAULTS.seenGap);
    assert.equal(alarms.lines.length, 1, "a second alarm so soon waits, and goes stale");
});

test("newcomers stand in for the event log: arrivals and births, from the snapshot", () => {
    const items = arkLiveArrivalsFromSnapshot([{...snapshot.animals[0], origin: "born"}, snapshot.animals[1]]);
    assert.deepEqual(items.map((i) => i.kind), ["birth", "arrival"]);
    assert.ok(items.every((i) => i.focus.animalId));
});

test("the fixture feed: every kind the owner asked about within a cycle, in the server's shapes, the counts kept", () => {
    const feed = new ArkLiveFixtureFeed(snapshot);
    const kinds = new Set<string>();
    let current = snapshot;
    let at = Date.parse("2026-11-11T09:00:00Z");
    for (let i = 0; i < 24; i++) {
        at += 8000;
        const step = feed.next(new Date(at), current);
        if (!step) continue;
        const decoded = decodeArkEvents(step.events, step.snapshot);
        assert.equal(decoded.length, (step.events as unknown[]).length, `${step.beat}: every row decodes`);
        if (step.beat === "birth" || step.beat === "laid") assert.equal(decoded[0].kind, "mated", `${step.beat}: the pair's mating comes first`);
        for (const event of decoded) kinds.add(event.from_egg ? "hatch" : event.kind);
        current = step.snapshot;
        assert.equal(current.counts.animals, current.animals.length);
        assert.equal(new Set(current.animals.map((a) => a.id)).size, current.animals.length, "no animal twice");
    }
    for (const kind of ["arrival", "mated", "birth", "laid", "hatch", "meal", "eaten", "death_old", "starved"]) assert.ok(kinds.has(kind), `the feed makes ${kind}`);
    // No kind ended by the feed.
    const before = new Set(arkPopulation(snapshot).regions.flatMap((r) => r.species.map((s) => s.key)));
    const after = new Set(arkPopulation(current).regions.flatMap((r) => r.species.map((s) => s.key)));
    for (const key of Array.from(before)) assert.ok(after.has(key), `${key} is still aboard`);
    // Deterministic.
    const again = new ArkLiveFixtureFeed(snapshot);
    const first = again.next(new Date("2026-11-11T09:00:08Z"), snapshot)!;
    const other = new ArkLiveFixtureFeed(snapshot).next(new Date("2026-11-11T09:00:08Z"), snapshot)!;
    assert.deepEqual(first.events, other.events);
});

test("the fixture feed with a pool (?fixture=grow): arrivals come from the pool first", () => {
    const start = {...snapshot, animals: snapshot.animals.slice(0, 6)};
    const feed = new ArkLiveFixtureFeed(start, {pool: snapshot.animals});
    const step = feed.next(new Date("2026-11-11T09:00:08Z"), start)!;
    assert.equal(step.beat, "pair");
    assert.ok(step.snapshot.animals.slice(6).every((a) => snapshot.animals.some((b) => b.id === a.id)), "the newcomers are the fixture's next animals");
});

test("an extinction the server calls a lone life is said as one (its own line); without the field it is the last of the kind gone, as before", () => {
    const rows = (lone: boolean | undefined) => [{id: 1, kind: "extinction", at: "2026-11-11T10:00:00Z", species: "Giant Panda", species_profile_id: "sp-giant-panda", ...(lone === undefined ? {} : {lone_life: lone})}];
    const said = (lone: boolean | undefined) => {
        const [one] = arkLiveServerItems(decodeArkEvents(rows(lone), null));
        return {one, text: arkLiveLineText(one, english, "en")};
    };
    assert.equal(said(true).one.loneLife, true);
    assert.equal(said(true).text, "The Giant Panda has died, the last of its kind aboard. It was the only one ever here.");
    assert.equal(said(false).one.loneLife, undefined);
    assert.equal(said(false).text, "The last Giant Panda is gone");
    assert.equal(said(undefined).one.loneLife, undefined);
    assert.equal(said(undefined).text, "The last Giant Panda is gone");
});
