import assert from "node:assert/strict";
import {readFileSync, readdirSync} from "node:fs";
import path from "node:path";
import test from "node:test";
import {ARK_ALONE_WORDS_EN, arkAloneDetail, arkAloneFold, arkAloneForHost, arkAloneOf, arkAloneWords, decodeArkAlone, fetchArkAlone} from "./ark-mate-wanted";

// As the live server answers (voyage_mate_wanted_v1, AnimalDex migration 20270111180000), shortened.
const PANDA = {
    species_profile_id: "10000000-0000-4000-8000-000000000002",
    name: "Red Panda",
    scientific_name: "Ailurus fulgens",
    page_slug: "red-panda",
    model_slug: "red-panda",
    place: "zoo",
    days_left: 14,
    alone_since: "2026-12-01T05:37:50Z",
};
const FOX = {...PANDA, species_profile_id: "10000000-0000-4000-8000-000000000001", name: "Red Fox", page_slug: "red-fox", model_slug: "red-fox", place: "wild", days_left: 45};

test("the server's answer decodes fewest days left first; off, a broken row, a bad place or no days say nothing", () => {
    const list = decodeArkAlone({on: true, count: 2, counts: {wild: 1, zoo: 1}, kinds: [FOX, PANDA, {...PANDA, species_profile_id: "nope"}, {...FOX, place: "house"}, {...FOX, days_left: 0}]});
    assert.deepEqual(list?.map((one) => [one.name, one.place, one.daysLeft]), [["Red Panda", "zoo", 14], ["Red Fox", "wild", 45]]);
    assert.equal(decodeArkAlone({on: false}), null);
    assert.equal(decodeArkAlone(null), null);
    assert.deepEqual(decodeArkAlone({on: true, kinds: []}), []);
    // The route's own body decodes the same (the browser reads it).
    const host = arkAloneForHost({available: true, alone: list!, counts: {wild: 1, zoo: 1}});
    assert.deepEqual(decodeArkAlone(host), list);
    assert.equal(decodeArkAlone({available: false, alone: []}), null);
});

test("a kind's entry by id or page slug; the line says the days and where a photo reaches it", () => {
    const list = decodeArkAlone({on: true, kinds: [FOX, PANDA]})!;
    assert.equal(arkAloneOf(list, {speciesProfileId: PANDA.species_profile_id.toUpperCase()})?.name, "Red Panda");
    assert.equal(arkAloneOf(list, {slug: "red-fox"})?.name, "Red Fox");
    assert.equal(arkAloneOf(list, {slug: "koala"}), null);
    const words = arkAloneWords(undefined);
    assert.equal(arkAloneDetail(words, list[0], "en"), "About 14 days of life left · needs a zoo or aquarium capture");
    assert.equal(arkAloneDetail(words, list[1], "en"), "About 45 days of life left · needs a wild capture");
    assert.equal(arkAloneFold(words, 1287, "en"), "Alone (1,287)");
    assert.equal(arkAloneWords({fold: "Seul ({n})", line: " "}).line, ARK_ALONE_WORDS_EN.line);
});

test("the fetch never throws and hides on a failed or off answer", async () => {
    const ok = await fetchArkAlone("/x", async () => new Response(JSON.stringify(arkAloneForHost({available: true, alone: decodeArkAlone({on: true, kinds: [PANDA]})!}))));
    assert.equal(ok.available, true);
    assert.equal(ok.alone[0].daysLeft, 14);
    assert.deepEqual(await fetchArkAlone("/x", async () => new Response("{}", {status: 500})), {available: false, alone: []});
    assert.deepEqual(await fetchArkAlone("/x", async () => new Response(JSON.stringify({available: false, alone: []}))), {available: false, alone: []});
    assert.deepEqual(await fetchArkAlone("/x", async () => { throw new Error("offline"); }), {available: false, alone: []});
});

test("every language has the alone words, with the same placeholders as English", () => {
    const root = path.join(__dirname, "..", "data", "locales");
    const files = [path.join(root, "en.json"), path.join(root, "id.json"), ...readdirSync(path.join(root, "ark")).filter((f) => f.endsWith(".json")).map((f) => path.join(root, "ark", f))];
    assert.equal(files.length, 45);
    const holes = (s: string) => (s.match(/\{[a-z]+\}/gi) ?? []).sort().join(",");
    for (const file of files) {
        const alone = JSON.parse(readFileSync(file, "utf8")).ark?.alone as Record<string, string> | undefined;
        assert.ok(alone, `${file} has no ark.alone`);
        for (const [key, english] of Object.entries(ARK_ALONE_WORDS_EN)) {
            const said: string | undefined = alone[key];
            assert.ok(typeof said === "string" && said.trim(), `${file} ${key}`);
            assert.equal(holes(said), holes(english), `${file} ${key} placeholders`);
        }
    }
    const en = JSON.parse(readFileSync(path.join(root, "en.json"), "utf8")).ark.alone;
    assert.deepEqual(en, ARK_ALONE_WORDS_EN);
});
