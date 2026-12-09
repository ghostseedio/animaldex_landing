"use client";

import {useCallback, useEffect, useRef, type RefObject} from "react";
import {useArkPhase2Words} from "@/app/[locale]/(authenticated)/app/_components/app-shell-chrome";
import {useAppLocale} from "@/components/ark/ark-life-tag";
import {sendLessonXp} from "@/lib/card-level-client";
import {LESSON_READ_DWELL_MS, countsAsVisible, type LessonSource} from "@/lib/card-level";
import {showAppToast} from "@/lib/app-toast";
import {fillPluralWords} from "@/lib/plural-words";

/**
 * Sends `capture_lesson_xp_v1` (once per card and source per local day, C34-MISSIONS; `lib/card-level-client.ts`) and, when XP was awarded, shows the
 * toast (the server pays the XP once ever, so a later day awards 0 and shows none): a lime "+5 XP" and the row's words ("Read its lesson" / "Watched its lesson video"), two seconds. Fire and forget.
 */
export function useLessonXp(captureId: string) {
    const words = useArkPhase2Words().levels;
    const locale = useAppLocale();
    return useCallback((source: LessonSource) => {
        void sendLessonXp(captureId, source).then((result) => {
            if (!result || result.awarded <= 0) return;
            showAppToast({lead: fillPluralWords(words.toastXp, {xp: result.awarded}, locale), text: source === "read_lesson" ? words.rowRead : words.watchedToast});
        });
    }, [captureId, locale, words]);
}

/**
 * Calls `onReached` once the element has been on screen (half of it, see `countsAsVisible`) for `ms` in total: the time adds up
 * across scrolls away and back, and stops while the tab is hidden.
 */
export function useVisibleDwell(ref: RefObject<HTMLElement | null>, {enabled, ms = LESSON_READ_DWELL_MS, onReached}: {enabled: boolean; ms?: number; onReached: () => void}) {
    const reached = useRef(onReached);
    reached.current = onReached;
    useEffect(() => {
        const element = ref.current;
        if (!enabled || !element || typeof IntersectionObserver === "undefined") return undefined;
        let total = 0;
        let since: number | null = null;
        let timer: number | null = null;
        let visible = false;
        let done = false;
        const stop = () => {
            if (timer !== null) window.clearTimeout(timer);
            timer = null;
            if (since !== null) total += Date.now() - since;
            since = null;
        };
        const finish = () => {
            if (done) return;
            done = true;
            stop();
            observer.disconnect();
            reached.current();
        };
        const start = () => {
            if (done || since !== null || document.visibilityState === "hidden") return;
            since = Date.now();
            timer = window.setTimeout(finish, Math.max(0, ms - total));
        };
        const observer = new IntersectionObserver((entries) => {
            const entry = entries[entries.length - 1];
            if (!entry) return;
            visible = entry.isIntersecting && countsAsVisible(entry.intersectionRatio, entry.intersectionRect.height, entry.rootBounds?.height ?? window.innerHeight);
            if (visible) start();
            else stop();
        }, {threshold: [0, 0.1, 0.25, 0.5, 0.75, 1]});
        observer.observe(element);
        const onVisibility = () => {
            if (document.visibilityState === "hidden") stop();
            else if (visible) start();
        };
        document.addEventListener("visibilitychange", onVisibility);
        return () => {
            done = true;
            stop();
            observer.disconnect();
            document.removeEventListener("visibilitychange", onVisibility);
        };
    }, [ref, enabled, ms]);
}
