import assert from "node:assert/strict";
import {readFileSync, readdirSync} from "node:fs";
import path from "node:path";
import test from "node:test";
import {ARK_LOST_WORDS_EN, arkExtinctForHost, arkExtinctHow, arkExtinctionOf, arkExtinctRowWhen, arkExtinctWhen, arkLostHeadline, arkLostHeadlineShort, arkLostThisWeek, arkLostWords, decodeArkExtinctCounts, decodeArkExtinctions, fetchArkExtinct} from "./ark-extinct";
import {ARK_REPLAY_LONE_ENGLISH} from "./ark-words";

// The two the live server logged (2026-11-15 rehearsal of voyage_extinctions_v1), as it answers them.
const FLEA = {
    aboard: 0,
    ark_day: 117,
    at: "2026-11-13T12:07:12Z",
    back_aboard: false,
    cause: "died_old",
    eaten_by: null,
    model_slug: "common-water-flea",
    name: "Common Water Flea",
    page_slug: "common-water-flea",
    scientific_name: "Daphnia pulex",
    species_profile_id: "a9257dd9-0baa-45a3-b3f0-4846577b6ce9"
};
const APHID = {...FLEA, ark_day: 95, at: "2026-11-12T14:07:11Z", model_slug: "green-peach-aphid", name: "Green Peach Aphid", page_slug: "green-peach-aphid", scientific_name: "Myzus persicae", species_profile_id: "e1cce964-e4d5-497d-a891-ee8364c37618"};

test("decode: the server's rows, newest first; a malformed row is dropped, never the list", () => {
    const list = decodeArkExtinctions({extinctions: [APHID, {name: "no id"}, FLEA, {...FLEA, species_profile_id: "not-a-uuid"}], as_of: "x"})!;
    assert.deepEqual(list.map((one) => one.name), ["Common Water Flea", "Green Peach Aphid"]);
    assert.equal(list[0].arkDay, 117);
    assert.equal(list[0].cause, "died_old");
    assert.equal(decodeArkExtinctions(null), null);
    assert.equal(decodeArkExtinctions({nope: 1}), null);
    assert.deepEqual(decodeArkExtinctions({extinctions: []}), []);
});

test("decode: one row per species (its newest extinction)", () => {
    const again = {...FLEA, at: "2026-11-14T08:00:00Z", ark_day: 140};
    const list = decodeArkExtinctions([FLEA, again])!;
    assert.equal(list.length, 1);
    assert.equal(list[0].arkDay, 140);
});

test("truthful: back aboard only when the read says so and one is counted alive", () => {
    assert.equal(decodeArkExtinctions([{...FLEA, back_aboard: true, aboard: 0}])![0].backAboard, false);
    assert.equal(decodeArkExtinctions([{...FLEA, back_aboard: false, aboard: 3}])![0].backAboard, false);
    assert.equal(decodeArkExtinctions([{...FLEA, back_aboard: true, aboard: 2}])![0].backAboard, true);
});

test("how the last one went: as the event recorded it, an eater only for eaten", () => {
    const eater = {species_profile_id: "11111111-2222-3333-4444-555555555555", name: "Northern Pike", model_slug: "northern-pike"};
    const [eaten] = decodeArkExtinctions([{...FLEA, cause: "eaten", eaten_by: eater}])!;
    assert.equal(arkExtinctHow(ARK_LOST_WORDS_EN, eaten), "Last one eaten by Northern Pike");
    const [eatenUnknown] = decodeArkExtinctions([{...FLEA, cause: "eaten", eaten_by: null}])!;
    assert.equal(arkExtinctHow(ARK_LOST_WORDS_EN, eatenUnknown), "Last one eaten");
    const [old] = decodeArkExtinctions([{...FLEA, eaten_by: eater}])!;
    assert.equal(old.eatenBy, null, "an eater is never said for one that died of old age");
    assert.equal(arkExtinctHow(ARK_LOST_WORDS_EN, old), "Last one died of old age");
    assert.equal(arkExtinctHow(ARK_LOST_WORDS_EN, decodeArkExtinctions([{...FLEA, cause: "starved"}])![0]), "Last one starved");
    assert.equal(arkExtinctHow(ARK_LOST_WORDS_EN, decodeArkExtinctions([{...FLEA, cause: "struck by lightning"}])![0]), null);
});

test("the last one swatted by the host it came to bite is its own cause", () => {
    const [swatted] = decodeArkExtinctions([{...FLEA, cause: "swatted"}])!;
    assert.equal(swatted.cause, "swatted");
    assert.equal(arkExtinctHow(ARK_LOST_WORDS_EN, swatted), "Last one swatted");
    assert.equal(arkExtinctHow({...ARK_LOST_WORDS_EN, swatted: undefined}, swatted), "Last one swatted", "a bundle without the word says English");
});

