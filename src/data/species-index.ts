/**
 * Every published animal guide by group, A to Z: what /animals/a-z lists and /animals sums up.
 * Server only: the catalogue behind it reads the whole page snapshot (a browser file must never import it).
 *
 * The groups and the counts are the ones the plain-text copies use (/animals.md, /data/animals.json).
 */
import {ANIMAL_GROUPS, type AnimalGroup} from "@/data/place-animals";
import {animalCatalogue, catalogueAnimal} from "@/lib/machine-copies/catalogue";

/** An animal nothing we hold can sort yet. Empty today; it stands after the seven groups when it is not. */
export const UNSORTED_GROUP = "other";
/** The rock formations have guides too, but they are no living species: a group of their own, last. */
export const LEGENDARY_GROUP = "legendary";
export type SpeciesIndexGroupId = AnimalGroup | typeof UNSORTED_GROUP | typeof LEGENDARY_GROUP;

export type SpeciesIndexGroup = {
    id: SpeciesIndexGroupId;
    /** [slug, name], A to Z. */
    animals: Array<[slug: string, name: string]>;
};

let groups: SpeciesIndexGroup[] | null = null;

/** Every group with its guides. Together they hold each published /animals/<slug> once. */
export function speciesIndexGroups(): readonly SpeciesIndexGroup[] {
    if (groups) return groups;
    const byGroup = new Map<SpeciesIndexGroupId, Array<[string, string]>>(
        [...ANIMAL_GROUPS, UNSORTED_GROUP, LEGENDARY_GROUP].map((id) => [id as SpeciesIndexGroupId, []])
    );
    for (const animal of animalCatalogue()) {
        byGroup.get(animal.legendary ? LEGENDARY_GROUP : animal.group ?? UNSORTED_GROUP)?.push([animal.slug, animal.name]);
    }
    groups = Array.from(byGroup, ([id, animals]) => ({id, animals})).filter((group) => group.animals.length > 0);
    return groups;
}

/** How many animals have a guide. The rock formations are not animals, so they are not counted. */
export function countIndexedSpecies(): number {
    return speciesIndexGroups().reduce((sum, group) => (group.id === LEGENDARY_GROUP ? sum : sum + group.animals.length), 0);
}

/** A few guides of each group, chosen by hand, for the summary on /animals. */
const EXAMPLE_SLUGS: Record<AnimalGroup, string[]> = {
    mammals: ["lion", "tiger", "african-bush-elephant", "giraffe", "red-fox", "gray-wolf", "polar-bear", "gorilla", "blue-whale", "common-bottlenose-dolphin"],
    birds: ["bald-eagle", "barn-owl", "emperor-penguin", "indian-peafowl", "greater-flamingo", "mallard", "common-raven", "ostrich"],
    reptiles: ["king-cobra", "komodo-dragon", "saltwater-crocodile", "green-sea-turtle", "green-iguana", "ball-python", "leopard-gecko"],
    amphibians: ["axolotl", "american-bullfrog", "cane-toad", "red-eyed-tree-frog", "fire-salamander", "poison-dart-frog"],
    fish: ["great-white-shark", "whale-shark", "clownfish", "manta-ray", "atlantic-salmon", "seahorse", "goldfish"],
    insects: ["monarch-butterfly", "honey-bee", "ladybug", "praying-mantis", "tarantula", "emperor-scorpion", "atlas-moth"],
    sealife: ["octopus", "blue-crab", "american-lobster", "moon-jellyfish", "giant-squid", "giant-african-land-snail", "red-sea-urchin"]
};

export type SpeciesSummaryGroup = {id: AnimalGroup; count: number; examples: Array<[slug: string, name: string]>};

/** The seven groups with their count and a few guides to start with. */
export function speciesSummary(): SpeciesSummaryGroup[] {
    const counts = new Map(speciesIndexGroups().map((group) => [group.id, group.animals.length]));
    return ANIMAL_GROUPS.map((id) => ({
        id,
        count: counts.get(id) ?? 0,
        examples: EXAMPLE_SLUGS[id].flatMap((slug): Array<[string, string]> => {
            const animal = catalogueAnimal(slug);
            return animal?.group === id ? [[slug, animal.name]] : [];
        })
    }));
}
