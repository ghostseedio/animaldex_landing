"use client";

import {useOldArkRests} from "@/components/ark/use-old-ark-rests";
import {useEffect, useState} from "react";
import Link from "@/app/[locale]/_components/link";
import {useAppLocale} from "@/components/ark/ark-life-tag";
import {useArkPhase2Words} from "@/app/[locale]/(authenticated)/app/_components/app-shell-chrome";
import {fillPluralWords} from "@/lib/plural-words";
import type {NearbySpecies} from "@/lib/discover-nearby";

/** One ask per page load: at most one card a session. */
let asked: Promise<NearbySpecies | null> | null = null;

async function locationAlreadyGranted(): Promise<boolean> {
    try {
        if (!navigator.permissions?.query) return false;
        const status = await navigator.permissions.query({name: "geolocation" as PermissionName});
        return status.state === "granted";
    } catch {
        return false;
    }
}

function coarsePosition(): Promise<{lat: number; lng: number} | null> {
    return new Promise((resolve) => {
        try {
            navigator.geolocation.getCurrentPosition(
                (position) => resolve({lat: Math.round(position.coords.latitude * 100) / 100, lng: Math.round(position.coords.longitude * 100) / 100}),
                () => resolve(null),
                {enableHighAccuracy: false, maximumAge: 30 * 60 * 1000, timeout: 8000}
            );
        } catch {
            resolve(null);
        }
    });
}

function askNearby(): Promise<NearbySpecies | null> {
    asked ??= (async () => {
        // P5: never ask for location here; only use it when the reader already allowed it.
        if (typeof navigator === "undefined" || !navigator.geolocation || !(await locationAlreadyGranted())) return null;
        const point = await coarsePosition();
        if (!point) return null;
        const response = await fetch(`/api/app/discover/nearby?lat=${point.lat}&lng=${point.lng}`, {credentials: "same-origin", cache: "no-store"}).catch(() => null);
        if (!response?.ok) return null;
        const body = await response.json().catch(() => null) as {species?: NearbySpecies[]} | null;
        return body?.species?.[0] ?? null;
    })();
    return asked;
}

/**
 * 3.4 Phase 2 P5: "A {species} was spotted near you this week — catch one?" A feed card after the sixth post, at most one
 * a session, only for a reader who already allowed location. Tap → the species page; "Catch one" → Capture.
 */
export default function DiscoverNearbyCard() {
    const [species, setSpecies] = useState<NearbySpecies | null>(null);
    const words = useArkPhase2Words().nearby;
    const locale = useAppLocale();
    const rests = useOldArkRests();
    useEffect(() => {
        let live = true;
        void askNearby().then((value) => {
            if (live) setSpecies(value);
        });
        return () => {
            live = false;
        };
    }, []);
    if (!species || rests) return null;
    const text = fillPluralWords(species.seenThisWeek ? words.thisWeek : words.twoWeeks, {species: species.speciesName}, locale);
    return (
        <div data-timeline-snap-item className="snap-start">
            <section className="mx-3 my-3 rounded-control border border-white/10 bg-white/[0.06] px-5 py-5 backdrop-blur-xl" data-testid="discover-nearby">
                {species.speciesSlug ? (
                    <Link href={`/animals/${encodeURIComponent(species.speciesSlug)}`} className="block text-[15px] font-bold leading-6 text-white hover:text-primary-200">{text}</Link>
                ) : <p className="text-[15px] font-bold leading-6 text-white">{text}</p>}
                <Link href="/app/capture" className="btn btn-main btn-sm mt-3" data-testid="discover-nearby-catch">{words.catchOne}</Link>
            </section>
        </div>
    );
}
