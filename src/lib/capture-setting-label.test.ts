import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import test from "node:test";
import {captureRewardBreakdown, captureRewardShowcase} from "@/lib/capture-reveal";
import {countCaptureSettingLabels, getCaptureContextLabel, knownCaptureLabel, shownDiscoverSetting} from "@/lib/capture-setting-label";
import {discoverPostSeoFields} from "@/lib/discover-post-seo";

const read = (path: string) => readFileSync(path, "utf8");

test("Unknown and empty labels say nothing; the first label that says something is kept as stored", () => {
    for (const nothing of ["Unknown", "unknown", " UNKNOWN ", "", "  ", null, undefined]) {
        assert.equal(knownCaptureLabel(nothing), null);
        assert.equal(knownCaptureLabel(nothing, nothing), null);
        assert.equal(knownCaptureLabel(nothing, "Pet"), "Pet");
    }
    assert.equal(knownCaptureLabel("Zoo", "Unknown"), "Zoo");
});

test("an Unknown setting is never Wild, whatever else the row says, and is not counted", () => {
    for (const human_context of ["Free-ranging", "Unknown", null]) {
        for (const zoo_or_wild of ["Unknown", "unknown"]) assert.equal(getCaptureContextLabel({zoo_or_wild, human_context}), null);
    }
    assert.equal(getCaptureContextLabel({zoo_or_wild: "Unknown", human_context: "Pet"}), "Domestic");
    // An old row with no setting at all is read as before.
    assert.equal(getCaptureContextLabel({zoo_or_wild: null, human_context: "Free-ranging"}), "Wild");
    assert.deepEqual(countCaptureSettingLabels([
        {zoo_or_wild: "Unknown", human_context: "Free-ranging"},
        {zoo_or_wild: "Unknown", human_context: "Unknown"},
        {zoo_or_wild: "Wild", human_context: "Unknown"}
    ]), {wild: 1, zoo: 0, domestic: 0, farm: 0});
});

test("a Discover post with an Unknown setting shows neither the word nor Wild", () => {
    assert.equal(shownDiscoverSetting({contextLabel: "Wild", settingTag: "Unknown", humanContext: "Free-ranging"}), null);
    assert.equal(shownDiscoverSetting({contextLabel: "unknown", settingTag: "unknown", humanContext: null}), null);
    assert.equal(shownDiscoverSetting({contextLabel: "Wild", settingTag: "Wild", humanContext: "Unknown"}), "Wild");
    assert.equal(shownDiscoverSetting({contextLabel: "Unknown"}), null);
});

test("a shared post's title, description and keywords leave an Unknown setting out", () => {
    const seo = discoverPostSeoFields({
        kind: "capture", id: "capture-1", date: "2026-12-01T00:00:00Z", animalName: "Red Fox", scientificName: null, contextLabel: "Wild",
        settingTag: "Unknown", humanContext: "Free-ranging", hasVideoMedia: false, imageSrc: "/a.jpg", mediaAssets: []
    } as unknown as Parameters<typeof discoverPostSeoFields>[0]);
    assert.doesNotMatch(JSON.stringify(seo), /unknown|wild/i);
});

test("the reward card drops the setting's line and word, and still adds up", () => {
    const breakdown = captureRewardBreakdown({
        baseGameStats: {dominance: 60, speed: 50, size: 40, intelligence: 70, rarity: 30},
        settingTag: "Unknown", isEligibleCapture: true, hasUncertaintyFallback: false, isNewSpecies: true
    });
    const [card] = captureRewardShowcase(breakdown, false);
    assert.deepEqual(card.lines.map((line) => line.title), ["Base Points", "New Species Bonus"]);
    assert.equal(card.lines.reduce((sum, line) => sum + line.points, 0), breakdown.totalPoints);
    assert.equal(card.subtitle, "Capture added to your score");
    assert.doesNotMatch(JSON.stringify(card), /unknown/i);
});

test("the pages read the labels through the helper", () => {
    const app = read("src/data/authenticated-app.ts");
    assert.equal(app.match(/knownCaptureLabel\((row\.zoo_or_wild, row\.human_context|settingTag, humanContext)\)/g)?.length, 3);
    for (const path of ["src/data/authenticated-app.ts", "src/data/profile-authenticated.ts", "src/data/species-images.ts", "src/data/species-rankings.ts", "src/data/train-modules.ts"]) {
        assert.doesNotMatch(read(path), /!== "Unknown"/, path);
    }
    assert.doesNotMatch(read("src/app/[locale]/(authenticated)/app/train/packs/packs-client.tsx"), /contextLabel \?\? words\.packsUnknown/);
    assert.doesNotMatch(read("src/app/[locale]/(composited)/locations/[slug]/page.tsx"), /capturesSettingUnknown/);
});
