/**
 * The broad category a catalog species' page names (Bird, Fish, Invertebrate …), read from its names: the catalog has
 * no such column. Shared by the live page (`database-species-pages.ts`) and the snapshot the site is built from
 * (`scripts/refreshPublishedSeoSnapshots.mts`), so the two never disagree.
 */
type NamedSpecies = {display_name?: string | null; animal_name?: string | null; scientific_name?: string | null};

/** Animals whose English name holds another animal's word (the Margined Sea Lizard is a sea slug), by scientific name. */
const CATEGORY_BY_SCIENTIFIC_NAME: Record<string, string> = {
    "anomalops katoptron": "Fish",
    "ariolimax columbianus": "Invertebrate",
    "cylindroiulus punctatus": "Invertebrate",
    "glaucus marginatus": "Marine invertebrate",
    "lasiodora parahybana": "Arachnid",
    "onychophora": "Invertebrate",
    "parmarion martensi": "Invertebrate",
    "schistocerca americana": "Invertebrate"
};

const CATEGORIES: [RegExp, string][] = [
    [/\b(owl|eagle|hawk|falcon|parrot|penguin|duck|goose|swan|bird|finch|warbler|myna|pigeon|dove|crane|heron|stork|shrike|pheasant|turkey|chicken|albatross)\b/, "Bird"],
    [/\b(shark|ray|fish|trout|salmon|tuna|seahorse|eel|carp|gar|goby|wrasse|catfish)\b/, "Fish"],
    [/\b(frog|toad|salamander|newt|caecilian|amphibian)\b/, "Amphibian"],
    [/\b(snake|lizard|gecko|skink|tortoise|turtle|crocodile|alligator|iguana|chameleon|reptile|tegu|dragon)\b/, "Reptile"],
    [/\b(spider|scorpion|harvestman|tick|mite|arachnid)\b/, "Arachnid"],
    [/\b(ant|bee|wasp|moth|butterfly|beetle|fly|cricket|grasshopper|cockroach|dragonfly|insect|caterpillar|centipede|millipede)\b/, "Invertebrate"],
    [/\b(octopus|squid|jellyfish|crab|lobster|shrimp|snail|slug|urchin|starfish|sea star|anemone|coral|worm|mollusc)\b/, "Marine invertebrate"],
    [/\b(whale|dolphin|seal|sea lion|otter|bear|wolf|fox|cat|dog|monkey|macaque|ape|gorilla|elephant|deer|pig|cow|cattle|goat|sheep|horse|rabbit|rat|mouse|bat|mammal|kangaroo|sloth|armadillo|rhinoceros|rhino)\b/, "Mammal"]
];

export function inferSpeciesCategory(row: NamedSpecies): string {
    const known = CATEGORY_BY_SCIENTIFIC_NAME[(row.scientific_name ?? "").trim().toLowerCase()];
    if (known) return known;
    const text = `${row.display_name ?? ""} ${row.animal_name ?? ""} ${row.scientific_name ?? ""}`.toLowerCase();
    return CATEGORIES.find(([pattern]) => pattern.test(text))?.[1] ?? "Animal";
}
