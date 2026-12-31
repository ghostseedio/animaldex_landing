"use client";

/**
 * TALK-WEB (`talk-kinds.ts`): asks the server what the person could say next in the chat with their own animal, for its lesson and for the
 * Ark: once as the chat opens, and again when the chat says so (`turn`), with what was just said (`ask`). What it holds stays until the
 * new answer is there; `asking` says that it is still from before. Behind `talk_two_kinds`.
 */

import {useEffect, useMemo, useRef, useState} from "react";
import {useAppFeatureFlag} from "@/components/use-app-feature-flag";
import {TALK_IDEAS_WAIT_MS, decodeTalkRead, isTalkReport, talkStatusesAfter, type TalkAsk, type TalkRead, type TalkStatusAt} from "@/lib/talk-kinds";
import {keepTalkLetIn, talkAnswerSays, talkHeadStands, wasLetIntoTalk} from "@/lib/talk-let-in";

/** As the chat opens: longer than this and it is today's chat. */
const PATIENCE_MS = 4000;
/** Once there are ideas: they are back after `TALK_IDEAS_WAIT_MS`, and new ones may still take their place until then. */
const LATE_MS = 8000;

export type TalkKindsState = {
    /** `asking`: the switch is on and the first answer is on its way. `off`: today's chat. */
    phase: "off" | "asking" | "on";
    /** The new head and menu: never for somebody who is not let in, also not while the answer is on its way (`talk-let-in.ts`). */
    head: boolean;
    read: TalkRead | null;
    /** What it holds is from before this `turn`: the new answer is on its way, and not for longer than `TALK_IDEAS_WAIT_MS` yet. */
    asking: boolean;
    /** The status to draw, and where in time each stands. */
    statuses: readonly TalkStatusAt[];
    /** What the server answered when it was not `talk`: today's ideas are drawn from it, without a second request. */
    today?: unknown;
    /** The server let them in before and has not been able to read it since the chat opened. */
    unread?: boolean;
};

const NO_STATUSES: readonly TalkStatusAt[] = [];
const OFF: TalkKindsState = {phase: "off", head: false, read: null, asking: false, statuses: NO_STATUSES};

export function useTalkKinds({captureId, viewerId, speciesProfileId, enabled, turn, ask, typing, openedAt, lessonHidden = false}: {
    captureId: string | null;
    /** The account that is signed in. */
    viewerId: string | null;
    speciesProfileId: string | null;
    /** The chat is the person's own animal's (no visit, no Trial thread). */
    enabled: boolean;
    /** Goes up when it is time to ask again. */
    turn: number;
    /** What was just said, as it stands when it is asked. */
    ask: TalkAsk;
    /** The person is typing: ideas that come late do not take the place of the ones they have seen. */
    typing: boolean;
    /** When this chat opened: its first status stands after what was written before. */
    openedAt: number;
    /** Its page has a new lesson its data does not have yet: no idea or status of the old one (`old-lesson.ts`). */
    lessonHidden?: boolean;
}): TalkKindsState {
    const switchedOn = useAppFeatureFlag("talk_two_kinds", false, enabled && Boolean(captureId));
    const [state, setState] = useState<{captureId: string; read: TalkRead | null; statuses: readonly TalkStatusAt[]; today?: unknown; unanswered?: boolean; unread?: boolean} | null>(null);
    /** The last `turn` that has its answer, or has waited long enough for it. */
    const [settled, setSettled] = useState<number | null>(null);
    const known = state && state.captureId === captureId ? state : null;
    // As it was when this chat opened: an answer changes it for the next one.
    const letInBefore = useMemo(() => enabled && Boolean(captureId) && wasLetIntoTalk(viewerId), [enabled, captureId, viewerId]);
    // An answer without `talk` is today's chat until it is opened again; not where the server only could not read it (`talk_unread`) for
    // somebody it let in before: they are waiting for the next one.
    const waits = letInBefore && known?.unread === true;
    const active = enabled && switchedOn && Boolean(captureId) && !(known && !known.read && !waits);

    const openedAtRef = useRef(openedAt);
    openedAtRef.current = openedAt;
    const askRef = useRef(ask);
    askRef.current = ask;
    const typingRef = useRef(typing);
    typingRef.current = typing;
    const holdsRef = useRef(false);
    holdsRef.current = Boolean(known?.read);
    useEffect(() => {
        if (!active || !captureId) return undefined;
        let cancelled = false;
        let late = false;
        const abort = new AbortController();
        const timer = window.setTimeout(() => abort.abort(), holdsRef.current ? LATE_MS : PATIENCE_MS);
        const wait = window.setTimeout(() => {
            late = true;
            setSettled(turn);
        }, TALK_IDEAS_WAIT_MS);
        void fetch("/api/ask/order-hints", {
            method: "POST",
            headers: {"Content-Type": "application/json"},
            body: JSON.stringify({capture_id: captureId, species_profile_id: speciesProfileId, talk: true, ...askRef.current}),
            signal: abort.signal
        })
            .then((response) => (response.ok ? response.json() as Promise<unknown> : undefined))
            .catch(() => undefined)
            .then((payload) => {
                window.clearTimeout(timer);
                window.clearTimeout(wait);
                if (cancelled) return;
                keepTalkLetIn(payload);
                setSettled(turn);
                const read = decodeTalkRead(payload);
                // No answer, or `ok: false`, keeps what was there; an answer without `talk` does not.
                const unread = !read && (payload as {talk_unread?: unknown} | null | undefined)?.talk_unread === true;
                const refused = !read && (payload as {ok?: unknown} | null | undefined)?.ok !== true;
                const overtaken = late && typingRef.current;
                setState((current) => {
                    const before = current?.captureId === captureId ? current : null;
                    if (unread && before?.read) return {...before, unread};
                    if (refused && before?.read) return before;
                    if (before?.unread && talkAnswerSays(payload) === "nothing") return {...before};
                    const statuses = before?.statuses ?? NO_STATUSES;
                    const kept = read && overtaken && before?.read ? {...read, ideas: before.read.ideas} : read;
                    return {captureId, read: kept, statuses: read ? talkStatusesAfter(statuses, read, statuses.length > 0 ? Date.now() : openedAtRef.current) : NO_STATUSES, ...(read ? {} : {today: payload, unanswered: talkAnswerSays(payload) === "nothing", unread})};
                });
            });
        return () => {
            cancelled = true;
            window.clearTimeout(timer);
            window.clearTimeout(wait);
            abort.abort();
        };
    }, [active, captureId, speciesProfileId, turn]);

    const drawn = useMemo(() => {
        if (!lessonHidden || !known?.read) return {read: known?.read ?? null, statuses: known?.statuses ?? NO_STATUSES};
        return {
            read: {...known.read, lesson: null, ideas: known.read.ideas.filter((idea) => idea.kind !== "lesson" || idea.id === "lesson.simple" || isTalkReport(idea))},
            statuses: known.statuses.map((status) => ({...status, lesson: null}))
        };
    }, [lessonHidden, known]);

    if (!active) {
        const head = enabled && switchedOn && talkHeadStands({phase: "off", unanswered: known?.unanswered === true, letInBefore});
        return enabled && switchedOn && known?.today !== undefined ? {...OFF, head, today: known.today} : {...OFF, head};
    }
    if (!known?.read) return {phase: "asking", head: talkHeadStands({phase: "asking", unanswered: false, letInBefore}), read: null, asking: true, statuses: NO_STATUSES, ...(waits ? {unread: true} : {})};
    return {phase: "on", head: true, read: drawn.read, asking: settled !== turn, statuses: drawn.statuses};
}
