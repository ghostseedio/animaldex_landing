import assert from "node:assert/strict";
import test from "node:test";
import seoSlugs from "@/data/published-seo-slugs.json";
import {resolveSpeciesBehaviorProfileForPage} from "@/data/species-behavior-lessons";
import type {SpeciesEntry} from "@/data/species";
import {speciesDescription} from "@/lib/species-name-lead";
import {getPublishedSpeciesForContent} from "@/lib/static-species-overlay";

const describe = (slug: string) => {
    const entry = getPublishedSpeciesForContent(slug);
    assert.ok(entry, slug);
    return speciesDescription(entry, resolveSpeciesBehaviorProfileForPage(slug)?.principle ?? null);
};

test("every animal's description fits a search result, in whole sentences, and says what the animal is", () => {
    let withPlaceOrSentence = 0;
    let animals = 0;
    for (const slug of seoSlugs.animals) {
        const entry = getPublishedSpeciesForContent(slug);
        if (!entry) continue;
        const text = describe(slug);
        animals += 1;
        assert.ok(text.length <= 155, `${slug}: ${text.length} characters`);
        assert.match(text, /: it answers as itself\.$/, slug);
        assert.doesNotMatch(text, /undefined|null|\.\.|\s{2}|,\.|: \.|\b(?:a|an|the|of|and|or|with|in)\. /, slug);
        // The 1,900 pages that only gave a name and a lesson ("Aardvark (Orycteropus afer). Its lesson: Persistence.").
        const fact = text.replace(/ Its lesson: .*$/, "").replace(/ Talk to .*$/, "");
        if (!/: an? [a-z ]+\.$/.test(fact) && fact.split(" ").length > 4) withPlaceOrSentence += 1;
    }
    assert.ok(animals > 2700);
    assert.ok(withPlaceOrSentence > animals * 0.92, `${withPlaceOrSentence} of ${animals} name a place or say what the animal is`);
});

test("the guide's own first sentence leads where it says what the animal is", () => {
    // The sentences are given here: an animal's guide and its lesson are written anew now and then, and the rule stays.
    const said = (slug: string, summary: string, principle: string) => {
        const entry = getPublishedSpeciesForContent(slug) as SpeciesEntry;
        return speciesDescription({...entry, analysis: {...entry.analysis, summary}}, principle);
    };
    assert.equal(
        said("tiger", "The tiger is a large striped cat built for stealth. It hunts alone.", "Stealth"),
        "The tiger (Panthera tigris) is a large striped cat built for stealth. Its lesson: Stealth. Talk to the Tiger: it answers as itself."
    );
    assert.match(
        said("bateleur", "A stocky eagle of African savanna, so short in the tail that its feet reach beyond the tip in flight.", "A Little Shorter"),
        /^Bateleur \(Terathopius ecaudatus\): A stocky eagle of African savanna\. /
    );
});

test("a sentence about the lesson, or cut in the middle of a thought, gives way to the group and the range", () => {
    const base = getPublishedSpeciesForContent("aardvark") as SpeciesEntry;
    const withText = (summary: string, nativeRange: string, category = "Mammal") => speciesDescription(
        {...base, name: "Barbel", analysis: {...base.analysis, scientificName: "Barbus barbus", summary, nativeRange, category, habitat: "Rivers."}}, "Current Trust"
    );
    const end = " Its lesson: Current Trust. Talk to the Barbel: it answers as itself.";
    assert.equal(withText("Barbel belongs to strong current.", "Europe", "Fish"), `Barbel (Barbus barbus): a fish. Range: Europe.${end}`);
    assert.equal(withText("Barbel teaches Current Trust through gravel and water.", "Widespread across Europe, with gaps in the north.", "Fish"), `Barbel (Barbus barbus): a fish. Range: Europe.${end}`);
    assert.equal(withText("A deep-bodied, heavy, strong fish that turns gravel over in the fast rivers of the lowlands, from spring to the first frost of the year.", "Europe", "Fish"), `Barbel (Barbus barbus): a fish. Range: Europe.${end}`);
    assert.equal(withText("", "Domesticated worldwide", "Insect"), `Barbel (Barbus barbus): an insect, found with people worldwide.${end}`);
    // Longer lists of regions stop where the room ends.
    assert.match(withText("", "South Asia, Southeast Asia, East Asia, Australia & Oceania", "Fish"), /Range: South Asia, Southeast Asia, East Asia and more\. Its lesson: Current Trust\. Talk to (?:it|the Barbel): it answers as itself\.$/);
});

test("a rock formation is not called an animal", () => {
    const text = describe("royal-lion-rock");
    assert.match(text, /^Royal Lion Rock: a Legendary Earth Beast\. Its place: Sigiriya \/ Lion Rock, Sri Lanka\./);
    assert.doesNotMatch(text, /Panthera/);
});
