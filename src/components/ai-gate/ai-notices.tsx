"use client";

/**
 * The AI disclosure of our chats: the "AI" tag in the header, a small message
 * that goes by itself where a chat begins (in the USA only,
 * `lib/ask-animaldex/ai-line-where.ts`), the words behind the "i", and the
 * notice once a session has run past three hours (in the USA, and for a teen
 * everywhere, with a break suggested). Quiet, never a banner.
 */

import {useCallback, useEffect, useState, type ReactNode} from "react";
import {createPortal} from "react-dom";
import Link from "@/app/[locale]/_components/link";
import {AI_SAFETY_HREF} from "@/components/ai-gate/ai-chat-gate";
import {AI_SESSION_KEY, longSessionNoticeDue, parseAiSession, touchAiSession} from "@/lib/ai-chat-gate";
import {AI_NOTICE_SHOWN_KEY, AI_NOTICE_STAYS_MS, aiNoticeDue, mayBeUsaClock} from "@/lib/ask-animaldex/ai-line-where";

/**
 * "AI", beside the name in a chat header: always visible. With `linksToSafety`
 * it opens the safety page.
 */
export function AiTag({label, className = "", linksToSafety = false}: {label?: string; className?: string; linksToSafety?: boolean}) {
    const tag = (
        <span
            title={label}
            aria-label={label}
            className={`inline-flex h-4 shrink-0 items-center border border-primary-300/60 px-1 text-[9px] font-black uppercase leading-none tracking-[0.12em] text-primary-200 ${className}`}
            data-testid="ai-tag"
        >
            AI
        </span>
    );
    return linksToSafety ? <Link href={AI_SAFETY_HREF} className="inline-flex shrink-0 hover:opacity-80">{tag}</Link> : tag;
}

function readerMayBeInUsa(): boolean {
    try {
        return mayBeUsaClock(Intl.DateTimeFormat().resolvedOptions().timeZone);
    } catch {
        return true;
    }
}

/** False on the server and in the first drawing; then whether this reader may be in the USA. */
export function useMayBeInUsa(): boolean {
    const [may, setMay] = useState(false);
    useEffect(() => setMay(readerMayBeInUsa()), []);
    return may;
}

/**
 * "Replies are AI-generated. You're not talking to a person." where a chat
 * begins. It takes no room in the page: outside the USA it never shows, there
 * it stands for a few seconds under the top bar, once in half an hour. `due`:
 * the server sent it, and has already looked at where the reader is.
 */
export function AiNoticePassing({text, due = false}: {text: ReactNode; due?: boolean}) {
    const [shows, setShows] = useState(false);
    useEffect(() => {
        if (!due && !readerMayBeInUsa()) return;
        try {
            if (!aiNoticeDue(window.sessionStorage.getItem(AI_NOTICE_SHOWN_KEY), Date.now())) return;
            window.sessionStorage.setItem(AI_NOTICE_SHOWN_KEY, String(Date.now()));
        } catch {
            // Without session storage it can't remember: it shows.
        }
        setShows(true);
    }, [due]);
    useEffect(() => {
        if (!shows) return;
        const timer = window.setTimeout(() => setShows(false), AI_NOTICE_STAYS_MS);
        return () => window.clearTimeout(timer);
    }, [shows]);
    if (!shows) return null;
    return createPortal(
        <p
            role="status"
            className="pointer-events-none fixed inset-x-0 z-[130] mx-auto w-fit max-w-[min(92vw,420px)] rounded-[8px] bg-[#151515]/95 px-3 py-2 text-center text-[12px] leading-4 text-white/80"
            style={{top: "calc(env(safe-area-inset-top) + 68px)"}}
            data-testid="ai-notice"
        >
            {text}
        </p>,
        document.body
    );
}

/** The same words where they stay: behind a chat's "i", and what a long talk is told. */
export function AiNotice({text, linkLabel, className = ""}: {text: ReactNode; linkLabel?: string; className?: string}) {
    return (
        <p className={`text-center text-[11px] leading-4 text-ink-400 ${className}`} data-testid="ai-notice">
            {text}
            {linkLabel ? (
                <>
                    {" "}
                    <Link href={AI_SAFETY_HREF} className="underline underline-offset-2 hover:text-white">{linkLabel}</Link>
                </>
            ) : null}
        </p>
    );
}

function readSession() {
    try {
        return parseAiSession(window.sessionStorage.getItem(AI_SESSION_KEY));
    } catch {
        return null;
    }
}

/**
 * This tab's chat session: `touch()` on every message sent; `due` once it has
 * run past three hours without a long gap (re-read every minute).
 */
export function useAiLongSession(): {due: boolean; touch: () => void} {
    const [due, setDue] = useState(false);
    const check = useCallback(() => setDue(longSessionNoticeDue(readSession(), Date.now())), []);
    useEffect(() => {
        check();
        const timer = window.setInterval(check, 60_000);
        return () => window.clearInterval(timer);
    }, [check]);
    const touch = useCallback(() => {
        const next = touchAiSession(readSession(), Date.now());
        try {
            window.sessionStorage.setItem(AI_SESSION_KEY, JSON.stringify(next));
        } catch {
            // Without session storage the notice cannot keep time; the top notice still shows.
        }
        check();
    }, [check]);
    return {due, touch};
}
