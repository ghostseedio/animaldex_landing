import assert from "node:assert/strict";
import {readFileSync, readdirSync} from "node:fs";
import path from "node:path";
import test from "node:test";
import type {ArkSnapshot} from "@/ark-scene/types";
import {
    ARK_RIPPLE_ENGLISH,
    ARK_RIPPLE_PER_REL,
    arkRippleChoices,
    arkRippleFactText,
    arkRippleFacts,
    arkRippleHome,
    arkRippleKindOf,
    arkRippleLinks,
    arkRipplePick,
    arkRippleWords,
    arkRippleYourPart,
    decodeArkRipple,
    decodeArkRippleNotable
} from "@/lib/ark-ripple";

// The server's shape (`voyage_ripple_v1`), with the kinds of a real week on the Ark (C34-ARKLITE, 12-11): the heron's.
const HERON = "18bed140-4543-4a6f-b741-d32f764b75ce";
const FISH = "0dec6f68-b986-4e94-af52-2eb980b1601d";
const GLIDER = "ec063b33-b07c-448e-9fd8-2b1e1670e35c";
const GOOSE = "53582e40-dcc8-4621-a272-476b00dcbf4a";
const SWAMPHEN = "47ae9863-1e74-4023-9363-4be8b698d823";
const FROG = "398571ec-d21e-4319-a187-e4235111026c";
const IBIS = "9e91f426-a179-41dc-86b0-ce161d876475";
const HOPPER = "26c379d6-720d-48ef-97b8-81c71b83396c";
const raw = () => ({
    available: true,
    kind: HERON,
    days: 7,
    ate: [[GLIDER, 0, 66, 0, 0], [GOOSE, 0, 11, 0, 0], [FISH, 6, 0, 0, 0]],
    hunted: [[SWAMPHEN, 0, 0, 1, 0]],
    escaped: [],
    missed: [[FISH, 2], [HOPPER, 1]],
    rivals: [[FROG, 17, 1], [IBIS, 10, 2]],
    rank: [8, 23, 9],
    pop: [[FISH, 15, 20, 0, 0, 7, 12], [HERON, 5, 5, 0, 0, 0, 0], [GLIDER, 10, 12, 29, 27, 0, 0]],
    helped: 0,
    mine: null,
    names: {
        [HERON]: ["Grey Heron", "grey-heron"],
        [FISH]: ["Siamese Fighting Fish", "siamese-fighting-fish"],
        [GLIDER]: ["Wandering Glider", "wandering-glider"],
        [GOOSE]: ["Greylag Goose", "greylag-goose"],
        [SWAMPHEN]: ["Australasian Swamphen", "australasian-swamphen"],
        [FROG]: ["American Bullfrog", "american-bullfrog"],
        [IBIS]: ["Black-headed Ibis", "black-headed-ibis"],
        [HOPPER]: ["Eastern Lubber Grasshopper", "eastern-lubber-grasshopper"]
    }
});

const texts = (answer: ReturnType<typeof decodeArkRipple>) => arkRippleFacts(answer!).map((fact) => arkRippleFactText(fact, ARK_RIPPLE_ENGLISH, "en"));

test("decodeArkRipple: the answer for the kind asked, counts made whole, nothing from a missing or other read", () => {
    const answer = decodeArkRipple(raw(), HERON)!;
    assert.equal(answer.kind, HERON);
    assert.deepEqual(answer.ate[2], {kind: FISH, kills: 6, young: 0, eggs: 0, carrion: 0});
    assert.deepEqual(answer.rank, {rank: 8, of: 23, kills: 9});
    assert.deepEqual(answer.pop[FISH], {was: 15, now: 20, born: 0, died: 0, eaten: 7, arrived: 12});
    assert.equal(answer.mine, null);
    assert.equal(decodeArkRipple(raw(), FISH), null, "another kind's answer");
    assert.equal(decodeArkRipple({available: false}), null);
    assert.equal(decodeArkRipple(null), null);
    const odd = decodeArkRipple({...raw(), ate: [[GLIDER, -3, "x", null, 2.7], [null, 4, 0, 0, 0], [FISH, 0, 0, 0, 0]], rank: [0, 23]}, HERON)!;
    assert.deepEqual(odd.ate, [{kind: GLIDER, kills: 0, young: 0, eggs: 0, carrion: 2}], "no negative, no id-less, no empty rows");
    assert.equal(odd.rank, null);
});

