"use client";

import {useCallback, useEffect, useLayoutEffect, useRef, useState} from "react";
import {showAppToast} from "@/lib/app-toast";
import {trackEvent} from "@/lib/analytics";
import {addCardXp} from "@/lib/card-level-client";
import {awardToast, decodeMissionsBoard, readMissionsCache, writeMissionsCache, type MissionAward, type MissionsBoard} from "@/lib/missions-v2";

const useIsomorphicLayoutEffect = typeof window === "undefined" ? useEffect : useLayoutEffect;

/** At least this long between two reads: the tab coming back, the window gaining focus and the page showing again are often one event. */
const MIN_GAP_MS = 4_000;
/** One toast is up for two seconds (`APP_TOAST_MS`); the next follows after a short breath. */
const TOAST_STEP_MS = 2_300;

export type MissionsWordsForToast = {
    xp: (xp: number) => string;
    credits: (credits: number) => string;
    complete: string;
};

let toastChain: Promise<void> = Promise.resolve();
const toasted = new Set<string>();

/** One toast per mission paid, queued two seconds each (a light buzz where the device has one), and the card's XP moved on the page. */
function announceAwards(awards: MissionAward[], words: MissionsWordsForToast) {
    for (const award of awards) {
        trackEvent("mission_paid", {slug: award.slug, xp: award.xp, credits: award.credits});
        if (award.captureId && award.xp > 0) addCardXp(award.captureId, award.xp);
        // The server pays once; a repeat of the same answer is never toasted twice.
        const key = `${award.slug}:${award.captureId ?? ""}:${award.xp}:${award.credits}:${Math.floor(Date.now() / 60_000)}`;
        if (toasted.has(key)) continue;
        toasted.add(key);
        toastChain = toastChain.then(() => new Promise<void>((resolve) => {
            const toast = awardToast(award, words);
            showAppToast(toast);
            try {
                navigator.vibrate?.(12);
            } catch {
                // No haptics here.
            }
            window.setTimeout(resolve, TOAST_STEP_MS);
        }));
    }
}

export type MissionsState = {
    board: MissionsBoard | null;
    /** `loading` with no board yet (skeleton rows), `ready`, or `error` with no board to show (the quiet line and Try again). */
    status: "loading" | "ready" | "error";
    refresh: () => void;
};

/**
 * The Missions board (CLIENT-SPEC 1): the person's last answer from this device at once, then ONE `missions_v2` call that
 * refreshes the progress AND pays; the board swaps in when it lands. Never awaited by the page. Read when the screen opens,
 * and again when the tab comes back to the front (what was just done is paid and toasted then). Without a cache and without
 * an answer: `error`, never the old view.
 */
export function useMissionsBoard(userId: string | null, words: MissionsWordsForToast): MissionsState {
    const [board, setBoard] = useState<MissionsBoard | null>(null);
    const [status, setStatus] = useState<MissionsState["status"]>("loading");
    const boardRef = useRef<MissionsBoard | null>(null);
    const running = useRef(false);
    const lastAt = useRef(0);
    const wordsRef = useRef(words);
    wordsRef.current = words;
    const userRef = useRef(userId);
    userRef.current = userId;

    // The cache first, before the browser paints (the server's page is the skeleton, so nothing jumps).
    useIsomorphicLayoutEffect(() => {
        let cached: MissionsBoard | null = null;
        try {
            cached = readMissionsCache(userId, window.localStorage);
        } catch {
            cached = null;
        }
        boardRef.current = cached;
        setBoard(cached);
        setStatus(cached ? "ready" : "loading");
    }, [userId]);

    const load = useCallback(async () => {
        if (running.current) return;
        running.current = true;
        lastAt.current = Date.now();
        try {
            const tz = Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC";
            const response = await fetch("/api/app/missions", {
                method: "POST",
                credentials: "same-origin",
                cache: "no-store",
                headers: {"Content-Type": "application/json"},
                body: JSON.stringify({tz})
            });
            const body = await response.json().catch(() => null) as {ok?: boolean; userId?: string; board?: unknown} | null;
            const decoded = body?.ok ? decodeMissionsBoard(body.board) : null;
            if (!decoded) {
                // A cached board stays as it is; with none, the quiet line.
                if (!boardRef.current) setStatus("error");
                return;
            }
            boardRef.current = decoded;
            setBoard(decoded);
            setStatus("ready");
            try {
                writeMissionsCache(userRef.current ?? body?.userId ?? null, decoded, window.localStorage);
            } catch {
                // No storage: the board shows from the network only.
            }
            if (decoded.awarded.length) announceAwards(decoded.awarded, wordsRef.current);
        } catch {
            if (!boardRef.current) setStatus("error");
        } finally {
            running.current = false;
        }
    }, []);

    const refresh = useCallback(() => {
        if (!boardRef.current) setStatus("loading");
        void load();
    }, [load]);

    useEffect(() => {
        trackEvent("missions_open");
        void load();
    }, [load]);

    // Back to the tab, or the page shown again from the browser's back button: read again (it pays what was just done).
    useEffect(() => {
        const again = () => {
            if (document.visibilityState === "hidden") return;
            if (Date.now() - lastAt.current < MIN_GAP_MS) return;
            void load();
        };
        document.addEventListener("visibilitychange", again);
        window.addEventListener("focus", again);
        window.addEventListener("pageshow", again);
        return () => {
            document.removeEventListener("visibilitychange", again);
            window.removeEventListener("focus", again);
            window.removeEventListener("pageshow", again);
        };
    }, [load]);

    return {board, status, refresh};
}
