"use client";

import {useCallback, useEffect, useRef, useState, type ComponentType} from "react";
import {loadAnimalMap} from "@/app/[locale]/(composited)/animal-map/_components/animal-map-store";

type AnimalWorldMapLoaderProps = {
    locale: string;
    /** The short form inside another page (the locations hub): no filters, and the address bar is left alone. */
    compact?: boolean;
};

// The map has its own words (animal-map-words.ts). These few are for the moments before it is there.
const WORDS = {
    en: {
        waiting: "The interactive map opens here in your browser.",
        loading: "Loading the map",
        failed: "The map could not be loaded.",
        retry: "Try again"
    },
    id: {
        waiting: "Peta interaktif terbuka di sini, di browsermu.",
        loading: "Memuat peta",
        failed: "Peta tidak dapat dimuat.",
        retry: "Coba lagi"
    }
};

/**
 * The world animal map, ready to put on any page: it brings its own words and data. Until it is about to come into view it
 * is an empty box with one sentence; then the map's script, Leaflet and the list of places load, and the bigger list of
 * animals when somebody reaches for the map.
 */
export default function AnimalWorldMapLoader({locale, compact = false}: AnimalWorldMapLoaderProps) {
    const words = locale === "id" ? WORDS.id : WORDS.en;
    const box = useRef<HTMLDivElement | null>(null);
    const [state, setState] = useState<"waiting" | "loading" | "failed">("waiting");
    const [WorldMap, setWorldMap] = useState<ComponentType<AnimalWorldMapLoaderProps> | null>(null);

    const load = useCallback(() => {
        setState("loading");
        // All three at once, so that a slow line waits once and not three times. The map then finds Leaflet and the places
        // already here; when the places fail, it says so itself.
        loadAnimalMap().catch(() => undefined);
        Promise.all([import("@/app/[locale]/(composited)/animal-map/_components/animal-world-map"), import("leaflet")])
            .then(([loaded]) => setWorldMap(() => loaded.default), () => setState("failed"));
    }, []);

    useEffect(() => {
        const element = box.current;
        if (!element) return;
        if (typeof IntersectionObserver === "undefined") {
            load();
            return;
        }
        const observer = new IntersectionObserver((entries) => {
            if (!entries.some((entry) => entry.isIntersecting)) return;
            observer.disconnect();
            load();
        }, {rootMargin: "300px 0px"});
        observer.observe(element);
        return () => observer.disconnect();
    }, [load]);

    // The height is kept free from the start, so nothing below jumps when the map arrives.
    return (
        <div ref={box} className={`grid ${compact ? "min-h-[41rem]" : "min-h-[49.5rem]"}`}>
            {WorldMap ? <WorldMap locale={locale} compact={compact} /> : (
                <p role={state === "failed" ? "alert" : undefined} className={`grid place-content-center justify-items-center border border-line-300 p-6 text-center text-ink-300 ${state === "loading" ? "animate-pulse" : ""}`}>
                    {words[state]}
                    {state === "failed" ? (
                        <button type="button" onClick={load} className="min-h-11 font-semibold text-primary-200 underline underline-offset-4">{words.retry}</button>
                    ) : null}
                </p>
            )}
        </div>
    );
}
