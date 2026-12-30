"use client";

import {useDeferredValue, useMemo} from "react";
import {useKept} from "@/app/[locale]/(composited)/_components/use-kept";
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

/** One line each: the whole line opens the lesson. */
function Lines({id, lines}: {id?: string; lines: Line[]}) {
    return (
        <ul id={id}>
            {lines.map((line) => <li key={line.slug}><a href={`/animal-powers/${line.slug}`}>{line.animal}</a>{`: ${line.lesson}`}</li>)}
        </ul>
    );
}

/**
 * Every lesson as one line: the animal, linked, and what its lesson is called. A letter opens and shuts as the browser's
 * own fold-out; its lines are in the page either way. The search box is an ordinary form: with ?q= in the address the
 * browser shows the lines with that text instead, and without JavaScript the whole list stands.
 */
export default function LessonIndexList({animals, lessons, path, words}: LessonIndexListProps) {
    const openPlainLink = usePlainLinks();
    const lines = useMemo(() => readLines(animals, lessons), [animals, lessons]);
    const [query, setQuery] = useKept("q");
    const sought = plainText(useDeferredValue(query)).trim();

    const shown = useMemo(() => sought ? lines.filter((line) => line.search.includes(sought)) : lines, [lines, sought]);
    const letters = useMemo(() => {
        const byLetter = new Map<string, Line[]>();
        for (const line of lines) {
            const sameLetter = byLetter.get(line.letter);
            if (sameLetter) sameLetter.push(line);
            else byLetter.set(line.letter, [line]);
        }
        return Array.from(byLetter);
    }, [lines]);

    return (
        <div>
            <form
                role="search"
                action={path}
                method="get"
                toolname="search_animal_lessons"
                tooldescription="Search every animal lesson on AnimalDex by animal or by lesson"
                className="flex max-w-3xl gap-2"
                onSubmit={(event) => event.preventDefault()}
            >
                <input
                    name="q"
                    type="search"
                    value={query}
                    onChange={(event) => setQuery(event.target.value)}
                    aria-label={words.searchLabel}
                    placeholder={words.searchPlaceholder}
                    toolparamdescription="An animal or a lesson, such as wolf or patience"
                    className="field min-w-0 flex-1"
                />
                <button type="submit" className="btn btn-main">{words.searchButton}</button>
            </form>
            <p aria-live="polite" className="mt-3 min-h-6 text-[0.9375rem] leading-6 text-ink-300">
                {!sought ? "" : shown.length
                    ? words.found.replace("{count}", String(shown.length))
                    : words.none.replace("{query}", query.trim())}
            </p>
            <section
                aria-label={words.letters}
                onClick={openPlainLink}
                className="mt-3 [&_a:hover]:underline [&_a]:font-semibold [&_a]:text-white [&_a]:after:absolute [&_a]:after:inset-0 [&_li]:relative [&_li]:break-inside-avoid [&_li]:py-1.5 [&_ul]:!max-w-none [&_ul]:gap-x-8 [&_ul]:text-base [&_ul]:leading-6 [&_ul]:text-ink-300 sm:[&_ul]:columns-2 lg:[&_ul]:columns-3 xl:[&_ul]:columns-4"
            >
                {sought ? <Lines lines={shown} /> : (
                    <div className="border-t border-white/10">
                        {letters.map(([letter, found]) => (
                            <details key={letter} className="fold">
                                <summary><h2>{letter}</h2><span className="mr-auto font-normal text-ink-300">{found.length}</span></summary>
                                <Lines id={letter} lines={found} />
                            </details>
                        ))}
                    </div>
                )}
            </section>
        </div>
    );
}
