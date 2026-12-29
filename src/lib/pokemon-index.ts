import {packNames, unpackNames} from "@/lib/compact-names";

/**
 * One generation of the /pokemon-animals table as four short values. The table has 1,025 rows of two links each, and
 * what the server hands a client component is written into the page a second time, so the rows travel packed:
 *
 *     {first: 1, pokemon: "Bulbasaur|Ivysaur", animals: "Common Frog|Common Frog", basis: "mm"}
 *
 * Pure and shared: the server packs, the browser unpacks.
 */
export type PackedPokemonIndex = {
    /** The first row's National Dex number; the others follow it one by one. */
    first: number;
    pokemon: string;
    animals: string;
    /** How close the match is, one letter a row: s(trong), m(edium), b(road). */
    basis: string;
};

export type PokemonIndexBasis = "strong" | "medium" | "broad";

export type PokemonIndexRow = {
    id: number;
    slug: string;
    name: string;
    speciesSlug: string;
    animal: string;
    basis: PokemonIndexBasis;
};

type PokemonIndexSource = {
    id: number;
    slug: string;
    name: string;
    speciesSlug: string;
    animal: string;
    confidence: PokemonIndexBasis;
};

const BASIS_BY_LETTER: Record<string, PokemonIndexBasis> = {s: "strong", m: "medium", b: "broad"};

export function packPokemonIndex(entries: readonly PokemonIndexSource[]): PackedPokemonIndex {
    return {
        first: entries[0]?.id ?? 0,
        pokemon: packNames(entries.map((entry) => [entry.slug, entry.name] as const)),
        animals: packNames(entries.map((entry) => [entry.speciesSlug, entry.animal] as const)),
        basis: entries.map((entry) => entry.confidence.charAt(0)).join("")
    };
}

export function unpackPokemonIndex(packed: PackedPokemonIndex): PokemonIndexRow[] {
    const animals = unpackNames(packed.animals);
    return unpackNames(packed.pokemon).map(([slug, name], index) => ({
        id: packed.first + index,
        slug,
        name,
        speciesSlug: animals[index][0],
        animal: animals[index][1],
        basis: BASIS_BY_LETTER[packed.basis.charAt(index)]
    }));
}
