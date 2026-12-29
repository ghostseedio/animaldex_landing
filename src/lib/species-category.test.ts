import assert from "node:assert/strict";
import test from "node:test";
import pages from "@/data/published-seo-animal-pages.json";
import {getSpeciesDietContent} from "@/data/species-diet";
import {ARTWORK_ALIASES, buildArtworkIndex} from "@/data/species-artwork-resolution";
import {arkIconAlias} from "@/lib/ark-icons";
import {categoryOfClass, inferSpeciesCategory} from "@/lib/species-category";

const category = (display_name: string, scientific_name: string | null = null) => inferSpeciesCategory({display_name, scientific_name});

test("a page's category follows the animal, not another animal's word in its name", () => {
    assert.equal(category("Margined Sea Lizard", "Glaucus marginatus"), "Mollusk");
    assert.equal(category("Brazilian Salmon Pink Birdeater", "Lasiodora parahybana"), "Arachnid");
    assert.equal(category("American Bird Grasshopper", "Schistocerca americana"), "Insect");
    assert.equal(category("Blunt-tailed Snake Millipede", "Cylindroiulus punctatus"), "Invertebrate");
    assert.equal(category("Splitfin Flashlightfish", "Anomalops katoptron"), "Fish");
    assert.equal(category("Chicken Mite", "Dermanyssus gallinae"), "Arachnid");
    assert.equal(category("European Bee-eater", "Merops apiaster"), "Bird");
    assert.equal(category("Barbary Dove", "Streptopelia risoria"), "Bird");
    assert.equal(category("Eastern Coral Snake", "Micrurus fulvius"), "Reptile");
    // The catalog has no scientific name for these two: the page's name tells them apart.
    assert.equal(category("Spider Monkey", "Scientific classification under review"), "Mammal");
    assert.equal(category("Freshwater Crab", "Scientific classification under review"), "Crustacean");
    // An animal that is not in species-categories.json yet is read from its name.
    assert.equal(category("Kinkajou"), "Animal");
    assert.equal(category("Made-up Spotted Owl", "Strix inventata"), "Bird");
});

test("the category of a class, as GBIF writes it", () => {
    assert.equal(categoryOfClass("Chordata", "Aves"), "Bird");
    assert.equal(categoryOfClass("Chordata", undefined), "Fish");
    assert.equal(categoryOfClass("Chordata", "Elasmobranchii"), "Fish");
    assert.equal(categoryOfClass("Chordata", "Ascidiacea"), "Marine invertebrate");
    assert.equal(categoryOfClass("Arthropoda", "Malacostraca"), "Crustacean");
    assert.equal(categoryOfClass("Mollusca", "Gastropoda"), "Mollusk");
    assert.equal(categoryOfClass("Annelida", "Clitellata"), "Invertebrate");
});

test("the published pages carry the category of their class", () => {
    const published = pages.entries as Array<{name: string; analysis: {scientificName: string; category: string}}>;
    const wrong = published
        .filter(({name, analysis}) => inferSpeciesCategory({display_name: name, scientific_name: analysis.scientificName}) !== analysis.category)
        .map(({name, analysis}) => `${name}: ${analysis.category}`);
    assert.deepEqual(wrong, [], "Run scripts/refreshSpeciesCategories.mts after a refresh of the snapshot");
    assert.deepEqual(published.filter(({analysis}) => analysis.category === "Animal").map(({name}) => name), []);
});

test("a jewel caterpillar moth is no cat, and a sea lizard no lizard, in the diet text", () => {
    const entry = (name: string) => ({slug: name.toLowerCase().replace(/ /g, "-"), name, analysis: {category: "Invertebrate", habitat: "gardens", summary: "", identification: []}}) as never;
    assert.doesNotMatch(getSpeciesDietContent(entry("Coa Jewel Caterpillar Moth")).summary, /Cats/);
    assert.match(getSpeciesDietContent(entry("Fishing Cat")).summary, /Cats/);
    assert.doesNotMatch(getSpeciesDietContent(entry("Margined Sea Lizard")).foods.join(" "), /crickets/);
});

test("a renamed species keeps its picture where the file still has the old name", () => {
    const artwork = buildArtworkIndex(["sea-star.webp", "maple-spanworm-moth.webp", "salmon-pink-bird.webp"]);
    for (const [key, file] of [["echinaster_sepositus", "sea-star"], ["prochoerodes_transversata", "maple-spanworm-moth"], ["lasiodora_parahybana", "salmon-pink-bird"]]) {
        assert.equal(ARTWORK_ALIASES[key.replace("_", "-")], file);
        assert.equal(arkIconAlias([{normalized_identity_key: key, display_name: "Its new name"}], artwork), file);
    }
});