test("when: the Ark day and the date", () => {
    const [flea] = decodeArkExtinctions([FLEA])!;
    assert.equal(arkExtinctWhen(ARK_LOST_WORDS_EN.when, flea, "en-GB"), "Extinct on Ark day 117 · 13 Nov");
    assert.match(arkExtinctWhen(ARK_LOST_WORDS_EN.when, flea, "not a locale!"), /117/);
});

test("a species' entry: by id, else by page slug; nothing for one never logged", () => {
    const list = decodeArkExtinctions([FLEA, APHID])!;
    assert.equal(arkExtinctionOf(list, {speciesProfileId: APHID.species_profile_id.toUpperCase()})?.name, "Green Peach Aphid");
    assert.equal(arkExtinctionOf(list, {slug: "common-water-flea"})?.name, "Common Water Flea");
    assert.equal(arkExtinctionOf(list, {speciesProfileId: "00000000-0000-0000-0000-000000000000", slug: "common-water-flea"}), null, "an id that differs is never matched by slug");
    assert.equal(arkExtinctionOf(null, {slug: "common-water-flea"}), null);
});

test("lost this week: the newest still gone in the last 7 days", () => {
    const list = decodeArkExtinctions([FLEA, APHID])!;
    assert.equal(arkLostThisWeek(list, Date.parse("2026-11-15T00:00:00Z"))?.name, "Common Water Flea");
    assert.equal(arkLostThisWeek(list, Date.parse("2026-12-01T00:00:00Z")), null);
    const back = decodeArkExtinctions([{...FLEA, back_aboard: true, aboard: 1}, APHID])!;
    assert.equal(arkLostThisWeek(back, Date.parse("2026-11-15T00:00:00Z"))?.name, "Green Peach Aphid");
});

test("fetch: the route's answer; anything else hides the section", async () => {
    const answer = (body: unknown, ok = true) => async () => ({ok, json: async () => body}) as Response;
    assert.deepEqual((await fetchArkExtinct("/x", answer({available: true, extinctions: [FLEA]}))).extinctions.map((one) => one.name), ["Common Water Flea"]);
    assert.equal((await fetchArkExtinct("/x", answer({available: false, extinctions: []}))).available, false);
    assert.equal((await fetchArkExtinct("/x", answer({}, false))).available, false);
    assert.equal((await fetchArkExtinct("/x", async () => { throw new Error("offline"); })).available, false);
});

test("for the host: the read's field names, round trip", () => {
    const list = decodeArkExtinctions([FLEA, APHID])!;
    const host = arkExtinctForHost({available: true, extinctions: list});
    assert.deepEqual(host.extinctions[0], FLEA);
    assert.deepEqual(decodeArkExtinctions(host), list);
});

test("words: every Ark language has every key, with the same placeholders as English", () => {
    const root = path.join(__dirname, "..", "data", "locales");
    const files = [path.join(root, "en.json"), path.join(root, "id.json"), ...readdirSync(path.join(root, "ark")).filter((f) => f.endsWith(".json")).map((f) => path.join(root, "ark", f))];
    const english = JSON.parse(readFileSync(path.join(root, "en.json"), "utf8")).ark.lost;
    assert.deepEqual(english, ARK_LOST_WORDS_EN, "en.json is the code's English");
    const holes = (value: string) => (value.match(/\{\w+\}/g) ?? []).sort().join();
    for (const file of files) {
        const lost = JSON.parse(readFileSync(file, "utf8")).ark.lost as Record<string, string>;
        for (const key of Object.keys(ARK_LOST_WORDS_EN) as (keyof typeof ARK_LOST_WORDS_EN)[]) {
            assert.ok(lost?.[key]?.trim(), `${path.basename(file)}: ark.lost.${key}`);
            assert.equal(holes(lost[key]), holes(ARK_LOST_WORDS_EN[key] ?? ""), `${path.basename(file)}: ark.lost.${key} placeholders`);
        }
    }
    assert.equal(arkLostWords({title: "  "}).title, "Lost from the Ark");
    assert.equal(arkLostWords(null).back, "Back aboard");
});

// The server's split (AnimalDex migration 20270111170000): a row's `lone_life`, and `counts` beside the list.
const COUNTS = {populations_lost: 8, lone_lives_ended: 59, week: {populations_lost: 4, lone_lives_ended: 24}};

