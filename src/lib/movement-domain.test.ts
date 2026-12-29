import assert from "node:assert/strict";
import test from "node:test";
import {getExpandedRankingEntries, rankingPages} from "@/data/rankings";
import {movementDomain} from "@/lib/movement-domain";
import {getPublishedSpeciesForContent} from "@/lib/static-species-overlay";

test("where an animal gets about comes from what it is, not from a word of its guide", () => {
    const wanted = {
        land: ["gorilla", "elephant", "tiger", "lion", "wolf", "japanese-macaque", "ostrich", "king-cobra", "galapagos-tortoise", "coconut-crab", "bat-eared-fox", "leopard-slug", "black-ant", "house-centipede"],
        air: ["bald-eagle", "peregrine-falcon", "turkey-vulture", "barn-swallow", "monarch-butterfly", "honduran-white-bat", "house-fly", "wandering-glider"],
        water: ["great-white-shark", "blue-whale", "clownfish", "octopus", "axolotl", "leatherback-sea-turtle", "giant-squid"],
        mixed: ["polar-bear", "hippopotamus", "platypus", "mallard", "emperor-penguin", "american-alligator", "common-frog", "sugar-glider", "stag-beetle"]
    };
    for (const [domain, slugs] of Object.entries(wanted)) {
        for (const slug of slugs) {
            const entry = getPublishedSpeciesForContent(slug);
            assert.ok(entry, slug);
            assert.equal(movementDomain(entry), domain, slug);
        }
    }
});

test("no tier list calls a mammal of the land a flyer or a swimmer", () => {
    const seen = new Set(rankingPages.flatMap((page) => getExpandedRankingEntries(page).map((row) => row.speciesSlug)));
    assert.ok(seen.size > 900, `${seen.size}`);
    const wrong = [...seen].flatMap((slug) => {
        const entry = getPublishedSpeciesForContent(slug);
        return entry && /^(?:Primate|Marsupial|Domestic breed)$/.test(entry.analysis.category) && movementDomain(entry) !== "land" ? [slug] : [];
    });
    assert.deepEqual(wrong, []);
});