test("what changed: only the answer's own counts, said as what happened", () => {
    const lines = texts(decodeArkRipple(raw(), HERON));
    assert.deepEqual(lines, [
        "Siamese Fighting Fish: it caught 6 of the 7 that hunters took this week.",
        "Up from 15 to 20.",
        "Wandering Glider: it took their young 66 times.",
        "American Bullfrog hunts the same prey: 17 meals of it this week.",
        "Aboard now: 5, the same as a week ago."
    ]);
    // Every number said is one of the answer's.
    const numbers = new Set(JSON.stringify(raw()).match(/\d+/g));
    for (const line of lines) for (const n of line.match(/\d+/g) ?? []) assert.ok(numbers.has(n), `${n} in "${line}"`);
});

test("what changed: a ranking only at the top and from 3 catches; nothing from one-off events; a quiet week says so", () => {
    const top = decodeArkRipple({...raw(), rank: [1, 23, 59]}, HERON)!;
    assert.equal(texts(top)[0], "It made more catches than any other kind on the Ark this week: 59.");
    assert.equal(texts(decodeArkRipple({...raw(), rank: [3, 23, 34]}, HERON))[0], "It made 34 catches this week: number 3 of 23 hunting kinds.");
    assert.ok(!texts(decodeArkRipple({...raw(), rank: [1, 2, 2]}, HERON)).some((line) => line.includes("catches")), "2 catches is no ranking");
    assert.ok(!texts(decodeArkRipple(raw(), HERON)).some((line) => line.includes("Swamphen")), "a single egg raid is not a sentence");
    const quiet = decodeArkRipple({...raw(), ate: [], hunted: [], missed: [], rivals: [], rank: null}, HERON)!;
    assert.deepEqual(texts(quiet), [ARK_RIPPLE_ENGLISH.quiet, "Aboard now: 5, the same as a week ago."]);
    const caughtAll = decodeArkRipple({...raw(), pop: [[FISH, 9, 3, 0, 0, 6, 0]]}, HERON)!;
    assert.deepEqual(texts(caughtAll).slice(0, 2), ["Siamese Fighting Fish: it caught all 6 that hunters took this week.", "Down from 9 to 3."]);
});

test("your part: only the reader's own stepHelped marks; else everyone's as a count; else nothing", () => {
    assert.equal(arkRippleYourPart(decodeArkRipple(raw(), HERON)!), null);
    assert.deepEqual(arkRippleYourPart(decodeArkRipple({...raw(), helped: 3}, HERON)!), {key: "peopleHelped", vars: {count: 3}});
    assert.deepEqual(arkRippleYourPart(decodeArkRipple({...raw(), helped: 3, mine: 1}, HERON)!), {key: "youHelpedOne", vars: {}});
    assert.deepEqual(arkRippleYourPart(decodeArkRipple({...raw(), helped: 3, mine: 2}, HERON)!), {key: "youHelped", vars: {count: 2}});
    assert.deepEqual(arkRippleYourPart(decodeArkRipple({...raw(), helped: 3, mine: 0}, HERON)!), {key: "peopleHelped", vars: {count: 3}}, "signed in, none of theirs");
    assert.equal(ARK_RIPPLE_ENGLISH.youHelpedOne, "Your practice helped it here this week.");
});

test("the web: prey, hunters, rivals, neighbours; each kind once, unnamed kinds left out, a few of each", () => {
    const answer = decodeArkRipple(raw(), HERON)!;
    const links = arkRippleLinks(answer, [{kind: FROG, name: "American Bullfrog", slug: "american-bullfrog", count: 4}, {kind: "k-reed", name: "Reed Warbler", slug: "reed-warbler", count: 3}]);
    assert.deepEqual(links.map((link) => [link.rel, link.name]), [
        ["eats", "Wandering Glider"], ["eats", "Greylag Goose"], ["eats", "Siamese Fighting Fish"], ["eats", "Eastern Lubber Grasshopper"],
        ["huntedBy", "Australasian Swamphen"],
        ["rival", "American Bullfrog"], ["rival", "Black-headed Ibis"],
        ["home", "Reed Warbler"]
    ]);
    assert.deepEqual(links.find((link) => link.kind === FISH)?.details, [{key: "caught", count: 6}, {key: "missed", count: 2}]);
    const many = decodeArkRipple({...raw(), ate: Array.from({length: 8}, (_, i) => [`k${i}`, i + 1, 0, 0, 0]), names: {...raw().names, ...Object.fromEntries(Array.from({length: 8}, (_, i) => [`k${i}`, [`Kind ${i}`, null]]))}}, HERON)!;
    assert.equal(arkRippleLinks(many, []).filter((link) => link.rel === "eats").length, ARK_RIPPLE_PER_REL.eats);
    const nameless = decodeArkRipple({...raw(), names: {[HERON]: ["Grey Heron", "grey-heron"]}}, HERON)!;
    assert.deepEqual(arkRippleLinks(nameless, []), [], "never an id on screen");
});

