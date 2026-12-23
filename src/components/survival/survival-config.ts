"use client";

import {useEffect, useState} from "react";
import {heartNumber, keepHeartNumbers, knownHeartNumbers, type HeartNumbers} from "@/lib/heart-numbers";

export type SurvivalConfig = {flow: boolean; economy: boolean; proUpkeep: boolean; explainerSeen: boolean; heartCredits: number | null; heartsMax: number | null};

let cached: Promise<SurvivalConfig> | null = null;

/** `/api/survival/config`, read once per page; off when it cannot be read. */
export function readSurvivalConfig(): Promise<SurvivalConfig> {
    cached ??= fetch("/api/survival/config", {cache: "no-store", credentials: "same-origin"})
        .then((response) => (response.ok ? response.json() as Promise<Partial<SurvivalConfig>> : null))
        .then((body) => {
            const numbers = {credits: heartNumber(body?.heartCredits), max: heartNumber(body?.heartsMax)};
            keepHeartNumbers(numbers);
            return {flow: body?.flow === true, economy: body?.economy === true, proUpkeep: body?.proUpkeep === true, explainerSeen: body?.explainerSeen === true, heartCredits: numbers.credits, heartsMax: numbers.max};
        })
        .catch(() => {
            cached = null;
            return {flow: false, economy: false, proUpkeep: false, explainerSeen: false, heartCredits: null, heartsMax: null};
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

/** The reader's heart price and most hearts; both null until the server has said (and signed out). */
export function useHeartNumbers(): HeartNumbers {
    const [numbers, setNumbers] = useState<HeartNumbers>(knownHeartNumbers);
    useEffect(() => {
        let off = false;
        void readSurvivalConfig().then((config) => {
            if (!off) setNumbers({credits: config.heartCredits, max: config.heartsMax});
        });
        return () => {
            off = true;
        };
    }, []);
    return numbers;
}
