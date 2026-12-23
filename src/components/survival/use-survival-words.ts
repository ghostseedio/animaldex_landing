"use client";

import {useEffect, useState} from "react";
import {loadSurvivalWords} from "@/lib/survival-words-loaded";

/** Renders again once this language's Survival words have arrived. */
export function useSurvivalWords(locale: string): void {
    const [, setArrived] = useState("");
    useEffect(() => {
        let off = false;
        void loadSurvivalWords(locale).then(() => !off && setArrived(locale));
        return () => {
            off = true;
        };
    }, [locale]);
}
