"use client";

import {type ReactNode, useMemo} from "react";
import {useKept} from "@/app/[locale]/(composited)/_components/use-kept";
import Link from "@/app/[locale]/_components/link";
import {usePlainLinks} from "@/app/[locale]/(composited)/locations/_components/use-plain-links";
import {POKEMON_TABLE_LOOK, PokemonTable, type PokemonTableProps} from "@/app/[locale]/(composited)/pokemon-animals/pokemon-animal-table";
import {type PackedPokemonIndex, unpackPokemonIndex} from "@/lib/pokemon-index";

export type PokemonIndexGeneration = PackedPokemonIndex & {
    slug: string;
    label: string;
    /** Its region and how many Pokémon it has. */
    note: string;
};

/** One generation on the hub, folded under its name and the picture of its first Pokémon. */
function GenerationFold({generation, openGeneration, ...table}: {generation: PokemonIndexGeneration; openGeneration: string} & PokemonTableProps) {
    const rows = useMemo(() => unpackPokemonIndex(generation), [generation]);

    return (
        <details className="fold">
            <summary>
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={table.iconPattern.replace("*", rows[0].slug)} alt="" width={48} height={48} loading="lazy" decoding="async" />
                <h3>{generation.label}</h3>
                <span>{generation.note}</span>
            </summary>
            <div className="!max-w-none">
                <p className="mb-4"><Link href={`${table.basePath}/${generation.slug}`} className="link">{openGeneration}</Link></p>
                <PokemonTable rows={rows} {...table} />
            </div>
        </details>
    );
}

/** Without accents and capitals: "flabebe" finds Flabébé. */
function plain(value: string) {
    return value.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
}

/** The Pokémon and animals whose name holds the words, those that begin with them first; or the one with that number. */
function findRows(generations: PokemonIndexGeneration[], query: string) {
    const needle = plain(query);
    const number = Number(needle.replace(/^#/, ""));
    const isStart = (name: string) => Number(plain(name).startsWith(needle));
    return generations
        .flatMap((generation) => unpackPokemonIndex(generation))
        .filter((row) => number ? row.id === number : plain(`${row.name}\n${row.animal}`).includes(needle))
        .sort((left, right) => isStart(right.name) - isStart(left.name));
}

/**
 * Every Pokémon with its closest animal: a search, and a fold a generation. The 2,050 links are plain, and one
 * handler keeps their clicks inside the app.
 */
export default function PokemonAnimalIndex({generations, title, count, openGeneration, ...table}: {
    generations: PokemonIndexGeneration[];
    /** What stands over the generations; a search puts its answers in their place. */
    title: ReactNode;
    /** "{count} Pokemon" */
    count: string;
    /** The words of the link to a generation's own page. */
    openGeneration: string;
} & PokemonTableProps) {
    const openPlainLink = usePlainLinks();
    const [query, setQuery] = useKept("q");
    const needle = query.trim();
    const found = useMemo(() => needle.length > 1 || Number(needle) ? findRows(generations, needle) : null, [generations, needle]);

    return (
        <div onClick={openPlainLink} className={POKEMON_TABLE_LOOK}>
            <form
                role="search"
                toolname="search_pokemon_animals"
                tooldescription="Find a Pokémon and the real animal it comes closest to"
                onSubmit={(event) => event.preventDefault()}
                className="max-w-3xl"
            >
                <label htmlFor="pokemon-search" className="label">{table.words.pokemon}</label>
                <input
                    id="pokemon-search"
                    name="q"
                    type="search"
                    value={query}
                    onChange={(event) => setQuery(event.target.value)}
                    placeholder="Pikachu"
                    toolparamdescription="A Pokémon's name or number, or an animal, such as Pikachu, 25 or fox"
                    className="field mt-2"
                />
            </form>
            <p className="label mt-3" aria-live="polite">{found ? count.replace("{count}", String(found.length)) : null}</p>
            {found && found.length > 0 ? <div className="mt-4"><PokemonTable rows={found} {...table} /></div> : null}
            <div
                hidden={found !== null}
                className="mt-7 [&_summary>img]:row-span-2 [&_summary>span]:text-[0.9375rem] [&_summary>span]:font-normal [&_summary>span]:text-ink-300 [&_summary]:grid [&_summary]:grid-cols-[3rem_minmax(0,1fr)_auto] [&_summary]:gap-x-3 [&_summary]:gap-y-0 [&_summary::after]:col-start-3 [&_summary::after]:row-span-2 [&_summary::after]:row-start-1"
            >
                {title}
                <div className="mt-5 border-t border-white/10">
                    {generations.map((generation) => <GenerationFold key={generation.slug} generation={generation} openGeneration={openGeneration} {...table} />)}
                </div>
            </div>
        </div>
    );
}
