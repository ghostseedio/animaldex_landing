"use client";

import {useDeferredValue, useEffect, useMemo, useState} from "react";
import {usePlainLinks} from "@/app/[locale]/(composited)/locations/_components/use-plain-links";
import {unpackNames} from "@/lib/compact-names";

type LessonIndexListProps = {
    /** The animals A to Z, packed (src/lib/compact-names.ts). */
    animals: string;
    /** Their lesson titles in the same order, with "|" between them. */
    lessons: string;
    /** The page's own address, for the search box without JavaScript. */
    path: string;
    words: {
        searchLabel: string;
        searchPlaceholder: string;
        searchButton: string;
        letters: string;
        /** "{count} lessons match" */
        found: string;
        /** "No lessons match “{query}”." */
        none: string;
    };
};

type Line = {slug: string; animal: string; lesson: string; letter: string; search: string};

/** "Galápagos" is found by "galapagos". */
function plainText(value: string) {
    return value.normalize("NFD").replace(/[\u0300-\u036f’']/g, "").toLowerCase();
}

function readLines(animals: string, lessons: string): Line[] {
    const titles = lessons.split("|");
    return unpackNames(animals).map(([slug, animal], position) => {
        const lesson = titles[position];
        const initial = plainText(animal).charAt(0).toUpperCase();
        return {slug, animal, lesson, letter: /[A-Z]/.test(initial) ? initial : "#", search: plainText(`${animal} ${lesson}`)};
    });
}

/**
 * Every lesson as one line: the animal, linked, and what its lesson is called. The search box is an ordinary form: with
 * ?q= in the address the browser hides the lines without that text, and without JavaScript the whole list stands.
 */
export default function LessonIndexList({animals, lessons, path, words}: LessonIndexListProps) {
    const openPlainLink = usePlainLinks();
    const lines = useMemo(() => readLines(animals, lessons), [animals, lessons]);
    const [query, setQuery] = useState("");
    const sought = plainText(useDeferredValue(query)).trim();

    // The page is one file for every reader, so the address is read here.
    useEffect(() => {
        setQuery(new URLSearchParams(window.location.search).get("q")?.trim() ?? "");
    }, []);

    const shown = useMemo(() => sought ? lines.filter((line) => line.search.includes(sought)) : lines, [lines, sought]);
    const letters = useMemo(() => {
        const byLetter = new Map<string, Line[]>();
        for (const line of shown) {
            const sameLetter = byLetter.get(line.letter);
            if (sameLetter) sameLetter.push(line);
            else byLetter.set(line.letter, [line]);
        }
        return Array.from(byLetter);
    }, [shown]);

    return (
        <div className="mt-8">
            <form
                role="search"
                action={path}
                method="get"
                className="flex max-w-[46rem] gap-2"
                onSubmit={(event) => {
                    event.preventDefault();
                    window.history.replaceState(window.history.state, "", query.trim() ? `${path}?q=${encodeURIComponent(query.trim())}` : path);
                }}
            >
                <input
                    name="q"
                    type="search"
                    value={query}
                    onChange={(event) => setQuery(event.target.value)}
                    aria-label={words.searchLabel}
                    placeholder={words.searchPlaceholder}
                    className="h-12 min-w-0 flex-1 border border-line-300 bg-surface-900 px-4 text-base text-white outline-none placeholder:text-ink-400 focus:border-primary-400"
                />
                <button type="submit" className="h-12 bg-primary-400 px-5 text-sm font-bold text-canvas-950 transition-colors hover:bg-primary-300">{words.searchButton}</button>
            </form>
            <p aria-live="polite" className="mt-3 min-h-6 text-sm text-ink-300">
                {!sought ? "" : shown.length
                    ? words.found.replace("{count}", String(shown.length))
                    : words.none.replace("{query}", query.trim())}
            </p>
            {sought ? null : (
                <nav aria-label={words.letters} className="mt-3 flex flex-wrap gap-1.5 [&_a:hover]:border-primary-400 [&_a:hover]:text-white [&_a]:min-w-9 [&_a]:border [&_a]:border-line-300 [&_a]:bg-surface-900 [&_a]:px-2 [&_a]:py-1.5 [&_a]:text-center [&_a]:text-sm [&_a]:font-semibold [&_a]:text-ink-200">
                    {letters.map(([letter]) => <a key={letter} href={`#${letter}`}>{letter}</a>)}
                </nav>
            )}
            <div
                onClick={openPlainLink}
                className="mt-8 flex flex-col gap-10 [&_a:hover]:text-primary-100 [&_a]:font-semibold [&_a]:text-ink-100 [&_h2]:font-display [&_h2]:text-2xl [&_h2]:font-bold [&_h2]:text-primary-200 [&_li]:break-inside-avoid [&_li]:py-1 [&_section]:scroll-mt-28 [&_section]:border-t [&_section]:border-line-300 [&_section]:pt-6 [&_ul]:mt-2 [&_ul]:gap-x-6 [&_ul]:text-sm [&_ul]:text-ink-300 sm:[&_ul]:columns-2 lg:[&_ul]:columns-3 xl:[&_ul]:columns-4"
            >
                {letters.map(([letter, found]) => (
                    <section key={letter} id={letter}>
                        <h2>{letter}</h2>
                        <ul>
                            {found.map((line) => <li key={line.slug}><a href={`/animal-powers/${line.slug}`}>{line.animal}</a>{`: ${line.lesson}`}</li>)}
                        </ul>
                    </section>
                ))}
            </div>
        </div>
    );
}
