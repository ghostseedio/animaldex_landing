"use client";

import {useEffect, useMemo, useRef, useState} from "react";
import {usePlainLinks} from "@/app/[locale]/(composited)/locations/_components/use-plain-links";
import {getSpeciesArtworkRoute} from "@/data/species-artwork";
import {type PackedPokemonIndex, type PokemonIndexBasis, type PokemonIndexRow, unpackPokemonIndex} from "@/lib/pokemon-index";

export type PokemonTableProps = {
    /** "/pokemon-animals" */
    basePath: string;
    /** A Pokémon's icon, with "*" where its slug goes: the data file that knows it stays on the server. */
    iconPattern: string;
    words: {
        number: string;
        pokemon: string;
        animal: string;
        basis: string;
        basisLabels: Record<PokemonIndexBasis, string>;
    };
};

const ICON_SIZE = 48;

/** The looks of up to 1,025 lines, said once on the block around them. A line's whole cell opens its link. */
export const POKEMON_TABLE_LOOK = [
    "[&_table]:w-full [&_table]:max-w-3xl [&_table]:table-fixed [&_table]:text-left [&_tr]:border-b [&_tr]:border-white/10",
    "[&_th]:pb-2 [&_th]:pl-12 [&_th]:pr-1 [&_th]:align-bottom [&_th]:text-[0.9375rem] [&_th]:font-semibold [&_th]:leading-5 [&_th]:text-ink-200 md:[&_th]:pl-14",
    "[&_td]:relative [&_td]:h-16 [&_td]:py-2 [&_td]:pl-12 [&_td]:pr-1 [&_td]:leading-5 md:[&_td]:pl-14 [&_td]:[overflow-wrap:anywhere]",
    "[&_td_a]:font-semibold [&_td_a]:text-white [&_td_a]:after:absolute [&_td_a]:after:inset-0 [&_td_a:hover]:underline",
    "[&_td_img]:absolute [&_td_img]:inset-y-0 [&_td_img]:left-0 [&_td_img]:my-auto [&_td_img]:h-10 [&_td_img]:w-10 [&_td_img]:object-contain md:[&_td_img]:h-12 md:[&_td_img]:w-12",
    "[&_small]:block [&_small]:text-[0.8125rem] [&_small]:font-normal [&_small]:text-ink-300",
    // Small phones: a little less picture, so that "Charmander" and "Hippopotamus" stay in one piece.
    "[@media(max-width:374px)]:[&_td]:pl-10 [@media(max-width:374px)]:[&_td]:text-[0.9375rem] [@media(max-width:374px)]:[&_td_img]:h-9 [@media(max-width:374px)]:[&_td_img]:w-9 [@media(max-width:374px)]:[&_th]:pl-10"
].join(" ");

/** Its icons are decoration, drawn when the table comes near the screen; their room is kept. */
export function PokemonTable({rows, basePath, iconPattern, words}: {rows: PokemonIndexRow[]} & PokemonTableProps) {
    const table = useRef<HTMLTableElement>(null);
    const [icons, setIcons] = useState(false);

    useEffect(() => {
        if (!table.current || icons) return undefined;
        const nearby = new IntersectionObserver((entries) => {
            if (entries.some((entry) => entry.isIntersecting)) setIcons(true);
        }, {rootMargin: "1200px 0px"});
        nearby.observe(table.current);
        return () => nearby.disconnect();
    }, [icons]);

    const icon = (src: string) => icons
        // eslint-disable-next-line @next/next/no-img-element
        ? <img src={src} alt="" width={ICON_SIZE} height={ICON_SIZE} loading="lazy" decoding="async" />
        : null;

    return (
        <table ref={table}>
            <thead>
                <tr>
                    <th scope="col">{words.pokemon} <small>{words.number}</small></th>
                    <th scope="col">{words.animal} <small>{words.basis}</small></th>
                </tr>
            </thead>
            <tbody>
                {rows.map((row) => (
                    <tr key={row.slug}>
                        <td><a href={`${basePath}/${row.slug}`}>{icon(iconPattern.replace("*", row.slug))}{row.name}</a> <small>{`#${String(row.id).padStart(4, "0")}`}</small></td>
                        <td><a href={`/animals/${row.pageSlug}`}>{icon(getSpeciesArtworkRoute(row.speciesSlug, ICON_SIZE * 2))}{row.animal}</a> <small>{words.basisLabels[row.basis]}</small></td>
                    </tr>
                ))}
            </tbody>
        </table>
    );
}

/** One generation on its own page. */
export default function PokemonGenerationTable({generation, ...table}: {generation: PackedPokemonIndex} & PokemonTableProps) {
    const openPlainLink = usePlainLinks();
    const rows = useMemo(() => unpackPokemonIndex(generation), [generation]);

    return <div onClick={openPlainLink} className={POKEMON_TABLE_LOOK}><PokemonTable rows={rows} {...table} /></div>;
}
