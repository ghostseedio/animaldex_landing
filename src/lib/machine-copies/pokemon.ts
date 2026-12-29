/** The plain-text copy of a Pokémon and its closest real animal (/pokemon-animals/<slug>.md), and of a whole generation. */
import {buildPokemonEntryContent} from "@/app/[locale]/(composited)/pokemon-animals/pokemon-entry-content";
import {
    getPokemonAnimalEntriesByGeneration, getPokemonAnimalEntry, getPokemonAnimalGeneration, getPokemonSharingSpecies,
    type PokemonAnimalConfidence, type PokemonAnimalGeneration
} from "@/data/pokemon-animal-counterparts";
import {animalLink} from "@/lib/machine-copies/catalogue";
import {pageUrl, quoteLine} from "@/lib/machine-copies/links";
import {facts, link, list, markdownDocument, plain, section, sentence} from "@/lib/machine-copies/markdown";

const guideUrl = (slug: string) => pageUrl(`/pokemon-animals/${slug}`);

const MATCH: Record<PokemonAnimalConfidence, string> = {
    strong: "strong (the design reads directly as this animal)",
    medium: "reasonable (the animal is clear, but the design mixes in other traits)",
    broad: "broad (the animal is one influence in a design that is mostly fantasy)"
};

/** The data writes "Fox Pokemon". */
const spelled = (text: string) => text.replace(/\bPokemon\b/g, "Pokémon");

export function pokemonCopy(slug: string): string | null {
    const generation = getPokemonAnimalGeneration(slug);
    if (generation) return generationCopy(generation);
    const entry = getPokemonAnimalEntry(slug);
    if (!entry) return null;

    const url = guideUrl(entry.slug);
    const title = `What Animal Is ${entry.name} Based On?`;
    const {answer, noteParagraphs, species} = buildPokemonEntryContent(entry);
    const others = getPokemonSharingSpecies(entry, entry.speciesSlug, 12);

    return markdownDocument(
        {title, url, type: "Pokémon and real animal", pokemon: entry.name, animal: entry.animal},
        title,
        `${plain(answer)} ${sentence(spelled(entry.note))}`,
        ...noteParagraphs.map(plain),
        section("Facts", facts([
            ["Pokédex number", String(entry.id)],
            ["Generation", link(entry.generationLabel, guideUrl(entry.generationSlug))],
            ["Official category", plain(spelled(entry.genus))],
            ["Closest real animal", animalLink(entry.speciesSlug, entry.animal)],
            ["How close the match is", MATCH[entry.confidence]]
        ])),
        section(species.length > 1 ? "The real animals" : "The real animal", list(species.map((animal) =>
            `**${animalLink(animal.slug, animal.name)}**${animal.scientificName ? ` (${plain(animal.scientificName)})` : ""}: ${sentence(animal.summary)}`))),
        section("Related guides", facts([
            [`Other Pokémon matched with the ${plain(entry.animal)}`, others.map((other) => link(other.name, guideUrl(other.slug))).join(", ")]
        ])),
        section("Source", `Text: AnimalDex. This is AnimalDex's own comparison of looks, not a statement by the makers of Pokémon about where a design comes from. ${quoteLine(url)}`)
    );
}

function generationCopy(generation: PokemonAnimalGeneration): string {
    const url = guideUrl(generation.slug);
    const title = `${generation.label} Pokémon and Their Closest Real Animals`;
    const entries = getPokemonAnimalEntriesByGeneration(generation.id);
    return markdownDocument(
        {title, url, type: "index", pokemon: entries.length},
        title,
        `All ${entries.length} Pokémon of ${generation.label} (${plain(generation.region)}) in the order of the Pokédex, each with the real animal it resembles most and how close the match is.`,
        list(entries.map((entry) => `${entry.id}. ${link(entry.name, guideUrl(entry.slug))}: ${plain(entry.animal)} (${entry.confidence === "medium" ? "reasonable" : entry.confidence} match)`)),
        section("Source", `Text: AnimalDex. These are AnimalDex's own comparisons of looks, not statements by the makers of Pokémon. ${quoteLine(url)}`)
    );
}
