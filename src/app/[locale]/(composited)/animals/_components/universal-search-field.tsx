"use client";

import {useCallback, useEffect, useMemo, useRef, useState} from "react";
import {useRouter} from "next/navigation";
import {unpackNames} from "@/lib/compact-names";
import {
    buildLocalSuggestions,
    normalizeSuggestionQuery,
    type LocalSuggestion
} from "@/lib/universal-search-suggestions";

export type UniversalSearchFieldCopy = {
    placeholder: string;
    searchLabel: string;
    voiceLabel: string;
    voiceListening: string;
    recentTitle: string;
    clearAll: string;
    seeMore: string;
    /** Only with `trySearching`. */
    trySearchingTitle?: string;
    /** "Most talked-to" (Speak to [Animal]), and "{count} people" beside each. */
    mostTalkedToTitle: string;
    peopleBadge: string;
    suggestionsTitle: string;
    submit: string;
    filterDirectory: string;
};

type UniversalSearchFieldProps = {
    basePath: string;
    locale: string;
    initialQuery?: string;
    /** The animals suggested while typing, before the search answers: packed names (src/lib/compact-names.ts). */
    catalogNames: string;
    /** The animals page's own fixed list; the search page has none. */
    trySearching?: string[];
    /** The animals the most people have talked to; a click searches for one. */
    mostTalkedTo?: Array<{name: string; people: number}>;
    copy: UniversalSearchFieldCopy;
    autoFocus?: boolean;
    /** Keeps the directory's in-page name filter reachable from the same field. */
    directoryFilterPath?: string;
};

const RECENT_STORAGE_KEY = "animaldex.catalog.recent_searches.v1";
const MAX_RECENT = 20;
const COLLAPSED_RECENT_LIMIT = 4;
const SUGGEST_DEBOUNCE_MS = 220;

function loadRecent(): string[] {
    try {
        const raw = window.localStorage.getItem(RECENT_STORAGE_KEY);
        const parsed = raw ? (JSON.parse(raw) as unknown) : [];
        if (!Array.isArray(parsed)) return [];
        return parsed.map((item) => String(item).trim()).filter(Boolean).slice(0, MAX_RECENT);
    } catch {
        return [];
    }
}

type SpeechRecognitionLike = {
    lang: string;
    continuous: boolean;
    interimResults: boolean;
    start: () => void;
    stop: () => void;
    onresult: ((event: {results: ArrayLike<ArrayLike<{transcript: string}>>}) => void) | null;
    onerror: (() => void) | null;
    onend: (() => void) | null;
};

/** "8", "1,240", "12K": a count that reads at a glance. */
function formatPeople(count: number, locale: string): string {
    try {
        return new Intl.NumberFormat(locale, count >= 10_000 ? {notation: "compact", maximumFractionDigits: 1} : {}).format(count);
    } catch {
        return String(count);
    }
}

function getSpeechRecognition(): (new () => SpeechRecognitionLike) | null {
    if (typeof window === "undefined") return null;
    const candidate = window as unknown as {
        SpeechRecognition?: new () => SpeechRecognitionLike;
        webkitSpeechRecognition?: new () => SpeechRecognitionLike;
    };
    return candidate.SpeechRecognition ?? candidate.webkitSpeechRecognition ?? null;
}

