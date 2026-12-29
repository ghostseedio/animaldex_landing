import movedGuides from "@/data/moved-guides.json";

/**
 * Some animals stand in the dex twice: once under a name we wrote a page for, once under the app catalogue's. Both pages
 * stay for readers, but only one is the animal's page for a search engine or an assistant: the other names it as the
 * original (canonical link, structured data, text copy), stays out of the sitemap and out of the lists of all animals.
 * `src/lib/same-animal-pages.test.ts` finds a new pair by its name.
 */
export const SAME_ANIMAL_PAGES: Readonly<Record<string, string>> = {
    "agouti": "central-american-agouti",
    "antlion": "pit-trapping-antlion",
    "argentine-horned-frog": "ornate-horned-frog",
    "basilisk-lizard": "common-basilisk",
    "bearded-dragon": "central-bearded-dragon",
    "brush-tailed-bettong": "eastern-bettong",
    "burrowing-parrot": "burrowing-parakeet",
    "caecilian": "yellow-banded-caecilian",
    "cat": "domestic-cat",
    "common-mudpuppy": "mudpuppy",
    "drill-monkey": "drill",
    "fire-bellied-toad": "oriental-fire-bellied-toad",
    "frogfish": "warty-frogfish",
    "gal-pagos-sea-lion": "galapagos-sea-lion",
    "gal-pagos-tortoise": "galapagos-tortoise",
    "giant-stick-insect": "lord-howe-island-stick-insect",
    "giant-waxy-monkey-tree-frog": "giant-waxy-monkey-frog",
    "jewel-wasp": "emerald-cockroach-wasp",
    "kirk-dik-dik": "kirks-dik-dik",
    "lammergeier": "bearded-vulture",
    "mantled-guereza": "black-and-white-colobus",
    "mayfly": "giant-burrowing-mayfly",
    "midwife-toad": "common-midwife-toad",
    "musk-deer": "siberian-musk-deer",
    "pallas-cat": "pallass-cat",
    "pig": "domestic-pig",
    "reeves-muntjac": "reevess-muntjac",
    "robber-fly": "red-footed-cannibalfly",
    "secretary-bird": "secretarybird",
    "southern-viscacha": "southern-mountain-viscacha",
    "spadefoot-toad": "couchs-spadefoot",
    "stonefly": "giant-stonefly",
    "striped-polecat": "zorilla",
    "sunda-flying-lemur": "sunda-colugo",
    "uakari": "bald-uakari",
    "xantus-hummingbird": "xantuss-hummingbird",
    "xantus-murrelet": "guadalupe-murrelet",
    "zebra-mongoose": "banded-mongoose"
};

/** Animals whose page forwards to another one's (next.config.js). They have a lesson of their own all the same. */
const FORWARDED_ANIMAL_PAGES: Readonly<Record<string, string>> = movedGuides.animals;

/** Lessons whose page forwards to another one: the catalogue keeps the donkey's under a second, broken entry too. */
const FORWARDED_LESSON_PAGES: Readonly<Record<string, string>> = movedGuides["animal-powers"];

/** The address an animal is known by: its own, or that of the page that is the original of the two. */
export function originalAnimalSlug(slug: string): string {
    return FORWARDED_ANIMAL_PAGES[slug] ?? SAME_ANIMAL_PAGES[slug] ?? slug;
}

/** The same for "What can we learn from the …?" at /animal-powers. */
export function originalLessonSlug(slug: string): string {
    return FORWARDED_LESSON_PAGES[slug] ?? SAME_ANIMAL_PAGES[slug] ?? slug;
}

/** Where a link should lead: an address of an animal's or a lesson's second page becomes the original's, any other stays. */
export function originalAddress(address: string): string {
    return address.replace(/^((?:https:\/\/animaldex\.app)?\/)(animals|animal-powers)\/([a-z0-9-]+)(?=$|[?#])/, (_, site: string, section: string, slug: string) =>
        `${site}${section}/${section === "animals" ? originalAnimalSlug(slug) : originalLessonSlug(slug)}`);
}

/** Every name an animal has a page under, the given one first. */
export function sameAnimalSlugs(slug: string): string[] {
    const original = originalAnimalSlug(slug);
    const others = Object.keys({...SAME_ANIMAL_PAGES, ...FORWARDED_ANIMAL_PAGES}).filter((other) => originalAnimalSlug(other) === original);
    return Array.from(new Set([slug, original, ...others]));
}
