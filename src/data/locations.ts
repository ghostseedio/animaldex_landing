import heroImages from "@/data/location-hero-images.json";
import {getLocationPlaceCollections} from "@/data/location-places";
import type {LocationPage, LocationPageInput} from "@/data/location-types";
import {indonesiaIslandLocationPages} from "@/data/locations/indonesia-islands";
import {indonesiaPlaceLocationPages} from "@/data/locations/indonesia-places";
import {asiaPacificLocationPages} from "@/data/locations/asia-pacific";
import {europeWestLocationPages} from "@/data/locations/europe-west";
import {europeEastNorthLocationPages} from "@/data/locations/europe-east-north";
import {northAmericaLocationPages} from "@/data/locations/north-america";
import {latinAmericaLocationPages} from "@/data/locations/latin-america";
import {africaMiddleEastLocationPages} from "@/data/locations/africa-middle-east";
import firstGuidesJson from "@/data/locations/first-guides.json";
import worldLocationPagesJson from "@/data/locations/world-2026-12.json";
import {countPlaceAnimals} from "@/data/place-animals";
import {locationTitle, placePhraseOf} from "@/lib/location-titles";

export type {
    LocationAnimalSpot,
    LocationCaptureArea,
    LocationFAQ,
    LocationGeoBox,
    LocationHubRegion,
    LocationPage,
    LocationPageInput,
    LocationRegionType
} from "@/data/location-types";

const LOCATION_MIN_ANIMAL_SPOTS = 10;

/**
 * Location animals served by the indexed species catalog rather than the local species file.
 * These resolve through getResolvedSpeciesBySlug at request time and have working
 * /animals/<slug> pages, so the build-time species assertion allows them through.
 */
