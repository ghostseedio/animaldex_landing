/**
 * What people type into the search box of the map or of the locations hub that is not the name we write. Only well-known
 * names: this travels with their scripts. A test keeps every entry pointing at something that is on the map.
 */
import {foldForSearch, searchRanked, WHOLE_WORDS, type AnimalMapAnimal} from "@/lib/animal-map";

/** Our address of a place, and the other names it goes by. */
export const OTHER_PLACE_NAMES: Record<string, string[]> = {
    "cape-verde": ["Cabo Verde"],
    "czech-republic": ["Czechia"],
    "democratic-republic-of-the-congo": ["DRC", "DR Congo"],
    "eswatini": ["Swaziland"],
    "ivory-coast": ["Côte d'Ivoire"],
    "myanmar": ["Burma"],
    "netherlands": ["Holland"],
    "papua-new-guinea": ["PNG"],
    "timor-leste": ["East Timor"],
    "turkey": ["Türkiye"],
    "united-arab-emirates": ["UAE"],
    "united-kingdom": ["UK", "Great Britain"],
    "united-states": ["USA", "US", "America"]
};

/** The same for animals. */
export const OTHER_ANIMAL_NAMES: Record<string, string[]> = {
    "black-and-white-colobus": ["Mantled Guereza"],
    "blue-wildebeest": ["Gnu"],
    "brown-bear": ["Grizzly Bear"],
    "budgerigar": ["Budgie"],
    "burrowing-parakeet": ["Burrowing Parrot"],
    "cougar": ["Puma", "Mountain Lion", "Panther"],
    "elk": ["Wapiti"],
    "european-herring-gull": ["Seagull"],
    "groundhog": ["Woodchuck"],
    "guadalupe-murrelet": ["Xantus's Murrelet"],
    "indian-peafowl": ["Peacock"],
    "orca": ["Killer Whale"],
    "ornate-horned-frog": ["Argentine Horned Frog"],
    "reindeer": ["Caribou"],
    "scalloped-hammerhead": ["Hammerhead Shark"],
    "secretarybird": ["Secretary Bird"],
    "seven-spotted-ladybird": ["Ladybug"],
    "stoat": ["Ermine"],
    "zorilla": ["Striped Polecat"]
};

/** Every name a place or an animal can be looked for by. */
export const placeNames = (slug: string, name: string) => [name, ...(OTHER_PLACE_NAMES[slug] ?? [])];
export const animalNames = ([slug, name]: AnimalMapAnimal) => [name, ...(OTHER_ANIMAL_NAMES[slug] ?? [])];

/** The table of animals as the search reads it, each under every name of its own. */
export const searchableAnimals = (animals: readonly AnimalMapAnimal[]) => animals.flatMap((animal, index) =>
    animalNames(animal).map((name) => ({folded: foldForSearch(name), weight: animal[3], index})));

/** How close the match is (`searchRank`), and which animals of the table it is, the best known first. */
export type AnimalsCalled = {rank: number; indexes: number[]};

/** Whom somebody means by a word: the animal of that very name, or each one whose name says it. "lion" is the Lion, "elephant" every elephant. */
export function animalsCalled(animals: readonly AnimalMapAnimal[], typed: string, locale: string): AnimalsCalled | null {
    const found = searchRanked(searchableAnimals(animals), englishAnimalWord(typed, locale) ?? typed);
    // (A word somewhere inside a name is no name: "larks" in Clark's Nutcracker.)
    if (found.length === 0 || found[0].rank >= 3) return null;
    const {rank} = found[0];
    const meant = rank <= WHOLE_WORDS ? found.filter((entry) => entry.rank === rank) : found.slice(0, 1);
    return {rank, indexes: Array.from(new Set(meant.map((entry) => entry.item.index)))};
}

/** Animals are named in English on both languages' pages. These are the Indonesian words for them, spelled without hyphens. */
export const INDONESIAN_ANIMALS: Record<string, string> = {
    "angsa": "goose", "anjing": "dog", "anjing laut": "seal", "ayam hutan": "junglefowl", "babi hutan": "wild boar", "badak": "rhinoceros",
    "bajing": "squirrel", "bangau": "stork", "bebek": "duck", "bekantan": "proboscis monkey", "belalang": "grasshopper",
    "belalang sembah": "mantis", "beruang": "bear", "biawak": "monitor", "bintang laut": "sea star", "buaya": "crocodile", "bunglon": "chameleon",
    "burung": "bird", "burung gereja": "sparrow", "burung hantu": "owl", "capung": "dragonfly", "cenderawasih": "bird of paradise",
    "cicak": "gecko", "cumi cumi": "squid", "domba": "sheep", "duyung": "dugong", "elang": "eagle", "enggang": "hornbill", "gagak": "crow",
    "gajah": "elephant", "gurita": "octopus", "harimau": "tiger", "hiu": "shark", "jalak": "myna", "jerapah": "giraffe", "kadal": "lizard",
    "kakatua": "cockatoo", "kalajengking": "scorpion", "kalong": "flying fox", "kambing": "goat", "kasuari": "cassowary", "katak": "frog",
    "kelelawar": "bat", "kelinci": "rabbit", "kepiting": "crab", "kijang": "muntjac", "kodok": "toad", "kolibri": "hummingbird",
    "kucing": "cat", "kuda": "horse", "kuda laut": "seahorse", "kuda nil": "hippopotamus", "kukang": "slow loris", "kumbang": "beetle",
    "kuntul": "egret", "kupu kupu": "butterfly", "kura kura": "turtle", "laba laba": "spider", "landak": "porcupine", "lebah": "bee",
    "lumba lumba": "dolphin", "luwak": "civet", "macan": "leopard", "macan dahan": "clouded leopard", "merak": "peafowl", "merpati": "pigeon",
    "monyet": "monkey", "musang": "civet", "ngengat": "moth", "orang utan": "orangutan", "pari": "ray", "paus": "whale", "pelikan": "pelican",
    "penyu": "sea turtle", "pinguin": "penguin", "raja udang": "kingfisher", "rangkong": "hornbill", "rubah": "fox", "rusa": "deer",
    "sanca": "python", "semut": "ant", "serigala": "wolf", "singa": "lion", "singa laut": "sea lion", "siput": "snail", "tarsius": "tarsier",
    "tawon": "wasp", "tikus": "rat", "tokek": "gecko", "trenggiling": "pangolin", "ubur ubur": "jellyfish", "udang": "shrimp", "ular": "snake"
};

/** "harimau", "hari" and "harimau sumatra" are all looked up as "tiger" on the Indonesian page. Null: the word is not one of ours. */
export function englishAnimalWord(typed: string, locale: string): string | null {
    const query = foldForSearch(typed);
    if (locale !== "id" || query.length < 3) return null;
    const words = Object.keys(INDONESIAN_ANIMALS).sort((a, b) => a.length - b.length);
    const word = words.filter((entry) => query === entry || query.startsWith(`${entry} `)).pop() ?? words.find((entry) => entry.startsWith(query));
    return word ? INDONESIAN_ANIMALS[word] : null;
}
