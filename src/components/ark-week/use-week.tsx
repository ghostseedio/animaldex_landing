"use client";

import {createContext, useContext, useEffect, useMemo, useState, type ReactNode} from "react";
import type {WeekSaid} from "@/lib/ark-week/said";
import type {ArkWeek} from "@/lib/ark-week/week";

type Now = {/** Null while there is none, or while our server does not say. */ week: ArkWeek | null; words: WeekSaid; language: string};
const Week = createContext<Now | null>(null);

/** This week, for every part of the Ark's page that follows it, with its words. */
export function useWeek(): Now {
    const now = useContext(Week);
    if (!now) throw new Error("useWeek outside WeekProvider");
    return now;
}

const AGAIN = 30_000;

/** The page is delivered with the week as it was a moment ago. While somebody looks at it, it asks again every half minute. `asked`: draft only (`readArkWeek`). */
export function WeekProvider({first, asked, words, language, children}: {first: ArkWeek | null; asked: string | null; words: WeekSaid; language: string; children: ReactNode}) {
    const [week, setWeek] = useState(first);
    useEffect(() => {
        let off = false;
        const ask = async () => {
            if (document.visibilityState !== "visible") return;
            try {
                const answer = await fetch(`/api/ark/week${asked ? `?week=${encodeURIComponent(asked)}` : ""}`, {headers: {Accept: "application/json"}});
                if (answer.ok && !off) setWeek(await answer.json() as ArkWeek);
            } catch {
                // (No connection: what is there stays, and it asks again.)
            }
        };
        const again = window.setInterval(ask, AGAIN);
        document.addEventListener("visibilitychange", ask);
        return () => {
            off = true;
            window.clearInterval(again);
            document.removeEventListener("visibilitychange", ask);
        };
    }, [asked]);
    const now = useMemo(() => ({week, words, language}), [week, words, language]);
    return <Week.Provider value={now}>{children}</Week.Provider>;
}
