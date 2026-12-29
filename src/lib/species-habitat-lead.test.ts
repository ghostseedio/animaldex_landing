import assert from "node:assert/strict";
import {test} from "node:test";

import publishedSeoSlugs from "@/data/published-seo-slugs.json";
import {habitatInSentence, habitatLead, habitatPlaces} from "@/lib/species-habitat-lead";
import {habitatAndRange} from "@/lib/species-page-text";
import {getPublishedSpeciesForContent} from "@/lib/static-species-overlay";
import {waitsForItsNoun} from "@/lib/unfinished-clause";

test("the habitat in a few words ends with its noun, not at the first comma", () => {
    assert.equal(habitatLead("Fresh water: ponds, swamps"), "Fresh water");
    assert.equal(habitatLead("Clear, fast-flowing streams and small rivers running to the sea in Japan and Taiwan, over rock."), "Clear, fast-flowing streams and small rivers");
    assert.equal(habitatLead("Shallow, salty or brackish lagoons, mudflats, coastal salt ponds and estuaries around the Caribbean."), "Shallow, salty or brackish lagoons");
    assert.equal(habitatLead("Rocky offshore islands and sheltered mainland beaches from central Namibia to Algoa Bay in South Africa, in cold water."), "Rocky offshore islands and sheltered mainland beaches");
    assert.equal(habitatLead("Slow-flowing stretches of large lowland rivers in the Danube basin and their backwaters."), "Slow-flowing stretches of large lowland rivers");
    assert.equal(habitatLead("pond, lake, and slow river"), "Pond");
});

test("a habitat written as a sentence gives the place, and a range gives none", () => {
    assert.equal(habitatLead("Bank Voles live in woodlands, hedgerows and rough grassland."), "Woodlands");
    assert.equal(habitatLead("Breeds in colonies on marshes, lakes and bogs."), "Marshes");
    assert.equal(habitatLead("Wild fish come from shallow, still water in Thailand's central plain: rice paddies and ditches."), "Shallow, still water in Thailand's central plain");
    assert.equal(habitatLead("The forest canopy matters because display needs a staged world of branches."), "Forest canopy");
    assert.equal(habitatLead("Acorn Woodpecker belongs in oak woodland, where it stores food."), "Oak woodland");
    assert.equal(habitatLead("Artichoke Plume Moths are native to western North America, where they live on thistles."), null);
    assert.equal(habitatLead("There is no wild habitat: this fish was made by breeders."), null);
});

test("inside a sentence only the names of places keep their capital", () => {
    assert.equal(habitatInSentence("Shallow, salty or brackish lagoons"), "shallow, salty or brackish lagoons");
    assert.equal(habitatInSentence("Cold North Atlantic seas"), "cold North Atlantic seas");
    for (const name of ["Tasmanian dry forests", "Lake Tanganyika", "New Guinea mountain forests", "Galápagos Islands"]) assert.equal(habitatInSentence(name), name);
});

test("no animal page heads its habitat with half a phrase or a whole sentence", () => {
    let named = 0;
    for (const slug of publishedSeoSlugs.animals) {
        const entry = getPublishedSpeciesForContent(slug);
        if (!entry || entry.databaseSource?.identityKind === "legendary_species") continue;
        const {habitat} = habitatAndRange(entry.analysis);
        const lead = habitat && habitatLead(habitat);
        if (!lead) continue;
        named += 1;
        assert.ok(lead.length <= 80, `${slug}: ${lead}`);
        assert.ok(!waitsForItsNoun(lead) || /^(?:Morning glory|Bark)/.test(lead), `${slug}: ${lead}`);
        assert.doesNotMatch(lead, /\b(?:lives?|breeds|occurs?|belongs|are native)\b|[,;:.]$/, slug);
    }
    assert.ok(named > 2550, `${named} pages name a habitat`);
});

test("the places to look are a short list, or the one place a sentence names", () => {
    assert.equal(habitatPlaces("garden, field edge, and shrubby habitat"), "garden, field edge, shrubby habitat");
    assert.equal(habitatPlaces("Leaf litter, bark, birds' and insects' nests, barns, stables and houses, where it hides in cracks."), "leaf litter, bark, birds' and insects' nests");
    assert.equal(habitatPlaces("Open, stony ground above the treeline and on Arctic tundra, with dwarf shrubs."), "open, stony ground above the treeline and on Arctic tundra");
    assert.equal(habitatPlaces("Bank Voles live in woodlands, hedgerows and rough grassland."), "woodlands");
    assert.equal(habitatPlaces("People meet them in roofs, ships, warehouses, palm thatch and dense vegetation around ports."), "roofs");
    assert.equal(habitatPlaces("Owlet moths occur across many land regions, especially where host plants and night cover are available."), null);
});
