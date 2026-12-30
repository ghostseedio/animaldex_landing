"use client";

/**
 * The AI disclosure of our chats: the "AI" tag in the header, a small message
 * that goes by itself where a chat begins (in the USA only,
 * `lib/ask-animaldex/ai-line-where.ts`), the words behind the "i", and the
 * notice once a session has run past three hours (in the USA, and for a teen
 * everywhere, with a break suggested). Quiet, never a banner.
 */

import {useCallback, useEffect, useState, type ReactNode} from "react";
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

/** For a browser without session storage. */
let shownHere: string | null = null;

/**
 * Puts the words under the top bar for a few seconds. By hand and not as a part of whoever asks for it: a chat that opens is drawn
 * two or three times over (the placeholder, the thread, the drawer), and the message must stay long enough to be read all the same.
 */
function passAiNotice(text: string) {
    const now = Date.now();
    let shownAt = shownHere;
    try {
        shownAt = window.sessionStorage.getItem(AI_NOTICE_SHOWN_KEY) ?? shownHere;
        window.sessionStorage.setItem(AI_NOTICE_SHOWN_KEY, aiNoticeDue(shownAt, now) ? String(now) : String(shownAt));
    } catch {
        // (It remembers for this page.)
    }
    if (!aiNoticeDue(shownAt, now)) return;
    shownHere = String(now);
    const line = document.createElement("p");
    line.setAttribute("role", "status");
    line.dataset.testid = "ai-notice";
    // (Its ground is dark in both themes, so its words are the dark theme's.)
    line.className = "theme-dark pointer-events-none fixed inset-x-0 z-[130] mx-auto w-fit max-w-[min(92vw,420px)] rounded-control bg-[#151515]/95 px-3 py-2 text-center text-[0.8125rem] leading-5 text-white/90 empty:hidden";
    line.style.top = "calc(env(safe-area-inset-top) + 68px)";
    document.body.append(line);
    // (A screen reader reads what comes into a line that is there, not what came with it.)
    window.setTimeout(() => line.textContent = text, 50);
    window.setTimeout(() => line.remove(), AI_NOTICE_STAYS_MS);
}

/**
 * "Replies are AI-generated. You're not talking to a person." where a chat
 * begins. It takes no room in the page: outside the USA it never shows, there
 * it stands for a few seconds under the top bar, once in half an hour. `due`:
 * the server sent it, and has already looked at where the reader is.
 */
export function AiNoticePassing({text, due = false}: {text: string; due?: boolean}) {
    useEffect(() => {
        if (due || readerMayBeInUsa()) passAiNotice(text);
    }, [due, text]);
    return null;
}

/** The same words where they stay: behind a chat's "i", and what a long talk is told. */
export function AiNotice({text, linkLabel, className = ""}: {text: ReactNode; linkLabel?: string; className?: string}) {
    return (
        <p className={`text-center text-[0.8125rem] leading-5 text-ink-300 ${className}`} data-testid="ai-notice">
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
