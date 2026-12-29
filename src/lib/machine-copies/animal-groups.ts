/**
 * Which of the seven animal groups a species belongs to, for every published species. The word a guide itself carries
 * ("Mammal", "Animal") is not checked for all of them, so it is asked last.
 */
import taxonGroups from "@/data/ark-taxon-groups.json";
import placeAnimals from "@/data/place-animals.json";
import type {AnimalGroup} from "@/data/place-animals";
import type {SpeciesEntry} from "@/data/species";

/** Told by hand: guides that neither the sighting lists nor the taxonomy file know, and whose own word is wrong. */
const BY_HAND: Record<string, AnimalGroup> = {
    "equus-africanus-somaliensis": "mammals",
    "golden-algae-eater": "fish",
    "centipede": "insects",
    "cuyabana-may-beetle": "insects",
    "flat-backed-millipede": "insects",
    "katydid": "insects",
    "khapra-beetle": "insects",
    "long-jawed-orb-weaver": "insects",
    "peacock-tarantula": "insects",
    "philippine-tangerine-tarantula": "insects",
    "tarantula": "insects",
    "japanese-spider-crab": "sealife",
    "velvet-worm": "sealife",
    "water-bear": "sealife"
};

const recordedGroups = new Map(
    (placeAnimals as unknown as {species: [slug: string, name: string, group: AnimalGroup][]}).species
        .map(([slug, , group]) => [slug, group] as const)
);

const TAXON_GROUPS: Record<string, AnimalGroup | null> = {
    mammal: "mammals", bird: "birds", reptile: "reptiles", amphibian: "amphibians", fish: "fish", insect: "insects",
    // Everything else without a backbone: spiders go with the insects, the rest with the crabs and molluscs.
    other: null
};
const taxonGroupByProfile = new Map(
    Object.entries((taxonGroups as unknown as {groups: Record<string, string[]>}).groups)
        .flatMap(([group, ids]) => ids.map((id) => [id, group] as const))
);

function groupOfCategory(category: string): AnimalGroup | null {
    const word = category.trim().toLowerCase();
    if (/mammal|primate|marsupial|monotreme|domestic/.test(word)) return "mammals";
    if (word.includes("bird")) return "birds";
    if (word.includes("reptile")) return "reptiles";
    if (word.includes("amphibian")) return "amphibians";
    if (word.includes("fish")) return "fish";
    if (/insect|arachnid/.test(word)) return "insects";
    if (/marine|crustacean|mollus|cnidarian|echinoderm/.test(word)) return "sealife";
    return null;
}

/** The group of a guide's animal; null when nothing we hold tells it. */
export function animalGroupOf(entry: Pick<SpeciesEntry, "slug" | "speciesProfileId"> & {analysis: {category: string}}): AnimalGroup | null {
    const known = BY_HAND[entry.slug] ?? recordedGroups.get(entry.slug);
    if (known) return known;
    const taxon = entry.speciesProfileId ? taxonGroupByProfile.get(entry.speciesProfileId) : undefined;
    if (taxon && TAXON_GROUPS[taxon]) return TAXON_GROUPS[taxon];
    const byCategory = groupOfCategory(entry.analysis.category);
    if (taxon === "other") return byCategory === "insects" ? "insects" : "sealife";
    return byCategory;
}
