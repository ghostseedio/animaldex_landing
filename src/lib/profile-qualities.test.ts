import assert from "node:assert/strict";
import {readFileSync, readdirSync} from "node:fs";
import test from "node:test";
import {decodeQualitySources, qualityFromLine} from "@/lib/profile-qualities";

test("each quality names the animals that taught it, strongest first", () => {
    const rows = decodeQualitySources([
        {tag_key: "calm", label: "Calm", score: 2, powers: [], picks: [{animal: "Grey Heron", times: 2}]},
        {tag_key: "patience", label: "Patience", score: 9, powers: ["Komodo Dragon", "Grey Heron"], picks: [{animal: "Grey Heron"}, {animal: "Cat"}, {animal: "Snail"}]}
    ])!;
    assert.deepEqual(rows.map((row) => row.label), ["Patience", "Calm"]);
    assert.deepEqual(rows[0].animals, ["Komodo Dragon", "Grey Heron", "Cat", "Snail"]);
    assert.equal(qualityFromLine("From {1}", rows[0].animals), "From Komodo Dragon, Grey Heron +2");
    assert.equal(qualityFromLine("From {1}", rows[1].animals), "From Grey Heron");
    assert.equal(qualityFromLine("From {1}", []), null);
    assert.equal(decodeQualitySources({message: "permission denied"}), null);
});

test("the new words stand in every language, and the life bars' words are gone", () => {
    const files = ["src/data/locales/en.json", "src/data/locales/id.json", ...readdirSync("src/data/locales/ark").filter((name) => name.endsWith(".json")).map((name) => `src/data/locales/ark/${name}`)];
    const english = JSON.parse(readFileSync("src/data/locales/en.json", "utf8")).companions.ark;
    assert.equal(files.length, 45);
    for (const file of files) {
        const ark = JSON.parse(readFileSync(file, "utf8")).companions.ark;
        for (const key of ["learnToGain", "youGained", "qualitiesFrom", "adviceFits"]) {
            assert.ok(ark[key], `${file}: ${key}`);
            if (!file.endsWith("/en.json")) assert.notEqual(ark[key], english[key], `${file}: ${key}`);
        }
        assert.ok(ark.qualitiesFrom.includes("{1}"), file);
        assert.ok(ark.profileInfo.qualities, file);
        for (const gone of ["life", "latest", "barsPrivate", "lessonExperience", "stats"]) {
            assert.equal(ark[gone], undefined, `${file}: ${gone}`);
        }
        assert.equal(ark.profileInfo.life, undefined, file);
        assert.equal(ark.profile34.life, undefined, file);
    }
});
