"use client";

import {type ReactNode, useEffect, useState} from "react";
import {useKept} from "@/app/[locale]/(composited)/_components/use-kept";
import type {AnimalHybridCard} from "@/data/animal-hybrid-cards";
import HybridCardList from "@/app/[locale]/(composited)/animal-hybrids/hybrid-card-list";
import {fillHybrids, type PageHybridsWords} from "@/lib/page-hybrids-words";

type Found = {total: number; cards: AnimalHybridCard[]};

/** What was found in this visit. Back shows it at once, so that the page is as long as it was and the reader lands where they were. */
const foundBefore = new Map<string, Found>();

/**
 * The lab's list. The server renders one page of cards (src/data/hub-pagination.ts:
 * /animal-hybrids, then /animal-hybrids/page/<n>) with real page links, so the
 * page stays small and every card is crawlable. Typing two or more letters
 * searches every hybrid and fusion through /api/animal-hybrids/search.
 */
export default function AnimalHybridGrid({
    cards,
    total,
    rangeStart,
    pagination,
    id,
    title,
    words
}: {
    /** This page's cards. */
    cards: AnimalHybridCard[];
    /** Every card in the lab. */
    total: number;
    /** 1-based position of this page's first card. */
    rangeStart: number;
    /** The page links, shown when not searching. */
    pagination: ReactNode;
    id: string;
    /** The list's title and what is said under it. */
    title: ReactNode;
    words: PageHybridsWords;
}) {
    const [query, setQuery] = useKept("q");
    const [latest, setLatest] = useState<Found | null>(null);
    const needle = query.trim();
    const searching = needle.length >= 2;
    // Until the answer to a new word is there, the list before it stays.
    const results = searching ? foundBefore.get(needle) ?? latest : null;

    useEffect(() => {
        const known = foundBefore.get(needle);
        if (!searching || known) {
            setLatest(known ?? null);
            return undefined;
        }
        const controller = new AbortController();
        const timer = window.setTimeout(() => {
            fetch(`/api/animal-hybrids/search?q=${encodeURIComponent(needle)}`, {signal: controller.signal})
                .then((response) => response.json())
                .then((data: {total?: number; cards?: AnimalHybridCard[]}) => {
                    const found = {total: data.total ?? 0, cards: data.cards ?? []};
                    foundBefore.set(needle, found);
                    setLatest(found);
                })
                .catch(() => undefined);
        }, 200);
        return () => {
            controller.abort();
            window.clearTimeout(timer);
        };
    }, [needle, searching]);

    const visible = searching ? (results?.cards ?? []) : cards;
    const status = searching
        ? results === null
            ? words.gridSearching
            : results.total === 0
                ? words.gridNoMatch
                : results.total > results.cards.length
                    ? fillHybrids(words.gridFirstMatches, {shown: results.cards.length, total: results.total})
                    : fillHybrids(results.total === 1 ? words.gridMatchOne : words.gridMatchOther, {count: results.total})
        : fillHybrids(words.gridShowing, {from: rangeStart, to: rangeStart + cards.length - 1, total});

    return (
        <section id={id} className="scroll-mt-24" aria-label={words.gridAria}>
            {title}
            <form
                role="search"
                toolname="search_animal_hybrids"
                tooldescription="Find an imagined animal hybrid, or a fusion of two animals, by an animal's name or its own"
                onSubmit={(event) => event.preventDefault()}
                className="mt-5 max-w-xl"
            >
                <input
                    type="search"
                    name="q"
                    value={query}
                    onChange={(event) => setQuery(event.target.value)}
                    placeholder={words.gridSearchPlaceholder}
                    aria-label={words.gridSearchLabel}
                    toolparamdescription="An animal, such as lion, or the name of a hybrid or fusion"
                    className="field"
                />
            </form>
            <p className="label mt-3" aria-live="polite">{status}</p>

            <HybridCardList cards={visible} words={words} long="wide" animalLinks />

            {searching ? null : pagination}
        </section>
    );
}
