"use client";

import {useRouter} from "next/navigation";
import {useCallback} from "react";
import {useShellLocale} from "@/app/[locale]/(authenticated)/app/_components/app-shell-chrome";
import {COMPANIONS_SWITCH_EVENT} from "@/components/companions/use-companion-roster";
import {seasonLessonMoved} from "@/components/season/season-store";
import {trackEvent} from "@/lib/analytics";
import {rememberCompanion} from "@/lib/companions-opening";
import {called, type SeasonAnimal, type SeasonReady} from "@/lib/season";

/** An address of the app in the reader's language. */
export function useAppAddress(): (path: string) => string {
    const language = useShellLocale();
    return useCallback((path: string) => (language === "id" ? `/id${path}` : path), [language]);
}

type Talker = Pick<SeasonAnimal, "species" | "captureId" | "kind" | "name" | "slug">;

/** Teaching happens where it always does: in the animal's own chat, which leads its lesson part by part. */
export function useSeasonTalk(): {talk: (animal: Talker) => void; teach: (ready: SeasonReady) => void} {
    const router = useRouter();
    const address = useAppAddress();
    const talk = useCallback((animal: Talker) => {
        rememberCompanion(animal.species, Date.now(), {captureId: animal.captureId, animal: animal.kind, displayName: called(animal), slug: animal.slug});
        window.dispatchEvent(new CustomEvent(COMPANIONS_SWITCH_EVENT, {detail: animal.species}));
        // Back from there its lesson may have moved on.
        seasonLessonMoved();
        router.push(address("/app/companions"));
    }, [router, address]);
    const teach = useCallback((ready: SeasonReady) => {
        trackEvent("season_get_ready", {lesson: String(ready.lesson)});
        talk(ready);
    }, [talk]);
    return {talk, teach};
}