test("lone life: a row is one only when the read says lone_life true; an older server's rows are as before", () => {
    const [lone] = decodeArkExtinctions([{...FLEA, lone_life: true}])!;
    assert.equal(lone.loneLife, true);
    assert.equal(decodeArkExtinctions([{...FLEA, lone_life: false}])![0].loneLife, undefined);
    assert.equal(decodeArkExtinctions([FLEA])![0].loneLife, undefined, "never guessed: no field, no lone life");
    assert.equal(decodeArkExtinctions([{...FLEA, lone_life: "true"}])![0].loneLife, undefined, "only the boolean true");
    // (It does not change what else the row says: a lone life can be back aboard.)
    assert.equal(decodeArkExtinctions([{...FLEA, lone_life: true, back_aboard: true, aboard: 1}])![0].backAboard, true);
});

test("counts: decoded whole, else none (an older server, junk, a number missing); the week alone may be missing", () => {
    assert.deepEqual(decodeArkExtinctCounts({extinctions: [], counts: COUNTS}), {populationsLost: 8, loneLivesEnded: 59, week: {populationsLost: 4, loneLivesEnded: 24}});
    assert.equal(decodeArkExtinctCounts({extinctions: []}), null);
    assert.equal(decodeArkExtinctCounts(null), null);
    assert.equal(decodeArkExtinctCounts({counts: null}), null);
    assert.equal(decodeArkExtinctCounts({counts: [1, 2]}), null);
    assert.equal(decodeArkExtinctCounts({counts: {populations_lost: 8}}), null);
    assert.equal(decodeArkExtinctCounts({counts: {populations_lost: -1, lone_lives_ended: 3}}), null);
    assert.equal(decodeArkExtinctCounts({counts: {populations_lost: "many", lone_lives_ended: 3}}), null);
    assert.deepEqual(decodeArkExtinctCounts({counts: {populations_lost: 8, lone_lives_ended: 59}}), {populationsLost: 8, loneLivesEnded: 59, week: null});
    assert.deepEqual(decodeArkExtinctCounts({counts: {populations_lost: 8.9, lone_lives_ended: 0, week: {populations_lost: 1}}}), {populationsLost: 8, loneLivesEnded: 0, week: null});
});

test("fetch and host: counts and lone_life pass through as the server sent them; absent stays absent", async () => {
    const answer = (body: unknown) => async () => ({ok: true, json: async () => body}) as Response;
    const got = await fetchArkExtinct("/x", answer({available: true, extinctions: [{...FLEA, lone_life: true}, APHID], counts: COUNTS}));
    assert.equal(got.available, true);
    assert.equal(got.counts?.populationsLost, 8);
    assert.equal(got.counts?.loneLivesEnded, 59);
    assert.equal(got.extinctions.find((one) => one.name === "Common Water Flea")?.loneLife, true);
    const host = arkExtinctForHost(got);
    assert.deepEqual(host.counts, COUNTS);
    assert.equal(host.extinctions.find((one) => one.name === "Common Water Flea")?.lone_life, true);
    assert.equal("lone_life" in host.extinctions.find((one) => one.name === "Green Peach Aphid")!, false, "only a lone life says it");
    // The host's answer reads back the same.
    assert.deepEqual(decodeArkExtinctions(host), got.extinctions);
    assert.deepEqual(decodeArkExtinctCounts(host), got.counts);
    // An older server: no counts in the answer, none made up.
    const older = await fetchArkExtinct("/x", answer({available: true, extinctions: [FLEA]}));
    assert.equal(older.available, true);
    assert.equal("counts" in older, false);
    assert.equal("counts" in arkExtinctForHost(older), false);
    assert.equal("lone_life" in arkExtinctForHost(older).extinctions[0], false);
    // Junk counts are dropped, the list stays.
    assert.equal("counts" in (await fetchArkExtinct("/x", answer({available: true, extinctions: [FLEA], counts: {populations_lost: "x"}}))), false);
});

test("headline: the two phrases joined, each right at 1; the short form; nothing without the server's counts", () => {
    const counts = decodeArkExtinctCounts({counts: COUNTS});
    assert.equal(arkLostHeadline(ARK_LOST_WORDS_EN, counts, "en"), "8 populations lost · 59 lone lives ended");
    assert.equal(arkLostHeadlineShort(ARK_LOST_WORDS_EN, counts, "en"), "Lost: 8 · Last of their kind: 59");
    const one = decodeArkExtinctCounts({counts: {populations_lost: 1, lone_lives_ended: 1}});
    assert.equal(arkLostHeadline(ARK_LOST_WORDS_EN, one, "en"), "1 population lost · 1 lone life ended");
    const none = decodeArkExtinctCounts({counts: {populations_lost: 0, lone_lives_ended: 1200}});
    assert.equal(arkLostHeadline(ARK_LOST_WORDS_EN, none, "en"), "0 populations lost · 1,200 lone lives ended");
    assert.equal(arkLostHeadlineShort(ARK_LOST_WORDS_EN, none, "de"), "Lost: 0 · Last of their kind: 1.200");
    assert.equal(arkLostHeadline(ARK_LOST_WORDS_EN, null, "en"), null);
    assert.equal(arkLostHeadlineShort(ARK_LOST_WORDS_EN, undefined, "en"), null);
    // An older words bundle (the apps) without the new keys: English fills.
    const {populationsOne: _a, populationsOther: _b, loneLivesOne: _c, loneLivesOther: _d, headlineShort: _e, ...older} = ARK_LOST_WORDS_EN;
    assert.equal(arkLostHeadline(older, counts, "en"), "8 populations lost · 59 lone lives ended");
    assert.equal(arkLostHeadlineShort(older, counts, "en"), "Lost: 8 · Last of their kind: 59");
});

