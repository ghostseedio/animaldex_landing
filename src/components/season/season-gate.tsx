"use client";

/**
 * All that the rest of the app knows of the season. While the switch `season` is off nothing is asked, and as long as the server
 * has nothing to say to this person nothing shows. What does show loads by itself, so no page is slower for it.
 */

import dynamic from "next/dynamic";
import {usePathname} from "next/navigation";
import type {ReactNode} from "react";
import {SeasonCrown} from "@/components/season/season-signs";
import {useSeason} from "@/components/season/season-known";
import {useAppFeatureFlag} from "@/components/use-app-feature-flag";

const Watch = dynamic(() => import("@/components/season/season-watch"), {ssr: false});
const Places = dynamic(() => import("@/components/season/season-places"), {ssr: false});
const Discover = dynamic(() => import("@/components/season/season-discover"), {ssr: false});
const Boards = dynamic(() => import("@/components/season/season-hall").then(({SeasonBoards}) => SeasonBoards), {ssr: false});

/** What a menu puts into a row of its own. */
export type SeasonMenuRow = {href: string; title: string; /** How many are left, while it runs. */ left: string | null; crown: (size: number) => ReactNode};

/** Where it shows, and what that place knows. */
export type SeasonPlaceProps =
    | {at: "reveal"; captureId: string | null}
    | {at: "card"; captureId: string}
    | {at: "level" | "talk"}
    | {at: "discover"}
    | {at: "menu" | "profile"; row: (menu: SeasonMenuRow) => ReactNode};

/** The way there before anybody has opened it: its name alone. (All else of its words comes with the server's answer.) */
const DOOR: Record<string, string> = {en: "Last one standing", id: "Hewan terakhir"};

export default function SeasonPlace(place: SeasonPlaceProps) {
    const {glance} = useSeason();
    // With the weekly Ark for everybody the menu has its way in where the Ark stood, also before there is an answer: opening it is what puts it
    // on the web for that person.
    const forAll = useAppFeatureFlag("one_ark_everybody", false, place.at === "menu" && !glance);
    const pathname = usePathname() ?? "/";
    if (!glance && place.at === "menu" && forAll) {
        const language = /^\/id(\/|$)/.test(pathname) ? "id" : "en";
        return <>{place.row({href: "/app/season?from=menu", title: DOOR[language], left: null, crown: (size) => <SeasonCrown size={size} />})}</>;
    }
    if (!glance) return null;
    return place.at === "discover" ? <Discover /> : <Places {...place} />;
}

/** The leaderboards: where there is a season, its Hall of Fame stands before the collectors; else they are as ever. */
export function SeasonLeaderboards({collectors, collectorsWord}: {collectors: ReactNode; collectorsWord: string}) {
    const {glance, noHall} = useSeason();
    return glance && !noHall ? <Boards collectors={collectors} collectorsWord={collectorsWord} /> : <>{collectors}</>;
}

/** Behind the app's pages, for whoever is signed in: it asks now and again, so that no place has to wait for it. */
export function SeasonWatchHost({person}: {person: string | null}) {
    const isOn = useAppFeatureFlag("season");
    return isOn ? <Watch person={person} /> : null;
}