const animal = (id: string, kind: string, name: string, zone: string, mine = false, at = "2026-12-01T00:00:00Z") => ({id, species_profile_id: kind, name, scientific_name: null, model_slug: name.toLowerCase().replace(/ /g, "-"), zone, arrived_at: at, brought_by: {label: "Voyager 1", named: false}, mine}) as ArkSnapshot["animals"][number];
const snapshot: ArkSnapshot = {
    voyage: {slug: "first", name: "Ark", started_at: null},
    counts: {animals: 6, species: 4, founders: 1},
    zones: [],
    animals: [animal("a1", HERON, "Grey Heron", "wetland", true, "2026-12-05T00:00:00Z"), animal("a2", HERON, "Grey Heron", "wetland"), animal("a3", FISH, "Siamese Fighting Fish", "wetland"), animal("a4", FROG, "American Bullfrog", "wetland"), animal("a5", FROG, "American Bullfrog", "wetland"), animal("a6", "k-zebra", "Plains Zebra", "grassland", true, "2026-12-07T00:00:00Z")],
    as_of: null
};

test("the chooser: the reader's own kinds first (newest first), then the week's busiest, each once", () => {
    const notable = decodeArkRippleNotable({available: true, notable: [[FROG, 34, "American Bullfrog", "american-bullfrog"], [HERON, 98, "Grey Heron", "grey-heron"], ["bad"]]});
    assert.deepEqual(arkRippleChoices(snapshot, notable).map((choice) => [choice.name, choice.mine]), [["Plains Zebra", true], ["Grey Heron", true], ["American Bullfrog", false]]);
    assert.equal(decodeArkRippleNotable({available: false}), null);
    assert.deepEqual(arkRippleChoices(null, null), []);
});

test("shares its home: the other kinds where most of its animals live, biggest first", () => {
    const home = arkRippleHome(snapshot, HERON);
    assert.deepEqual(home.map((row) => [row.name, row.count]), [["American Bullfrog", 2], ["Siamese Fighting Fish", 1]]);
    assert.deepEqual(arkRippleHome(snapshot, "nobody"), []);
});

test("every language has the ripple's words, with English's placeholders; English is ARK_RIPPLE_ENGLISH and says lesson, never Power", () => {
    const root = path.join(process.cwd(), "src/data/locales");
    assert.deepEqual(JSON.parse(readFileSync(path.join(root, "en.json"), "utf8")).ark.ripple, ARK_RIPPLE_ENGLISH);
    assert.doesNotMatch(Object.values(ARK_RIPPLE_ENGLISH).join(" "), /power/i);
    const holes = (text: string) => (text.match(/\{\w+\}/g) ?? []).sort().join(",");
    const files = ["id.json", ...readdirSync(path.join(root, "ark")).filter((f) => f.endsWith(".json")).map((f) => `ark/${f}`)];
    assert.ok(files.length >= 44);
    for (const file of files) {
        const words = JSON.parse(readFileSync(path.join(root, file), "utf8")).ark.ripple;
        assert.ok(words, file);
        for (const key of Object.keys(ARK_RIPPLE_ENGLISH) as Array<keyof typeof ARK_RIPPLE_ENGLISH>) {
            assert.ok(typeof words[key] === "string" && words[key].trim(), `${file} ${key}`);
            assert.equal(holes(words[key]), holes(ARK_RIPPLE_ENGLISH[key]), `${file} ${key} placeholders`);
        }
    }
    assert.equal(arkRippleWords({pick: "Pilih hewan", web: " "}).pick, "Pilih hewan");
    assert.equal(arkRippleWords({web: " "}).web, ARK_RIPPLE_ENGLISH.web);
});

