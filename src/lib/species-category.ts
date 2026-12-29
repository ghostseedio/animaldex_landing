/**
 * The broad category a catalog species' page names (Bird, Fish, Insect …): the catalog has no such column. It comes from
 * the animal's class at GBIF, saved by scripts/refreshSpeciesCategories.mts in species-categories.json. Only an animal
 * that is not in there yet is read from the words of its name, which can hold another animal's word (the Striped
 * Albatross is a butterfly). Shared by the live page (`database-species-pages.ts`) and the snapshot the site is built
 * from (`scripts/refreshPublishedSeoSnapshots.mts`), so the two never disagree.
 */
import categories from "@/data/species-categories.json";

type NamedSpecies = {display_name?: string | null; animal_name?: string | null; scientific_name?: string | null};

/** By scientific name, or by the page's name when the catalog has none ("under review"). */
const KNOWN_CATEGORIES = new Map(
    Object.entries(categories as Record<string, string[]>).flatMap(([category, names]) => names.map((name) => [name, category] as const))
);

const CATEGORY_BY_CLASS: Record<string, string> = {
    Mammalia: "Mammal",
    Aves: "Bird",
    Amphibia: "Amphibian",
    Squamata: "Reptile",
    Testudines: "Reptile",
    Crocodylia: "Reptile",
    Sphenodontia: "Reptile",
    Insecta: "Insect",
    Arachnida: "Arachnid",
    Malacostraca: "Crustacean",
    Maxillopoda: "Crustacean",
    Thecostraca: "Crustacean",
    Branchiopoda: "Crustacean",
    Copepoda: "Crustacean",
    // Sea squirts and lancelets are chordates, but no fish.
    Ascidiacea: "Marine invertebrate",
    Thaliacea: "Marine invertebrate",
    Leptocardii: "Marine invertebrate",
    // Horseshoe crabs, sea spiders and bristle worms.
    Merostomata: "Marine invertebrate",
    Pycnogonida: "Marine invertebrate",
    Polychaeta: "Marine invertebrate"
};

const CATEGORY_BY_PHYLUM: Record<string, string> = {
    // GBIF gives the ray-finned fish no class.
    Chordata: "Fish",
    Mollusca: "Mollusk",
    Cnidaria: "Marine invertebrate",
    Ctenophora: "Marine invertebrate",
    Echinodermata: "Marine invertebrate",
    Porifera: "Marine invertebrate",
    Nemertea: "Marine invertebrate"
};

/** The category of a phylum and class, as GBIF writes them. */
export function categoryOfClass(phylum: string, className: string | null | undefined): string {
    return CATEGORY_BY_CLASS[className ?? ""] ?? CATEGORY_BY_PHYLUM[phylum] ?? "Invertebrate";
}

const CATEGORIES: [RegExp, string][] = [
    [/\b(owl|eagle|hawk|falcon|parrot|penguin|duck|goose|swan|bird|finch|warbler|myna|pigeon|dove|crane|heron|stork|shrike|pheasant|turkey|chicken|albatross)\b/, "Bird"],
    [/\b(shark|ray|fish|trout|salmon|tuna|seahorse|eel|carp|gar|goby|wrasse|catfish)\b/, "Fish"],
    [/\b(frog|toad|salamander|newt|caecilian|amphibian)\b/, "Amphibian"],
    [/\b(snake|lizard|gecko|skink|tortoise|turtle|crocodile|alligator|iguana|chameleon|reptile|tegu|dragon)\b/, "Reptile"],
    [/\b(spider|scorpion|harvestman|tick|mite|arachnid)\b/, "Arachnid"],
    [/\b(ant|bee|wasp|moth|butterfly|beetle|fly|cricket|grasshopper|cockroach|dragonfly|insect|caterpillar|centipede|millipede)\b/, "Invertebrate"],
    [/\b(octopus|squid|jellyfish|crab|lobster|shrimp|snail|slug|urchin|starfish|sea star|anemone|coral|worm|mollusc)\b/, "Invertebrate"],
    [/\b(whale|dolphin|seal|sea lion|otter|bear|wolf|fox|cat|dog|monkey|macaque|ape|gorilla|elephant|deer|pig|cow|cattle|goat|sheep|horse|rabbit|rat|mouse|bat|mammal|kangaroo|sloth|armadillo|rhinoceros|rhino)\b/, "Mammal"]
];

export function inferSpeciesCategory(row: NamedSpecies): string {
    const known = [row.scientific_name, row.display_name]
        .map((name) => KNOWN_CATEGORIES.get((name ?? "").trim().toLowerCase()))
        .find(Boolean);
    if (known) return known;
    const text = `${row.display_name ?? ""} ${row.animal_name ?? ""} ${row.scientific_name ?? ""}`.toLowerCase();
    return CATEGORIES.find(([pattern]) => pattern.test(text))?.[1] ?? "Animal";
}
