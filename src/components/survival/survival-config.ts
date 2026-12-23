"use client";

import {useEffect, useState} from "react";

export type SurvivalConfig = {flow: boolean; economy: boolean; proUpkeep: boolean; explainerSeen: boolean};

let cached: Promise<SurvivalConfig> | null = null;

/** `/api/survival/config`, read once per page; off when it cannot be read. */
export function readSurvivalConfig(): Promise<SurvivalConfig> {
    cached ??= fetch("/api/survival/config", {cache: "no-store", credentials: "same-origin"})
        .then((response) => (response.ok ? response.json() as Promise<Partial<SurvivalConfig>> : null))
        .then((body) => ({flow: body?.flow === true, economy: body?.economy === true, proUpkeep: body?.proUpkeep === true, explainerSeen: body?.explainerSeen === true}))
        .catch(() => {
            cached = null;
            return {flow: false, economy: false, proUpkeep: false, explainerSeen: false};
        });
    return cached;
}

/** Whether `survival_flow` (or `survival_economy`, `survival_pro_upkeep`) is on for the reader; `ask: false` reads nothing. */
export function useSurvivalOn(ask: boolean, which: "flow" | "economy" | "proUpkeep" = "flow"): boolean {
    const [on, setOn] = useState(false);
    useEffect(() => {
        if (!ask) return;
        let off = false;
        void readSurvivalConfig().then((config) => {
            if (!off) setOn(config[which]);
        });
        return () => {
            off = true;
        };
    }, [ask, which]);
    return ask && on;
}