test("the one shown: the reader's tap, else the animal the app is on, else a stand-in that gives way to their own", () => {
    const animal = (id: string, kind: string, mine: boolean, arrived_at = "2026-12-01T00:00:00Z") => ({id, species_profile_id: kind, model_slug: kind, name: kind, zone: "farm_garden", arrived_at, mine});
    const ark = (...animals: unknown[]) => ({animals}) as unknown as ArkSnapshot;
    const busy = [{kind: "lady-beetle", n: 9, name: "Lady Beetle", slug: null}, {kind: "cat", n: 3, name: "Cat", slug: null}];
    // Before their own are known: the busiest. Then their own, though nobody touched anything.
    assert.equal(arkRipplePick(arkRippleChoices(null, busy), null, null), "lady-beetle");
    const mine = ark(animal("pip", "wolf", true, "2026-12-02T00:00:00Z"), animal("tom", "cat", true));
    const choices = arkRippleChoices(mine, busy);
    assert.equal(arkRipplePick(choices, null, null), "wolf");
    // The one the app opened, not their newest; a tap goes before both.
    assert.equal(arkRippleKindOf(mine, "tom"), "cat");
    assert.equal(arkRipplePick(choices, null, arkRippleKindOf(mine, "tom")), "cat");
    assert.equal(arkRipplePick(choices, "lady-beetle", "cat"), "lady-beetle");
    // Not aboard (yet), or a kind that is not offered: the stand-in.
    assert.equal(arkRippleKindOf(mine, "gone"), null);
    assert.equal(arkRipplePick(choices, "gone", "gone"), "wolf");
    // Someone with more kinds than fit: the one asked for is still there.
    const many = ark(...Array.from({length: 20}, (_, i) => animal(`a${i}`, `k${i}`, true, `2026-12-${String(28 - i).padStart(2, "0")}T00:00:00Z`)));
    const offered = arkRippleChoices(many, busy, "k18");
    assert.equal(offered.length, arkRippleChoices(many, busy).length);
    assert.equal(arkRipplePick(offered, null, "k18"), "k18");
});

test("somebody else's animal the app asked for (Endangered now, See it in the Ark) is the one shown, first and under no heading", () => {
    const animal = (id: string, kind: string, mine: boolean) => ({id, species_profile_id: kind, model_slug: kind, name: kind, zone: "farm_garden", arrived_at: "2026-12-01T00:00:00Z", mine});
    const ark = {animals: [animal("tom", "cat", true), animal("last", "orb-weaver", false), animal("ant", "ant", false)]} as unknown as ArkSnapshot;
    const busy = Array.from({length: 20}, (_, i) => ({kind: i === 17 ? "ant" : `b${i}`, n: 20 - i, name: `b${i}`, slug: null}));
    const offered = arkRippleChoices(ark, busy, arkRippleKindOf(ark, "last"));
    assert.deepEqual(offered[0], {kind: "orb-weaver", name: "orb-weaver", slug: "orb-weaver", mine: false, asked: true});
    assert.deepEqual([offered[1].kind, offered.length], ["cat", arkRippleChoices(ark, busy).length]);
    assert.equal(arkRipplePick(offered, null, "orb-weaver"), "orb-weaver");
    // One of the week's busiest stays among them, also from beyond the last that fits.
    const ant = arkRippleChoices(ark, busy, "ant");
    assert.equal(arkRipplePick(ant, null, "ant"), "ant");
    assert.deepEqual([ant[0].kind, ant.some((choice) => choice.asked), ant.length], ["cat", false, offered.length]);
    // Nobody asked: as before.
    assert.equal(arkRippleChoices(ark, busy).some((choice) => choice.asked), false);
});

test("ark:select reaches Lite's chooser, also when it comes before Lite is up", () => {
    const html = readFileSync("public/ark/embed.html", "utf8");
    assert.match(html, /if \(message\.type === "ark:select"\) \{ liteOn = message\.id \|\| null; if \(lite && lite\.select\) lite\.select\(liteOn\); \}/);
    assert.match(html, /if \(lite\.select\) lite\.select\(liteOn\);/);
    const view = readFileSync("src/ark-scene/lite/lite-view.ts", "utf8");
    assert.ok(view.indexOf("ripple.select(rippleOn)") > 0 && view.indexOf("ripple.select(rippleOn)") < view.indexOf("ripple.update(snapshot)"));
});
