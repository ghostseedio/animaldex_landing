import assert from "node:assert/strict";
import test from "node:test";
import pages from "@/data/published-seo-animal-pages.json";
import {getSpeciesDietContent} from "@/data/species-diet";
import {ARTWORK_ALIASES, buildArtworkIndex} from "@/data/species-artwork-resolution";
import {arkIconAlias} from "@/lib/ark-icons";
import {inferSpeciesCategory} from "@/lib/species-category";

const category = (display_name: string, scientific_name: string | null = null) => inferSpeciesCategory({display_name, scientific_name});

test("a page's category follows the animal, not another animal's word in its name", () => {
    assert.equal(category("Margined Sea Lizard", "Glaucus marginatus"), "Marine invertebrate");
    assert.equal(category("Brazilian Salmon Pink Birdeater", "Lasiodora parahybana"), "Arachnid");
    assert.equal(category("American Bird Grasshopper", "Schistocerca americana"), "Invertebrate");
    assert.equal(category("Blunt-tailed Snake Millipede", "Cylindroiulus punctatus"), "Invertebrate");
    assert.equal(category("Splitfin Flashlightfish", "Anomalops katoptron"), "Fish");
    // Everyone else as before.
    assert.equal(category("Barbary Dove", "Streptopelia risoria"), "Bird");
    assert.equal(category("Eastern Coral Snake", "Micrurus fulvius"), "Reptile");
    assert.equal(category("Kinkajou"), "Animal");
});

test("the published pages carry the same category", () => {
    const published = pages.entries as Array<{name: string; analysis: {scientificName: string; category: string}}>;
    let checked = 0;
    for (const {name, analysis} of published) {
        const known = inferSpeciesCategory({scientific_name: analysis.scientificName});
        if (known === "Animal") continue;
        if (!["glaucus marginatus", "lasiodora parahybana", "schistocerca americana", "cylindroiulus punctatus", "anomalops katoptron", "ariolimax columbianus", "parmarion martensi", "onychophora"].includes(analysis.scientificName.toLowerCase())) continue;
        assert.equal(analysis.category, known, name);
        checked++;
    }
    assert.equal(checked, 8);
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
