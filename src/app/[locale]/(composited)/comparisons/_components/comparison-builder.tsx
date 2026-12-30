"use client";

import {useRef, useState, type FormEvent} from "react";
import Link from "@/app/[locale]/_components/link";
import {requestComparisonLibrary, warmComparisonLibrary} from "@/app/[locale]/(composited)/comparisons/_components/comparison-library-request";
import {getSpeciesArtworkRoute} from "@/data/species-artwork";
import {closeOnBackdrop} from "@/lib/close-on-backdrop";
import type {ComparisonLibraryFile} from "@/lib/comparison-directory";

export type PairAnimal = {slug: string; name: string; picture: string};
/** Two animals and the page they stand on together. */
export type Pair = {slug: string; animals: [PairAnimal, PairAnimal]};

type ComparisonBuilderProps = {
    /** The pair the page opens with. */
    opening: Pair;
    copy: {
        animalA: string;
        animalB: string;
        change: string;
        close: string;
        searchPlaceholder: string;
        loading: string;
        loadFailed: string;
        noMatches: string;
        /** Contains "{count}": the animals the list does not show yet. */
        more: string;
        random: string;
        compare: string;
    };
};

/** So many animals the list shows before the reader types a name. */
const SHOWN = 60;

type PairBook = {
    pairs: Pair[];
    /** Every animal in a comparison, the best known first, with its pairs: itself first, the other animal second. */
    beside: Map<string, Pair[]>;
};

function readPairs(file: ComparisonLibraryFile): PairBook {
    const animals = file.animals.map(([slug, name]): PairAnimal => ({slug, name, picture: getSpeciesArtworkRoute(slug, 240)}));
    const book: PairBook = {pairs: [], beside: new Map()};
    for (const [slug, a, b] of file.cards) {
        book.pairs.push({slug, animals: [animals[a], animals[b]]});
        for (const [self, other] of [[animals[a], animals[b]], [animals[b], animals[a]]]) {
            const own = book.beside.get(self.slug) ?? [];
            // Two animals can stand on two pages ("tiger vs cheetah", and their speed alone): the first is the one to open.
            if (!own.some((pair) => pair.animals[1] === other)) own.push({slug, animals: [self, other]});
            book.beside.set(self.slug, own);
        }
    }
    return book;
}

/** The names a reader's letters fit, those that begin with them first. */
function matching(animals: PairAnimal[], query: string) {
    const wanted = query.trim().toLowerCase();
    if (!wanted) return animals;
    const found = animals.filter((animal) => animal.name.toLowerCase().includes(wanted));
    return [...found.filter((animal) => animal.name.toLowerCase().startsWith(wanted)), ...found.filter((animal) => !animal.name.toLowerCase().startsWith(wanted))];
}

/**
 * Two animals to choose, and the page they stand on together.
 *
 * It offers only what opens. A pair has a page or it has none, and the website writes no new ones
 * (docs/ops/comparisons-off.md): the first list holds the animals that are in a comparison, the second those the first
 * animal is compared with. The list opens in the browser's own dialog.
 */
