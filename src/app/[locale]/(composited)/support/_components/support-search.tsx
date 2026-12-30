"use client";

import Link from "@/app/[locale]/_components/link";
import {useCallback, useEffect, useId, useState} from "react";

type SearchHit = {
    id: string;
    title: string;
    categoryTitle: string;
    snippet: string;
    href: string;
};

type SupportSearchProps = {
    locale: string;
    placeholder: string;
    emptyTitle: string;
    emptyBody: string;
    talkToSupportLabel: string;
    talkToSupportHref: string;
    searchingLabel?: string;
};

export default function SupportSearch({
    locale,
    placeholder,
    emptyTitle,
    emptyBody,
    talkToSupportLabel,
    talkToSupportHref,
    searchingLabel = "Searching"
}: SupportSearchProps) {
    const listboxId = useId();
    const [query, setQuery] = useState("");
    const [results, setResults] = useState<SearchHit[]>([]);
    const [loading, setLoading] = useState(false);
    const [activeIndex, setActiveIndex] = useState(-1);
    const [hasSearched, setHasSearched] = useState(false);

    const search = useCallback(async (value: string) => {
        const trimmed = value.trim();
        if (!trimmed) {
            setResults([]);
            setHasSearched(false);
            setActiveIndex(-1);
            return;
        }

        setLoading(true);
        setHasSearched(true);

        try {
            const params = new URLSearchParams({q: trimmed, locale, limit: "8"});
            const response = await fetch(`/api/support/search?${params.toString()}`);
            const payload = await response.json() as {results?: SearchHit[]};
            setResults(payload.results ?? []);
            setActiveIndex(payload.results?.length ? 0 : -1);
        } catch {
            setResults([]);
            setActiveIndex(-1);
        } finally {
            setLoading(false);
        }
    }, [locale]);

    useEffect(() => {
        const handle = window.setTimeout(() => {
            void search(query);
        }, 180);

        return () => window.clearTimeout(handle);
    }, [query, search]);

    function onKeyDown(event: React.KeyboardEvent<HTMLInputElement>) {
        if (!results.length) return;

        if (event.key === "ArrowDown") {
            event.preventDefault();
            setActiveIndex((current) => (current + 1) % results.length);
        } else if (event.key === "ArrowUp") {
            event.preventDefault();
            setActiveIndex((current) => (current <= 0 ? results.length - 1 : current - 1));
        } else if (event.key === "Enter" && activeIndex >= 0) {
            event.preventDefault();
            const hit = results[activeIndex];
            if (hit) window.location.href = hit.href;
        } else if (event.key === "Escape") {
            setQuery("");
            setResults([]);
            setHasSearched(false);
            setActiveIndex(-1);
        }
    }

    return (
        // (`dialog`: sent before the script is there it goes nowhere, and no question lands in the address.)
        <form
            method="dialog"
            role="search"
            toolname="search_animaldex_help"
            tooldescription="Search AnimalDex's help articles by question or topic"
            onSubmit={(event) => event.preventDefault()}
        >
            <label htmlFor={`${listboxId}-input`} className="sr-only">
                {placeholder}
            </label>
            <div className="field flex items-center gap-3 py-0">
                <input
                    id={`${listboxId}-input`}
                    name="q"
                    type="search"
                    value={query}
                    onChange={(event) => setQuery(event.target.value)}
                    onKeyDown={onKeyDown}
                    placeholder={placeholder}
                    role="combobox"
                    aria-expanded={results.length > 0}
                    aria-controls={`${listboxId}-listbox`}
                    aria-activedescendant={activeIndex >= 0 ? `${listboxId}-option-${activeIndex}` : undefined}
                    autoComplete="off"
                    enterKeyHint="search"
                    toolparamdescription="What help is needed with, such as credits or signing in"
                    className="min-w-0 flex-1 bg-transparent py-3 outline-none placeholder:text-ink-400"
                />
                {loading ? <span className="label-sm">{searchingLabel}</span> : null}
            </div>

            {hasSearched && results.length ? (
                <div id={`${listboxId}-listbox`} role="listbox" aria-label={placeholder} className="rows mt-2">
                    {results.map((hit, index) => (
                        <Link
                            key={hit.id}
                            id={`${listboxId}-option-${index}`}
                            href={hit.href}
                            role="option"
                            aria-selected={index === activeIndex}
                            className={`block px-3 py-3 transition-colors ${index === activeIndex ? "bg-white/[0.08]" : "hover:bg-white/[0.04]"}`}
                        >
                            <p className="text-[1.0625rem] font-semibold leading-[1.375rem] text-white">{hit.title}</p>
                            <p className="mt-1 text-[0.9375rem] leading-[1.375rem] text-ink-300">{hit.snippet}</p>
                            <p className="label-sm mt-1">{hit.categoryTitle}</p>
                        </Link>
                    ))}
                </div>
            ) : null}
            {hasSearched && !loading && !results.length ? (
                <div className="box mt-2">
                    <p className="font-semibold text-white">{emptyTitle}</p>
                    <p className="mt-1 text-[0.9375rem] leading-6 text-ink-300">{emptyBody}</p>
                    <Link href={talkToSupportHref} className="btn btn-second btn-sm mt-3">{talkToSupportLabel}</Link>
                </div>
            ) : null}
        </form>
    );
}
