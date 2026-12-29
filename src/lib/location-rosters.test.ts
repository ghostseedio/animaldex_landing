import assert from "node:assert/strict";
import test from "node:test";
import {locationPages} from "@/data/locations";
import {getPlaceAnimals, placesWithAnimals} from "@/data/place-animals";
import {getSpeciesBySlug} from "@/data/species";
import {getPublishedSpeciesForContent} from "@/lib/static-species-overlay";

test("every location roster animal resolves to a published species page", () => {
    const stale = locationPages.flatMap((location) => location.animalsToSpot
        .filter((animal) => !getSpeciesBySlug(animal.speciesSlug) && !getPublishedSpeciesForContent(animal.speciesSlug))
        .map((animal) => `${location.slug}: ${animal.speciesSlug}`));
    assert.deepEqual(stale, [], "rename or drop these roster slugs in src/data/locations.ts or src/data/locations/");
});

test("every guide sends its reader to at least ten animals, each once and with a reason", () => {
    const thin = locationPages.filter((location) => location.animalsToSpot.length < 10).map((location) => location.slug);
    assert.deepEqual(thin, []);
    const twice = locationPages.filter((location) => (
        new Set(location.animalsToSpot.map((animal) => animal.speciesSlug)).size !== location.animalsToSpot.length
    )).map((location) => location.slug);
    assert.deepEqual(twice, []);
    const silent = locationPages.flatMap((location) => location.animalsToSpot
        .filter((animal) => !animal.whyItFits.trim())
        .map((animal) => `${location.slug}: ${animal.speciesSlug}`));
    assert.deepEqual(silent, []);
});

/**
 * Everyday names a guide may give to another kind than ours: North America's red squirrel, the reef manta, Korea's roe
 * deer, the Sunda clouded leopard. Our animal of that name is rightly not in the list there.
 */
const ANOTHER_KIND = new Set(`
    black-howler-monkey carmine-bee-eater clouded-leopard common-european-toad flying-dragon giant-clam horseshoe-crab manta-ray moray-eel
    pied-fantail red-squirrel roe-deer shore-crab spiny-tailed-lizard squirrel-monkey tree-hyrax
`.trim().split(/\s+/));
/** Said of a zoo, or of what is no longer there. */
const NOT_WILD_HERE = /\b(?:no|not|never|gone|extinct|once|zoos?|aquarium|captive|behind the fence|sanctuary|rescued?|breeds|died out|disappeared)\b/i;

test("what a guide says lives in its place stands in the place's list", () => {
    const animalsOf = (slug: string) => getPlaceAnimals(slug)?.animals ?? [];
    const names = new Map(placesWithAnimals.flatMap(animalsOf).filter(({name}) => name.includes(" ")).map(({slug, name}) => [name.toLowerCase(), slug]));
    const missing = locationPages.filter(({regionType}) => regionType !== "zoo").flatMap((page) => {
        const listed = new Set([...animalsOf(page.slug).map(({slug}) => slug), ...page.animalsToSpot.map(({speciesSlug}) => speciesSlug)]);
        const answer = (page.faq ?? []).find(({question}) => /^(?:what (?:animals|wildlife)|which animals)/i.test(question))?.answer ?? "";
        return `${page.quickAnswer} ${answer}`.split(/(?<=[.!?;:])\s+/).filter((sentence) => !NOT_WILD_HERE.test(sentence)).flatMap((sentence) => {
            const said = ` ${sentence.toLowerCase().replace(/[^\p{L}\p{N}'’-]+/gu, " ")} `;
            return Array.from(names).filter(([name, slug]) => !listed.has(slug) && !ANOTHER_KIND.has(slug) && (said.includes(` ${name} `) || said.includes(` ${name}s `)))
                .map(([, slug]) => `${page.slug}: ${slug}`);
        });
    });
    assert.deepEqual(Array.from(new Set(missing)), []);
});