export default function UniversalSearchField({
    basePath,
    locale,
    initialQuery = "",
    catalogNames,
    trySearching = [],
    mostTalkedTo = [],
    copy,
    autoFocus = false,
    directoryFilterPath
}: UniversalSearchFieldProps) {
    const router = useRouter();
    const [query, setQuery] = useState(initialQuery);
    const [focused, setFocused] = useState(false);
    const [recent, setRecent] = useState<string[]>([]);
    const [showAllRecent, setShowAllRecent] = useState(false);
    const [remote, setRemote] = useState<LocalSuggestion[]>([]);
    const [activeIndex, setActiveIndex] = useState(-1);
    const [listening, setListening] = useState(false);
    const [voiceSupported, setVoiceSupported] = useState(false);
    const containerRef = useRef<HTMLDivElement | null>(null);
    const inputRef = useRef<HTMLInputElement | null>(null);
    const recognitionRef = useRef<SpeechRecognitionLike | null>(null);

    useEffect(() => {
        setRecent(loadRecent());
        setVoiceSupported(Boolean(getSpeechRecognition()));
    }, []);

    useEffect(() => {
        const onPointerDown = (event: MouseEvent) => {
            if (!containerRef.current?.contains(event.target as Node)) setFocused(false);
        };
        document.addEventListener("mousedown", onPointerDown);
        return () => document.removeEventListener("mousedown", onPointerDown);
    }, []);

    const catalogEntries = useMemo(() => unpackNames(catalogNames).map(([slug, name]) => ({slug, name})), [catalogNames]);

    // Local suggestions paint immediately; the remote ones arrive behind them.
    const localSuggestions = useMemo(
        () => buildLocalSuggestions(query, catalogEntries),
        [catalogEntries, query]
    );

    // A late answer still counts while the user has only typed further: its rows stay
    // while they contain what is typed, so the list keeps up with typing instead of
    // waiting for the answer to the latest keystroke. One for a shorter prefix never
    // replaces one for a longer prefix, and an empty one changes nothing.
    const latestQueryRef = useRef(query);
    const remoteQueryRef = useRef("");
    useEffect(() => {
        latestQueryRef.current = query;
    }, [query]);

    useEffect(() => {
        const trimmed = query.trim();
        if (trimmed.length < 2) {
            setRemote([]);
            remoteQueryRef.current = "";
            return;
        }

        const timer = window.setTimeout(async () => {
            try {
                const response = await fetch(
                    `/api/animals/search/suggest?q=${encodeURIComponent(trimmed)}&locale=${encodeURIComponent(locale)}`
                );
                if (!response.ok) return;
                const payload = (await response.json()) as {
                    suggestions?: Array<{query: string; subtitle: string}>;
                };
                const rows = payload.suggestions ?? [];
                const current = normalizeSuggestionQuery(latestQueryRef.current);
                const snapshot = normalizeSuggestionQuery(trimmed);
                const applied = normalizeSuggestionQuery(remoteQueryRef.current);
                if (!rows.length || !current.startsWith(snapshot)) return;
                if (applied.length > snapshot.length && current.startsWith(applied)) return;
                remoteQueryRef.current = trimmed;
                setRemote(
                    rows.map((item, index) => ({
                        id: `remote:${index}:${item.query}`,
                        title: item.query,
                        subtitle: item.subtitle || "Suggested"
                    }))
                );
            } catch {
                // Offline: local suggestions still stand.
            }
        }, SUGGEST_DEBOUNCE_MS);

        return () => window.clearTimeout(timer);
    }, [locale, query]);

    const suggestions = useMemo(() => {
        const current = normalizeSuggestionQuery(query);
        const matchingRemote = remote.filter((item) =>
            normalizeSuggestionQuery(item.title).includes(current)
        );
        const merged: LocalSuggestion[] = [];
        const seen = new Set<string>();
        for (const item of [...localSuggestions, ...matchingRemote]) {
            const key = normalizeSuggestionQuery(item.title);
            if (!key || seen.has(key)) continue;
            seen.add(key);
            merged.push(item);
        }
        return merged.slice(0, 18);
    }, [localSuggestions, query, remote]);

    const rememberQuery = useCallback((value: string) => {
        const trimmed = value.trim();
        if (!trimmed) return;
        const normalized = normalizeSuggestionQuery(trimmed);
        const next = [trimmed, ...recent.filter((item) => normalizeSuggestionQuery(item) !== normalized)]
            .slice(0, MAX_RECENT);
        setRecent(next);
        try {
            window.localStorage.setItem(RECENT_STORAGE_KEY, JSON.stringify(next));
        } catch {
            // Private mode: recents just don't persist.
        }
    }, [recent]);

    const submit = useCallback((value: string) => {
        const trimmed = value.trim();
        if (!trimmed) {
            inputRef.current?.focus();
            return;
        }
        rememberQuery(trimmed);
        setFocused(false);
        setActiveIndex(-1);
        router.push(`${basePath}/search?q=${encodeURIComponent(trimmed)}`);
    }, [basePath, rememberQuery, router]);

    const clearRecent = useCallback(() => {
        setRecent([]);
        setShowAllRecent(false);
        try {
            window.localStorage.removeItem(RECENT_STORAGE_KEY);
        } catch {
            // No-op.
        }
    }, []);

    const toggleVoice = useCallback(() => {
        const Recognition = getSpeechRecognition();
        if (!Recognition) return;

        if (listening) {
            recognitionRef.current?.stop();
            setListening(false);
            return;
        }

        const recognition = new Recognition();
        recognitionRef.current = recognition;
        recognition.lang = locale === "id" ? "id-ID" : "en-US";
        recognition.continuous = false;
        recognition.interimResults = false;
        recognition.onresult = (event) => {
            const transcript = event.results?.[0]?.[0]?.transcript?.trim();
            if (transcript) {
                setQuery(transcript);
                submit(transcript);
            }
        };
        recognition.onerror = () => setListening(false);
        recognition.onend = () => setListening(false);
        recognition.start();
        setListening(true);
    }, [listening, locale, submit]);

    const visibleRecent = showAllRecent ? recent : recent.slice(0, COLLAPSED_RECENT_LIMIT);
    const showDiscovery = !query.trim();
    const filterQuery = directoryFilterPath && query.trim() ? query.trim() : null;
    const showPanel = focused && Boolean(suggestions.length || filterQuery || (showDiscovery && (recent.length || trySearching.length || mostTalkedTo.length)));

    return (
        <div ref={containerRef} className="relative">
            {/* It works as an ordinary form too: whoever reads the page without its script, a program included, gets the results. */}
            <form
                role="search"
                action={`${basePath}/search`}
                method="get"
                toolname="search_animals"
                tooldescription="Search AnimalDex for an animal, a trait, a place or two animals side by side. Opens the page with the results."
                onSubmit={(event) => {
                    event.preventDefault();
                    submit(query);
                }}
                className="field flex items-center gap-1 py-0 pr-1.5"
            >
                <input
                    ref={inputRef}
                    type="search"
                    name="q"
                    value={query}
                    autoFocus={autoFocus}
                    autoComplete="off"
                    enterKeyHint="search"
                    onChange={(event) => {
                        setQuery(event.target.value);
                        setActiveIndex(-1);
                    }}
                    onFocus={() => setFocused(true)}
                    onKeyDown={(event) => {
                        if (event.key === "Escape") {
                            setFocused(false);
                        } else if (event.key === "ArrowDown") {
                            event.preventDefault();
                            setFocused(true);
                            setActiveIndex((index) => Math.min(index + 1, suggestions.length - 1));
                        } else if (event.key === "ArrowUp") {
                            event.preventDefault();
                            setActiveIndex((index) => Math.max(index - 1, -1));
                        } else if (event.key === "Enter" && activeIndex >= 0) {
                            event.preventDefault();
                            submit(suggestions[activeIndex].title);
                        }
                    }}
                    placeholder={copy.placeholder}
                    aria-label={copy.searchLabel}
                    toolparamdescription="What to look for, for example: tiger, fastest birds, animals in Bali, lion vs tiger"
                    className="h-[3.125rem] min-w-0 flex-1 truncate border-0 bg-transparent p-0 text-base text-white shadow-none outline-none placeholder:text-ink-400 focus:ring-0"
                />
                {voiceSupported ? (
                    <button
                        type="button"
                        onClick={toggleVoice}
                        aria-label={listening ? copy.voiceListening : copy.voiceLabel}
                        aria-pressed={listening}
                        className={`btn-icon ${listening ? "animate-pulse !bg-[#A7F432] !text-[#07100B]" : "bg-transparent"}`}
                    >
                        <svg viewBox="0 0 24 24" className="h-5 w-5" fill="currentColor" aria-hidden="true">
                            <path d="M12 14a3 3 0 0 0 3-3V6a3 3 0 1 0-6 0v5a3 3 0 0 0 3 3Z" />
                            <path d="M18 11a1 1 0 1 0-2 0 4 4 0 0 1-8 0 1 1 0 1 0-2 0 6 6 0 0 0 5 5.91V19H9a1 1 0 1 0 0 2h6a1 1 0 1 0 0-2h-2v-2.09A6 6 0 0 0 18 11Z" />
                        </svg>
                    </button>
                ) : null}
                <button type="submit" aria-label={copy.submit} className="btn-icon !bg-[#A7F432] !text-[#07100B]">
                    <svg viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" aria-hidden="true">
                        <circle cx="10.5" cy="10.5" r="6.5" /><path d="m15.5 15.5 5 5" />
                    </svg>
                </button>
            </form>

            {showPanel ? (
                <div className="absolute inset-x-0 top-full z-40 mt-1.5 max-h-[min(28rem,60vh)] overflow-y-auto overscroll-contain rounded-control border border-white/[0.12] bg-canvas-900 px-4 py-2 [&_button]:flex [&_button]:min-h-[2.75rem] [&_button]:w-full [&_button]:items-center [&_button]:justify-between [&_button]:gap-3 [&_button]:text-left [&_button:hover]:text-primary-200">
                    {showDiscovery && recent.length ? (
                        <section aria-label={copy.recentTitle}>
                            <div className="flex items-center justify-between gap-3">
                                <p className="label-sm pt-2">{copy.recentTitle}</p>
                                <button type="button" onClick={clearRecent} className="label-sm !w-auto">{copy.clearAll}</button>
                            </div>
                            {visibleRecent.map((item) => (
                                <button key={`recent:${item}`} type="button" onClick={() => submit(item)}>
                                    <span className="min-w-0 truncate">{item}</span>
                                </button>
                            ))}
                            {recent.length > COLLAPSED_RECENT_LIMIT && !showAllRecent ? (
                                <button type="button" onClick={() => setShowAllRecent(true)} className="font-semibold text-primary-200">{copy.seeMore}</button>
                            ) : null}
                        </section>
                    ) : null}

                    {showDiscovery && trySearching.length ? (
                        <section aria-label={copy.trySearchingTitle}>
                            <p className="label-sm pt-2">{copy.trySearchingTitle}</p>
                            {trySearching.slice(0, 8).map((item) => (
                                <button key={`try:${item}`} type="button" onClick={() => submit(item)}>
                                    <span className="min-w-0 truncate">{item}</span>
                                </button>
                            ))}
                        </section>
                    ) : null}

                    {showDiscovery && mostTalkedTo.length ? (
                        <section aria-label={copy.mostTalkedToTitle}>
                            <p className="label-sm pt-2">{copy.mostTalkedToTitle}</p>
                            {mostTalkedTo.slice(0, 6).map((item) => (
                                <button key={`talked:${item.name}`} type="button" onClick={() => submit(item.name)}>
                                    <span className="min-w-0 truncate">{item.name}</span>
                                    <span className="label-sm shrink-0">{copy.peopleBadge.replace("{count}", formatPeople(item.people, locale))}</span>
                                </button>
                            ))}
                        </section>
                    ) : null}

                    {filterQuery ? (
                        <a href={`${directoryFilterPath}?q=${encodeURIComponent(filterQuery)}#all-animals`} className="flex min-h-[2.75rem] items-center hover:text-primary-200">
                            <span className="min-w-0 truncate">{copy.filterDirectory.replace("{query}", filterQuery)}</span>
                        </a>
                    ) : null}

                    {suggestions.length ? (
                        <section aria-label={copy.suggestionsTitle}>
                            <p className="label-sm pt-2">{copy.suggestionsTitle}</p>
                            {suggestions.map((item, index) => (
                                <button
                                    key={item.id}
                                    type="button"
                                    onMouseEnter={() => setActiveIndex(index)}
                                    onClick={() => submit(item.title)}
                                    className={index === activeIndex ? "-mx-2 !w-[calc(100%+1rem)] rounded-tag bg-white/10 px-2" : ""}
                                >
                                    <span className="min-w-0 truncate">{item.title}</span>
                                    <span className="label-sm shrink-0">{item.subtitle}</span>
                                </button>
                            ))}
                        </section>
                    ) : null}
                </div>
            ) : null}
        </div>
    );
}