export const DATABASE_BACKED_LOCATION_SPECIES = new Set([
    "oriental-pied-hornbill",
    "crested-serpent-eagle",
    "water-monitor",
    "wild-boar",
    "black-giant-squirrel",
    "asian-palm-civet",
    "javan-pond-heron",
    "spinner-dolphin",
    "white-bellied-sea-eagle",
    "little-egret",
    "hermit-crab",
    "long-tailed-macaque",
    "cattle-egret",
    "great-egret",
    "javan-myna",
    "zebra-dove",
    "spotted-dove",
    "house-sparrow",
    "large-flying-fox",
    "tokay-gecko",
    "common-house-gecko",
    "asian-common-toad",
    "mosquito",
    "house-fly",
    "giant-african-land-snail",
    "millipede",
    "centipede",
    "pygmy-seahorse",
    "moray-eel",
    "warty-frogfish",
    "pufferfish",
    "giant-trevally",
    "blacktip-reef-shark",
    "reef-manta-ray",
    "ocean-sunfish",
    "hawksbill-sea-turtle",
    "olive-ridley-sea-turtle",
    "large-flying-fox",
    "addax",
    "african-bullfrog",
    "african-bush-elephant",
    "african-civet",
    "african-fish-eagle",
    "african-grey-hornbill",
    "african-harrier-hawk",
    "african-rock-python",
    "alpine-ibex",
    "amazon-milk-frog",
    "american-bison",
    "american-crocodile",
    "american-marten",
    "american-robin",
    "american-toad",
    "andean-condor",
    "arabian-oryx",
    "arabian-sand-boa",
    "arctic-fox",
    "arctic-tern",
    "common-pill-woodlouse",
    "asian-glossy-starling",
    "asian-honey-bee",
    "asian-weaver-ant",
    "asiatic-black-bear",
    "australian-green-tree-frog",
    "aye-aye",
    "banded-mongoose",
    "bat-eared-fox",
    "beluga-whale",
    "bharal",
    "black-caiman",
    "black-crowned-night-heron",
    "black-headed-ibis",
    "blue-crowned-motmot",
    "blue-tit",
    "boa-constrictor",
    "bobcat",
    "boobook-owl",
    "bornean-orangutan",
    "brazilian-wandering-spider",
    "bronze-ground-beetle",
    "brown-anole",
    "brown-bear",
    "brown-pelican",
    "brown-recluse",
    "brush-tailed-mulgara",
    "budgerigar",
    "bumblebee",
    "bushbuck",
    "canada-goose",
    "cape-ground-squirrel",
    "capuchin-monkey",
    "caracal",
    "central-american-agouti",
    "chinese-cobra",
    "chinese-crocodile-lizard",
    "chinese-hwamei",
    "chinese-mantis",
    "chinese-pond-heron",
    "chinese-softshell-turtle",
    "chinese-water-dragon",
    "clouded-leopard",
    "coati",
    "common-basilisk",
    "common-blackbird",
    "common-buzzard",
    "common-frog",
    "common-genet",
    "common-house-spider",
    "common-loon",
    "common-marmoset",
    "common-minke-whale",
    "common-murre",
    "common-myna",
    "common-nighthawk",
    "common-raven",
    "common-sun-skink",
    "common-swift",
    "common-wall-lizard",
    "cougar",
    "crane-fly",
    "crested-caracara",
    "damselfly",
    "desert-hedgehog",
    "desert-horned-viper",
    "desert-locust",
    "opossum",
    "diving-bell-spider",
    "earwig",
    "eastern-cottontail",
    "eastern-gray-squirrel",
    "eastern-phoebe",
    "eastern-screech-owl",
    "egyptian-mongoose",
    "emerald-toucanet",
    "emerald-tree-boa",
    "emperor-scorpion",
    "emu",
    "eurasian-collared-dove",
    "eurasian-eagle-owl",
    "eurasian-jay",
    "eurasian-lynx",
    "eurasian-magpie",
    "eurasian-tree-sparrow",
    "european-badger",
    "european-bee-eater",
    "european-goldfinch",
    "european-hedgehog",
    "european-hornet",
    "european-nightjar",
    "european-rabbit",
    "european-robin",
    "european-roller",
    "european-starling",
    "eyelash-viper",
    "field-cricket",
    "fork-tailed-drongo",
    "fossa",
    "galapagos-tortoise",
    "gerenuk",
    "gharial",
    "giant-african-millipede",
    "giant-anteater",
    "giant-malabar-squirrel",
    "giant-pacific-octopus",
    "giant-water-bug",
    "golden-eagle",
    "golden-jackal",
    "golden-pheasant",
    "golden-silk-orb-weaver",
    "great-curassow",
    "great-hornbill",
    "great-horned-owl",
    "great-kiskadee",
    "great-tailed-grackle",
    "great-tit",
    "green-anole",
    "green-basilisk",
    "green-iguana",
    "green-lacewing",
    "green-mamba",
    "harbor-seal",
    "harlequin-duck",
    "harpy-eagle",
    "helmeted-guineafowl",
    "helmeted-hornbill",
    "hippopotamus",
    "hoatzin",
    "honey-badger",
    "house-centipede",
    "house-crow",
    "house-mouse",
    "humpback-whale",
    "iberian-lynx",
    "impala",
    "indian-rock-python",
    "indian-star-tortoise",
    "indri",
    "jaguarundi",
    "japanese-bush-warbler",
    "japanese-macaque",
    "japanese-marten",
    "japanese-serow",
    "javan-rhinoceros",
    "javan-slow-loris",
    "keel-billed-toucan",
    "kinkajou",
    "leopard-tortoise",
    "lesser-mouse-deer",
    "lilac-breasted-roller",
    "little-owl",
    "loggerhead-sea-turtle",
    "lycaenid-butterfly",
    "madagascar-day-gecko",
    "madagascar-ground-boa",
    "madagascar-pochard",
    "manatee",
    "mandarin-duck",
    "maned-wolf",
    "mangrove-monitor",
    "mangrove-snake",
    "mantled-howler-monkey",
    "marabou-stork",
    "marco-polo-sheep",
    "mexican-beaded-lizard",
    "mohol-bushbaby",
    "moose",
    "mountain-hare",
    "multicolored-asian-lady-beetle",
    "musk-deer",
    "musk-ox",
    "mute-swan",
    "night-parrot",
    "nile-monitor",
    "north-american-beaver",
    "north-american-raccoon",
    "north-american-river-otter",
    "northern-cardinal",
    "northern-flicker",
    "northern-fulmar",
    "northern-hawk-owl",
    "ocelot",
    "orb-weaver-spider",
    "orca",
    "oriental-magpie-robin",
    "ostrich",
    "otter",
    "pallass-cat",
    "paper-wasp",
    "collared-peccary",
    "perentie",
    "pied-crow",
    "pied-fantail",
    "pileated-woodpecker",
    "pine-marten",
    "platypus",
    "ploughshare-tortoise",
    "red-crowned-crane",
    "red-deer",
    "red-slender-loris",
    "red-squirrel",
    "red-tailed-hawk",
    "reindeer",
    "resplendent-quetzal",
    "rock-hyrax",
    "rock-pigeon",
    "roe-deer",
    "russian-tortoise",
    "saltwater-crocodile",
    "satanic-leaf-tailed-gecko",
    "secretarybird",
    "serval",
    "seven-spotted-ladybird",
    "siamang",
    "siberian-musk-deer",
    "sika-deer",
    "silverfish",
    "sloth-bear",
    "smooth-coated-otter",
    "snail",
    "snow-bunting",
    "snowy-owl",
    "southern-lapwing",
    "southern-tamandua",
    "spectacled-bear",
    "spectacled-owl",
    "spider-monkey",
    "spinifex-hopping-mouse",
    "springbok",
    "squirrel-monkey",
    "sri-lanka-frogmouth",
    "steppe-eagle",
    "striped-blister-beetle",
    "striped-hyena",
    "sulphur-crested-cockatoo",
    "sunda-clouded-leopard",
    "tarantula-hawk-wasp",
    "tasmanian-devil",
    "tayra",
    "tomato-frog",
    "tree-frog",
    "turquoise-browed-motmot",
    "vervet-monkey",
    "walrus",
    "water-deer",
    "water-scorpion",
    "wedge-tailed-eagle",
    "western-honey-bee",
    "white-faced-capuchin",
    "white-nosed-coati",
    "white-stork",
    "white-tailed-deer",
    "whooper-swan",
    "whooping-crane",
    "wombat",
    "wood-frog",
    "yellow-mongoose",
    "zebra-finch",
]);