export default function ComparisonBuilder({opening, copy}: ComparisonBuilderProps) {
    const [chosen, setChosen] = useState(opening);
    const [book, setBook] = useState<PairBook | null>(null);
    const [failed, setFailed] = useState(false);
    /** Which of the two the open list is for. */
    const [side, setSide] = useState<0 | 1>(0);
    const [query, setQuery] = useState("");
    const sheet = useRef<HTMLDialogElement>(null);
    const field = useRef<HTMLInputElement>(null);

    const load = async () => {
        if (book) return book;
        setFailed(false);
        try {
            const read = readPairs(await requestComparisonLibrary());
            setBook(read);
            return read;
        } catch {
            setFailed(true);
            return null;
        }
    };

    const openList = (next: 0 | 1) => {
        setSide(next);
        setQuery("");
        void load();
        sheet.current?.showModal();
        if (sheet.current) sheet.current.scrollTop = 0;
        // With a finger the keyboard would cover the pictures: there the field waits for a tap.
        if (window.matchMedia("(hover: hover)").matches) field.current?.focus();
    };

    const choose = (animal: PairAnimal) => {
        const pairs = book?.beside.get(side === 0 ? animal.slug : chosen.animals[0].slug) ?? [];
        // A new first animal keeps the second one where the two have a page, and else brings its best-known one.
        const wanted = side === 0 ? chosen.animals[1].slug : animal.slug;
        const next = pairs.find((pair) => pair.animals[1].slug === wanted) ?? pairs[0];
        if (next) setChosen(next);
        sheet.current?.close();
    };

    const surprise = async () => {
        const pairs = (await load())?.pairs;
        if (pairs) setChosen(pairs[Math.floor(Math.random() * pairs.length)]);
    };

    const animals = !book
        ? []
        : side === 0
            ? Array.from(book.beside.values(), (pairs) => pairs[0].animals[0])
            : (book.beside.get(chosen.animals[0].slug) ?? []).map((pair) => pair.animals[1]);
    const found = matching(animals, query);
    const labels = [copy.animalA, copy.animalB] as const;

    return (
        <section onPointerEnter={warmComparisonLibrary} onFocus={warmComparisonLibrary}>
            <div className="grid grid-cols-2 gap-3 sm:gap-4">
                {chosen.animals.map((animal, index) => (
                    <button
                        key={index}
                        type="button"
                        aria-haspopup="dialog"
                        aria-label={`${labels[index]}: ${animal.name}. ${copy.change}`}
                        onClick={() => openList(index as 0 | 1)}
                        className="group min-w-0 text-left"
                    >
                        <span className="box block transition-colors group-hover:bg-white/10">
                            {/* (Drawings from the picture store, already small.) */}
                            {/* eslint-disable-next-line @next/next/no-img-element */}
                            <img src={animal.picture} alt="" width={480} height={480} className="aspect-square w-full object-contain sm:aspect-[3/2]" />
                        </span>
                        <span className="label-sm mt-2 block">{labels[index]}</span>
                        <span className="mt-0.5 flex items-start justify-between gap-2 text-[1.0625rem] font-semibold leading-6 text-white">
                            {animal.name}
                            <svg viewBox="0 0 20 20" aria-hidden="true" className="mt-1.5 h-3.5 w-3.5 shrink-0 text-ink-300" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round"><path d="m4 7 6 6 6-6" /></svg>
                        </span>
                    </button>
                ))}
            </div>

            <div className="mt-5 flex flex-wrap gap-3 [&>*]:grow">
                <Link href={`/comparisons/${chosen.slug}`} className="btn btn-main">{copy.compare}</Link>
                <button type="button" onClick={surprise} className="btn btn-second">{copy.random}</button>
            </div>
            {failed ? <p role="alert" className="mt-3 font-semibold text-ink-100">{copy.loadFailed}</p> : null}

            <dialog
                ref={sheet}
                closedby="any"
                aria-label={labels[side]}
                onClick={closeOnBackdrop}
                className="sheet sheet-foot"
            >
                <div className="sticky top-0 z-10 bg-canvas-950 px-4 pb-3 pt-4 md:px-6">
                    {/* (The close button is first for the keyboard and last to the eye.) */}
                    <div className="flex flex-row-reverse items-center justify-between gap-4">
                        <button type="button" onClick={() => sheet.current?.close()} aria-label={copy.close} className="btn-icon">
                            <svg aria-hidden="true" viewBox="0 0 20 20" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round"><path d="m5 5 10 10M15 5 5 15" /></svg>
                        </button>
                        <h2 className="part-title-sm">{labels[side]}</h2>
                    </div>
                    <form
                        role="search"
                        onSubmit={(event: FormEvent<HTMLFormElement>) => {
                            event.preventDefault();
                            if (found[0]) choose(found[0]);
                        }}
                        className="mt-3"
                    >
                        <input
                            ref={field}
                            type="search"
                            value={query}
                            onChange={(event) => setQuery(event.target.value)}
                            placeholder={copy.searchPlaceholder}
                            aria-label={copy.searchPlaceholder}
                            autoComplete="off"
                            enterKeyHint="done"
                            className="field"
                        />
                    </form>
                </div>

                <div className="px-4 pb-8 pt-1 md:px-6">
                    {found.length ? (
                        <ul className="tiles tiles-small">
                            {found.slice(0, SHOWN).map((animal) => (
                                <li key={animal.slug}>
                                    <button type="button" onClick={() => choose(animal)} className="w-full min-w-0 text-left">
                                        {/* eslint-disable-next-line @next/next/no-img-element */}
                                        <img src={animal.picture} alt="" loading="lazy" decoding="async" />
                                        <span className="mt-1.5 block break-words text-sm font-semibold leading-[1.125rem] text-ink-100">{animal.name}</span>
                                    </button>
                                </li>
                            ))}
                        </ul>
                    ) : (
                        <p role="status" className="py-6 text-ink-200">{book ? copy.noMatches : failed ? copy.loadFailed : copy.loading}</p>
                    )}
                    {found.length > SHOWN ? <p className="mt-6 text-ink-300">{copy.more.replace("{count}", (found.length - SHOWN).toLocaleString())}</p> : null}
                </div>
            </dialog>
        </section>
    );
}
