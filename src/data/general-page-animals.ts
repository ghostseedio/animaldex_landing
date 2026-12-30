import type {SpeciesStats} from "@/lib/battle-tier";

/**
 * Animals we write about under a name the catalogue has no numbers for: a whole group ("Shark", "Owl"), or a name the app
 * files under another one ("Honey Bee"). Each shows the numbers of one real animal, never an estimate made from the words of
 * its own page: that put the lion at size 24 and dominance 43, where the app has 62 and 96.
 *
 * Which animal: the same species, or the card the app files the name under. For a group it is the one our texts or the
 * page's picture mean (`GROUP_ARTWORK`), else its best-known member. Three kinds have no card at all, so the nearest
 * relative stands in for them.
 */
export const GENERAL_PAGE_ANIMALS: Readonly<Record<string, string>> = {
    // The same species, or the card the app files the name under.
    "assassin-bug": "red-assassin-bug",
    "broad-snouted-crocodile": "mugger-crocodile",
    "coati": "ring-tailed-coati",
    "common-eastern-bumble-bee": "bumblebee",
    "culicidae": "mosquito",
    "dik-dik": "kirks-dik-dik",
    "eupterote-fabia": "eupterote-fabia-moth",
    "gastropoda": "snail",
    "giant-malaysian-leaf-insect": "phyllium-giganteum",
    "grasshopper": "grasshopper-and-locust",
    "hartebeest": "red-hartebeest",
    "harvestman": "common-european-harvestman",
    "hemithea-tritonaria": "emerald-moth",
    "hippopotamus": "common-hippopotamus",
    "homo-sapiens": "human",
    "honey-bee": "western-honey-bee",
    "horned-lizard": "texas-horned-lizard",
    "junglefowl": "red-junglefowl",
    // Its one comparison calls it a damselfly.
    "marsh-bluet": "damselfly",
    "mata-mata-turtle": "mata-mata",
    "mouse": "house-mouse",
    "northern-walkingstick": "stick-insect",
    "pigeon": "rock-pigeon",
    "raven": "common-raven",
    "serinus-canaria": "domestic-canary",
    "spider": "orb-weaver-spider",
    "tiger": "bengal-tiger",
    "walking-stick": "stick-insect",
    "wolf": "gray-wolf",
    "wombat": "common-wombat",
    // Groups: the member our texts or the picture mean.
    "anglerfish": "humpback-anglerfish",
    "chameleon": "veiled-chameleon",
    "cormorant": "great-cormorant",
    "crab": "blue-crab",
    "crocodile": "nile-crocodile",
    "crow": "american-crow",
    "deer": "red-deer",
    "dolphin": "common-bottlenose-dolphin",
    "eagle": "golden-eagle",
    "elephant": "african-bush-elephant",
    "finch": "house-finch",
    "fox": "red-fox",
    // Not the Galápagos one: the two are compared with each other.
    "giant-tortoise": "aldabra-giant-tortoise",
    "goose": "greylag-goose",
    "gorilla": "western-lowland-gorilla",
    "jellyfish": "moon-jellyfish",
    // A small, everyday lizard, as its comparisons say; the basilisk of the picture is three times that size.
    "lizard": "pacific-blue-bellied-lizard",
    "mantis-shrimp": "peacock-mantis-shrimp",
    "octopus": "common-octopus",
    "orangutan": "bornean-orangutan",
    "otter": "european-otter",
    "owl": "barn-owl",
    "penguin": "adelie-penguin",
    // The big one of the family; the strawberry frog is compared with it.
    "poison-dart-frog": "golden-poison-frog",
    "rhinoceros-beetle": "european-rhinoceros-beetle",
    "robin": "european-robin",
    "sailfish": "atlantic-sailfish",
    "sea-cucumber": "black-sea-cucumber",
    "sea-turtle": "green-sea-turtle",
    "seahorse": "yellow-seahorse",
    "seal": "harbor-seal",
    "shark": "great-white-shark",
    "snake": "corn-snake",
    // No card of their own kind: the nearest relative. (The yak we write about is the domestic one, not the wild yak.)
    "glass-frog": "x-marked-snouted-tree-frog",
    "sable": "pine-marten",
    "yak": "domestic-cattle"
};

/**
 * The same for animals whose card the website has no page of, so its files lack the numbers: kept here as the app had them on
 * 29 December 2026. `card` is the animal's name and number in the app. When a card's numbers change, change them here too.
 * The two tree frogs have a page, but no number in the app's list, so the files lack theirs too. They are animals of their own
 * and show their own numbers, not the Tree Frog's (30 December 2026).
 */
export const APP_CARDS_WITHOUT_A_PAGE: Readonly<Record<string, {card: string; stats: SpeciesStats}>> = {
    "common-brush-tailed-possum": {card: "Australian Brushtail Possum", stats: {dominance: 30, speed: 36, size: 24, intelligence: 38, rarity: 12}},
    "common-tree-frog": {card: "Common Tree Frog", stats: {dominance: 7, speed: 30, size: 3, intelligence: 23, rarity: 26}},
    "cuttlefish": {card: "Cuttlefish, no. 2638", stats: {dominance: 36, speed: 28, size: 26, intelligence: 68, rarity: 36}},
    "gharial": {card: "Gharial", stats: {dominance: 74, speed: 40, size: 84, intelligence: 36, rarity: 93}},
    "giant-clam": {card: "Giant Clam", stats: {dominance: 13, speed: 2, size: 46, intelligence: 2, rarity: 64}},
    "land-slug": {card: "Slug", stats: {dominance: 3, speed: 2, size: 5, intelligence: 4, rarity: 10}},
    "lion": {card: "African Lion, no. 1006", stats: {dominance: 96, speed: 72, size: 62, intelligence: 58, rarity: 52}},
    "moth": {card: "Moth", stats: {dominance: 1, speed: 26, size: 2, intelligence: 8, rarity: 3}},
    "red-eyed-tree-frog": {card: "Red-eyed Tree Frog", stats: {dominance: 12, speed: 45, size: 4, intelligence: 28, rarity: 48}},
    "siberian-husky": {card: "Siberian Husky", stats: {dominance: 28, speed: 40, size: 28, intelligence: 26, rarity: 14}},
    "spiny-tailed-lizard": {card: "Egyptian Spiny-tailed Lizard, no. 1891", stats: {dominance: 42, speed: 35, size: 28, intelligence: 32, rarity: 55}},
    "white-rhinoceros": {card: "White Rhinoceros", stats: {dominance: 90, speed: 42, size: 84, intelligence: 42, rarity: 62}}
};
