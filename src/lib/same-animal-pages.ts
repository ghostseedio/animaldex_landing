import movedGuides from "@/data/moved-guides.json";

/**
 * Some animals stand in the dex twice: once under a name we wrote a page for, once under the app catalogue's. Both pages
 * stay for readers, but only one is the animal's page for a search engine or an assistant: the other names it as the
 * original (canonical link, structured data, text copy), stays out of the sitemap and out of the lists of all animals.
 * `src/lib/same-animal-pages.test.ts` finds a new pair by its name.
 */
export const SAME_ANIMAL_PAGES: Readonly<Record<string, string>> = {
    "agouti": "central-american-agouti",
    "brush-tailed-bettong": "eastern-bettong",
    "caecilian": "yellow-banded-caecilian",
    "fire-bellied-toad": "oriental-fire-bellied-toad",
    "frogfish": "warty-frogfish",
    "gal-pagos-sea-lion": "galapagos-sea-lion",
    "gal-pagos-tortoise": "galapagos-tortoise",
    "kirk-dik-dik": "kirks-dik-dik",
    "mayfly": "giant-burrowing-mayfly",
    "midwife-toad": "common-midwife-toad",
    "musk-deer": "siberian-musk-deer",
    "pallas-cat": "pallass-cat",
    "reeves-muntjac": "reevess-muntjac",
    "robber-fly": "red-footed-cannibalfly",
    "secretary-bird": "secretarybird",
    "spadefoot-toad": "couchs-spadefoot",
    "stonefly": "giant-stonefly",
    "xantus-hummingbird": "xantuss-hummingbird"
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