type HeroImage = LocationPage["featuredImage"];
const locationHeroImages = (heroImages as unknown as {images: Record<string, HeroImage>}).images;

function createLocationPage(page: LocationPageInput): LocationPage {
    const title = page.title ?? locationTitle(placePhraseOf(page), countPlaceAnimals(page.slug));

    return {
        ...page,
        title,
        publishedAt: page.publishedAt ?? "2026-04-12",
        updatedAt: page.updatedAt ?? page.publishedAt ?? "2026-04-12",
        // Until a guide has its photo: a drawing of the community feed, so it says nothing about the place.
        featuredImage: page.featuredImage ?? locationHeroImages[page.slug] ?? {
            src: "/images/placeholders/more-discovery.svg",
            alt: "The AnimalDex community discovery feed",
            width: 1200,
            height: 675
        }
    };
}

/** The first forty guides of the site. Their texts were written again and checked in December 2026. */
const firstLocationPagesData: LocationPage[] = (firstGuidesJson as unknown as LocationPageInput[]).map((page) => createLocationPage(page));

function assertUniqueLocationSlugs(entries: LocationPage[]) {
    const seen = new Set<string>();

    for (const entry of entries) {
        if (seen.has(entry.slug)) {
            throw new Error(`Duplicate location slug detected: ${entry.slug}`);
        }

        seen.add(entry.slug);
    }

    return entries;
}

