"use client";

/**
 * All that the rest of the app knows of the season. While the switch `season` is off nothing is asked, and as long as the server
 * has nothing to say to this person nothing shows. What does show loads by itself, so no page is slower for it.
 */

import dynamic from "next/dynamic";
import type {ReactNode} from "react";
import {useSeason} from "@/components/season/season-known";
import {useAppFeatureFlag} from "@/components/use-app-feature-flag";

const Watch = dynamic(() => import("@/components/season/season-watch"), {ssr: false});
const Places = dynamic(() => import("@/components/season/season-places"), {ssr: false});
const Discover = dynamic(() => import("@/components/season/season-discover"), {ssr: false});

/** What a menu puts into a row of its own. */
export type SeasonMenuRow = {href: string; title: string; /** How many are left, while it runs. */ left: string | null; crown: (size: number) => ReactNode};

/** Where it shows, and what that place knows. */
export type SeasonPlaceProps =
    | {at: "reveal"; captureId: string | null}
    | {at: "card"; captureId: string}
    | {at: "level" | "talk"}
    | {at: "discover"}
    | {at: "menu" | "profile"; row: (menu: SeasonMenuRow) => ReactNode};

export default function SeasonPlace(place: SeasonPlaceProps) {
    const {glance} = useSeason();
    if (!glance) return null;
    return place.at === "discover" ? <Discover /> : <Places {...place} />;
}

/** Behind the app's pages, for whoever is signed in: it asks now and again, so that no place has to wait for it. */
export function SeasonWatchHost({person}: {person: string | null}) {
    const isOn = useAppFeatureFlag("season");
    return isOn ? <Watch person={person} /> : null;
}