test("row date line: a lone life is not 'extinct'", () => {
    const [flea] = decodeArkExtinctions([FLEA])!;
    const [lone] = decodeArkExtinctions([{...FLEA, lone_life: true}])!;
    assert.equal(arkExtinctRowWhen(ARK_LOST_WORDS_EN, flea, "en-GB"), "Extinct on Ark day 117 · 13 Nov");
    assert.equal(arkExtinctRowWhen(ARK_LOST_WORDS_EN, lone, "en-GB"), "Last of its kind died on Ark day 117 · 13 Nov");
    const {whenLone: _gone, ...older} = ARK_LOST_WORDS_EN;
    assert.equal(arkExtinctRowWhen(older, lone, "en-GB"), "Last of its kind died on Ark day 117 · 13 Nov");
});

test("words: the lone-life words are in every language, the replay's and the home's too", () => {
    const root = path.join(__dirname, "..", "data", "locales");
    const holes = (value: string) => (value.match(/\{\w+\}/g) ?? []).sort().join();
    const english = JSON.parse(readFileSync(path.join(root, "en.json"), "utf8"));
    assert.deepEqual({extinctionLone: english.ark.replay.extinctionLone, lastGoneLone: english.ark.replay.lastGoneLone}, ARK_REPLAY_LONE_ENGLISH, "en.json is the code's English");
    const files = [path.join(root, "en.json"), path.join(root, "id.json"), ...readdirSync(path.join(root, "ark")).filter((f) => f.endsWith(".json")).map((f) => path.join(root, "ark", f))];
    assert.equal(files.length, 45);
    for (const file of files) {
        const ark = JSON.parse(readFileSync(file, "utf8")).ark;
        for (const key of ["extinctionLone", "lastGoneLone"] as const) {
            assert.ok(ark.replay[key]?.trim(), `${path.basename(file)}: ark.replay.${key}`);
            assert.equal(holes(ark.replay[key]), holes(ARK_REPLAY_LONE_ENGLISH[key]), `${path.basename(file)}: ark.replay.${key} placeholders`);
            if (path.basename(file) !== "en.json") assert.notEqual(ark.replay[key], ARK_REPLAY_LONE_ENGLISH[key], `${path.basename(file)}: ark.replay.${key} is not left in English`);
        }
        // The headline's phrases keep their counts; the short form keeps both numbers; the tag and the date lines are not English.
        for (const key of ["populationsOther", "loneLivesOther"] as const) assert.match(ark.lost[key], /\{count\}/, `${path.basename(file)}: ark.lost.${key}`);
        for (const key of ["populationsOne", "loneLivesOne"] as const) assert.doesNotMatch(ark.lost[key], /\{/, `${path.basename(file)}: ark.lost.${key}`);
        if (path.basename(file) !== "en.json") for (const key of ["loneTag", "headlineShort", "whenLone", "speciesLone", "speciesBackLone", "populationsOther", "loneLivesOther"] as const) {
            assert.notEqual(ark.lost[key], ARK_LOST_WORDS_EN[key], `${path.basename(file)}: ark.lost.${key} is not left in English`);
        }
    }
    // The home page's cell (the site is English and Indonesian).
    for (const name of ["en.json", "id.json"]) {
        const numbers = JSON.parse(readFileSync(path.join(root, name), "utf8")).landing.numbers;
        assert.ok(numbers.populationsLost?.trim() && numbers.loneLivesOne?.trim() && numbers.loneLivesOther?.includes("{count}"), `${name}: landing.numbers`);
    }
    assert.equal(english.landing.numbers.loneLivesOther, ARK_LOST_WORDS_EN.loneLivesOther);
    assert.equal(english.landing.numbers.loneLivesOne, ARK_LOST_WORDS_EN.loneLivesOne);
});
