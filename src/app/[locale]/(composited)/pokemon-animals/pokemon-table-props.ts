import {POKEMON_ANIMAL_CANONICAL_BASE_PATH, getPokemonIconSrc} from "@/data/pokemon-animal-counterparts";
import type {PageTopicsWords} from "@/lib/page-topics-words";

/** What the table of Pokémon needs from the server, on the hub and on a generation's page. */
export function pokemonTableProps(words: PageTopicsWords) {
    return {
        basePath: POKEMON_ANIMAL_CANONICAL_BASE_PATH,
        iconPattern: getPokemonIconSrc("*"),
        words: {
            number: words.pokemonColNumber,
            pokemon: words.pokemonColPokemon,
            animal: words.pokemonColAnimal,
            basis: words.pokemonColBasis,
            basisLabels: {strong: words.pokemonBasisStrong, medium: words.pokemonBasisMedium, broad: words.pokemonBasisBroad}
        }
    };
}