function assertLocationAnimalSpotCoverage(entries: LocationPage[], minimum = LOCATION_MIN_ANIMAL_SPOTS) {
    for (const entry of entries) {
        const uniqueAnimalSlugs = new Set(entry.animalsToSpot.map((animal) => animal.speciesSlug));

        if (uniqueAnimalSlugs.size !== entry.animalsToSpot.length) {
            throw new Error(`Duplicate animal spot detected on location page: ${entry.slug}`);
        }

        if (entry.animalsToSpot.length < minimum) {
            throw new Error(`Location page ${entry.slug} has fewer than ${minimum} animal spots.`);
        }
    }

    return entries;
}

/**
 * The guides of October 2026: one file per world region, written as plain inputs so the
 * same helper fills defaults for every page. Order here is hub order. Their facts were
 * checked again on 29 December 2026, when every guide got its list of recorded animals.
 */
const expansionLocationPagesData: LocationPage[] = [
    ...indonesiaIslandLocationPages,
    ...indonesiaPlaceLocationPages,
    ...asiaPacificLocationPages,
    ...europeWestLocationPages,
    ...europeEastNorthLocationPages,
    ...northAmericaLocationPages,
    ...latinAmericaLocationPages,
    ...africaMiddleEastLocationPages
].map((page) => createLocationPage({publishedAt: "2026-10-17", updatedAt: "2026-12-29", ...page}));

/**
 * The guides of December 2026 for the rest of the world. They come as one JSON file, in English only and without a
 * title: `createLocationPage` writes that from the number of animals recorded in the place.
 */
const worldLocationPagesData: LocationPage[] = (worldLocationPagesJson as unknown as LocationPageInput[])
    .map((page) => createLocationPage({publishedAt: "2026-12-29", ...page}));

export const locationPages = assertUniqueLocationSlugs(assertLocationAnimalSpotCoverage(
    [...firstLocationPagesData, ...expansionLocationPagesData, ...worldLocationPagesData]
        .map((page) => ({...page, ...getLocationPlaceCollections(page.slug)}))
));

const locationPagesBySlug = new Map(locationPages.map((page) => [page.slug, page]));

export function getLocationPage(slug: string) {
    return locationPagesBySlug.get(slug);
}

export function getLocationAnimalSpeciesSlugs(slug: string) {
    const page = getLocationPage(slug);

    if (!page) {
        return [];
    }

    return page.animalsToSpot.map((animal) => animal.speciesSlug);
}

/** What guides are compared by, read once: with 640 guides each is compared 640 times, in every language. */
const guideTraits = locationPages.map((page) => ({
    page,
    animals: page.animalsToSpot.map((animal) => animal.speciesSlug),
    rankings: page.rankingSlugs || [],
    changed: page.updatedAt || page.publishedAt
}));
const titleOrder = new Intl.Collator();

/**
 * Guides to read next: the ones the guide names itself, then the most alike by kind of place, animals and tier lists.
 * The place's own country, parks and neighbours are in location-family.ts.
 */
export function getRelatedLocations(slug: string, limit = 3) {
    const current = getLocationPage(slug);

    if (!current) {
        return [];
    }

    const explicit = Array.from(new Set(current.relatedLocationSlugs))
        .map((relatedSlug) => getLocationPage(relatedSlug))
        .filter((page): page is LocationPage => Boolean(page) && page !== current);
    if (explicit.length >= limit) {
        return explicit.slice(0, limit);
    }

    const skipped = new Set([slug, ...explicit.map((page) => page.slug)]);
    const animals = new Set(current.animalsToSpot.map((animal) => animal.speciesSlug));
    const rankings = new Set(current.rankingSlugs);
    const alike = guideTraits
        .filter(({page}) => !skipped.has(page.slug))
        .map((guide) => ({
            ...guide,
            score: (guide.page.regionType === current.regionType ? 2 : 0)
                + guide.animals.filter((animal) => animals.has(animal)).length * 2
                + guide.rankings.filter((ranking) => rankings.has(ranking)).length
        }))
        .sort((left, right) =>
            right.score - left.score
            || (left.changed < right.changed ? 1 : left.changed > right.changed ? -1 : 0)
            || titleOrder.compare(left.page.title, right.page.title)
        )
        .map(({page}) => page);

    return [...explicit, ...alike].slice(0, limit);
}
