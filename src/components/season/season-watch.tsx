"use client";

import {useEffect} from "react";
import {useShellLocale} from "@/app/[locale]/(authenticated)/app/_components/app-shell-chrome";
import {useSeason} from "@/components/season/season-known";
import {SEASON_LOOK_MS, seasonFor, seasonGlance} from "@/components/season/season-store";

/** Asks when the app opens, every minute while a week runs, and when the reader comes back to it. */
export default function SeasonWatch({person}: {person: string | null}) {
    const language = useShellLocale();
    const isThere = useSeason().glance !== null;
    useEffect(() => {
        const leave = seasonFor(person);
        const look = () => {
            if (document.visibilityState === "visible") void seasonGlance();
        };
        look();
        const timer = window.setInterval(look, SEASON_LOOK_MS);
        document.addEventListener("visibilitychange", look);
        return () => {
            window.clearInterval(timer);
            document.removeEventListener("visibilitychange", look);
            leave();
        };
    }, [person, language]);
    // There is something to show: what shows it comes before a screen needs it.
    useEffect(() => {
        if (isThere) void import("@/components/season/season-places");
    }, [isThere]);
    return null;
}
