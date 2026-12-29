"use client";

import {useEffect, useMemo, useRef, useState} from "react";
import Link from "@/app/[locale]/_components/link";
import {usePlainLinks} from "@/app/[locale]/(composited)/locations/_components/use-plain-links";
import {getSpeciesArtworkRoute} from "@/data/species-artwork";
import {type PackedPokemonIndex, type PokemonIndexBasis, unpackPokemonIndex} from "@/lib/pokemon-index";

export type PokemonIndexGeneration = PackedPokemonIndex & {
    slug: string;
    region: string;
    label: string;
};

type PokemonIndexWords = {
    number: string;
    pokemon: string;
    animal: string;
    basis: string;
    basisLabels: Record<PokemonIndexBasis, string>;
    openGeneration: string;
};

type PokemonAnimalIndexProps = {
    generations: PokemonIndexGeneration[];
    /** "/pokemon-animals" */
    basePath: string;
    /** A Pokémon's icon, with "*" where its slug goes: the data file that knows it stays on the server. */
    iconPattern: string;
    words: PokemonIndexWords;
};

const ICON_SIZE = 48;

/** One generation's table. Its icons are decoration, drawn when the table comes near the screen; their room is kept. */
function GenerationTable({generation, iconPattern, basePath, words}: {generation: PokemonIndexGeneration} & Omit<PokemonAnimalIndexProps, "generations">) {
    const rows = useMemo(() => unpackPokemonIndex(generation), [generation]);
    const frame = useRef<HTMLDivElement>(null);
    const [icons, setIcons] = useState(false);

    useEffect(() => {
        if (!frame.current || icons) return undefined;
        const nearby = new IntersectionObserver((entries) => {
            if (entries.some((entry) => entry.isIntersecting)) setIcons(true);
        }, {rootMargin: "1200px 0px"});
        nearby.observe(frame.current);
        return () => nearby.disconnect();
    }, [icons]);

    const icon = (src: string) => icons
        // eslint-disable-next-line @next/next/no-img-element
        ? <img src={src} alt="" width={ICON_SIZE} height={ICON_SIZE} loading="lazy" decoding="async" />
        : null;

    return (
        <div ref={frame} className="overflow-x-auto border border-line-300 bg-surface-900/80">
            <table>
                <thead>
                    <tr>
                        <th scope="col">{words.number}</th>
                        <th scope="col">{words.pokemon}</th>
                        <th scope="col">{words.animal}</th>
                        <th scope="col">{words.basis}</th>
                    </tr>
                </thead>
                <tbody>
                    {rows.map((row) => (
                        <tr key={row.slug}>
                            <td>{`#${String(row.id).padStart(4, "0")}`}</td>
                            <td><a href={`${basePath}/${row.slug}`}>{icon(iconPattern.replace("*", row.slug))}{row.name}</a></td>
                            <td><a href={`/animals/${row.speciesSlug}`}>{icon(getSpeciesArtworkRoute(row.speciesSlug, ICON_SIZE * 2))}{row.animal}</a></td>
                            <td>{words.basisLabels[row.basis]}</td>
                        </tr>
                    ))}
                </tbody>
            </table>
        </div>
    );
}

/**
 * Every Pokémon with its closest animal, a table a generation: the hub's own, light version of
 * pokemon-animal-table.tsx (the generation and Pokémon pages keep that one). The 2,050 links are plain, one
 * handler keeps their clicks inside the app, and the looks are set once, on the wrapper, instead of on every cell.
 */
export default function PokemonAnimalIndex({generations, ...table}: PokemonAnimalIndexProps) {
    const openPlainLink = usePlainLinks();

    return (
        <div
            onClick={openPlainLink}
            className="flex flex-col gap-8 [&_img]:absolute [&_img]:inset-y-0 [&_img]:left-0 [&_img]:my-auto [&_img]:h-12 [&_img]:w-12 [&_img]:object-contain [&_table]:w-full [&_table]:min-w-[48rem] [&_table]:border-collapse [&_table]:text-left [&_tbody]:divide-y [&_tbody]:divide-line-300 [&_tbody]:text-ink-100 [&_td:first-child]:text-ink-300 [&_td:last-child]:text-sm [&_td:last-child]:text-ink-300 [&_td:nth-child(2)_a:hover]:text-primary-100 [&_td:nth-child(2)_a]:font-display [&_td:nth-child(2)_a]:text-xl [&_td:nth-child(2)_a]:font-bold [&_td:nth-child(2)_a]:text-white [&_td:nth-child(3)_a:hover]:text-white [&_td:nth-child(3)_a]:text-primary-100 [&_td:nth-child(3)_img]:rounded-full [&_td:nth-child(3)_img]:bg-surface-800 [&_td]:px-4 [&_td]:py-3 [&_td_a]:relative [&_td_a]:flex [&_td_a]:min-h-12 [&_td_a]:items-center [&_td_a]:pl-[3.75rem] [&_th]:px-4 [&_th]:py-3 [&_th]:font-semibold [&_thead]:bg-surface-800/80 [&_thead]:text-xs [&_thead]:uppercase [&_thead]:tracking-[0.2em] [&_thead]:text-ink-300"
        >
            {generations.map((generation) => (
                <section key={generation.slug} className="flex flex-col gap-4">
                    <div className="flex flex-col md:flex-row md:items-end md:justify-between gap-3">
                        <div>
                            <p className="text-primary-200 text-sm uppercase tracking-[0.2em]">{generation.region}</p>
                            <h3 className="font-display font-bold text-3xl text-white">{generation.label}</h3>
                        </div>
                        <Link href={`${table.basePath}/${generation.slug}`} className="text-primary-200 hover:text-primary-100" underline>
                            {table.words.openGeneration}
                        </Link>
                    </div>
                    <GenerationTable generation={generation} {...table} />
                </section>
            ))}
        </div>
    );
}
