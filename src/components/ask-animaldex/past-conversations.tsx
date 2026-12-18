"use client";

/**
 * Past conversations with an animal (the owner, 2026-12-18: "make a way to access older chats with the animal"; iOS
 * AnimalChatPastConversations, the web-match pass 2026-12-19). "New conversation" puts the open one away on the server
 * (`/api/ask/history` archive); the owner's own animal's ⋯ options offer "Past conversations" once there is one. A tap on an
 * earlier conversation brings it back as the thread, on the same thread key the chat, its memory and its bond already read (the
 * server swaps the two); a delete (with a confirm) removes one for good. Before the migration is applied the route answers
 * `available: false`: the menu row never shows and "New conversation" behaves as it did.
 */

import {useCallback, useEffect, useRef, useState, type KeyboardEvent as ReactKeyboardEvent} from "react";
import type {PastConversation} from "@/lib/ask-animaldex/chat-history";
import type {MatchWords} from "@/lib/match-words";

type Phase = "idle" | "loading" | "loaded" | "failed";

export type PastConversationsApi = {
    items: PastConversation[];
    phase: Phase;
    /** How many the menu says there are: null while unknown, or on a server without the feature (the row is hidden either way). */
    countForMenu: number | null;
    problem: string | null;
    opening: string | null;
    reload: () => Promise<void>;
    reopen: (item: PastConversation) => Promise<unknown[] | null>;
    remove: (item: PastConversation) => Promise<void>;
};

const JSON_HEADERS = {"Content-Type": "application/json"};

/** The earlier conversations of one thread, read quietly when the chat opens and whenever `reloadKey` moves. */
export function usePastConversations(threadKey: string | null, reloadKey: number, words: Pick<MatchWords, "pastOpenFailed" | "somethingWrong">): PastConversationsApi {
    const [items, setItems] = useState<PastConversation[]>([]);
    const [phase, setPhase] = useState<Phase>("idle");
    const [available, setAvailable] = useState<boolean | null>(null);
    const [problem, setProblem] = useState<string | null>(null);
    const [opening, setOpening] = useState<string | null>(null);
    const loadedKey = useRef<string | null>(null);
    const openingRef = useRef<string | null>(null);

    const reload = useCallback(async () => {
        if (!threadKey) {
            setItems([]);
            setAvailable(null);
            setPhase("idle");
            return;
        }
        if (loadedKey.current !== threadKey) {
            loadedKey.current = threadKey;
            setItems([]);
            setAvailable(null);
            setProblem(null);
        }
        setPhase((current) => (current === "loaded" ? current : "loading"));
        try {
            const response = await fetch(`/api/ask/history?past=${encodeURIComponent(threadKey)}`, {headers: {Accept: "application/json"}, cache: "no-store"});
            const payload = response.ok ? await response.json() as {available?: boolean; conversations?: PastConversation[]} : null;
            if (loadedKey.current !== threadKey) return;
            if (!payload) throw new Error("unavailable");
            if (!payload.available) {
                setItems([]);
                setAvailable(false);
            } else {
                setItems(Array.isArray(payload.conversations) ? [...payload.conversations].sort((a, b) => b.lastAt - a.lastAt) : []);
                setAvailable(true);
            }
            setPhase("loaded");
        } catch {
            if (loadedKey.current !== threadKey) return;
            setPhase((current) => (current === "loaded" ? current : "failed"));
        }
    }, [threadKey]);

    useEffect(() => {
        void reload();
    }, [reload, reloadKey]);

    const reopen = useCallback(async (item: PastConversation): Promise<unknown[] | null> => {
        if (!threadKey || openingRef.current) return null;
        openingRef.current = item.id;
        setOpening(item.id);
        setProblem(null);
        try {
            const response = await fetch("/api/ask/history", {method: "POST", headers: JSON_HEADERS, body: JSON.stringify({action: "reopen", thread: threadKey, conversation: item.id})});
            const payload = await response.json().catch(() => null) as {ok?: boolean; available?: boolean; messages?: unknown[]; error?: string} | null;
            if (response.status === 404 || payload?.error === "conversation_not_found") {
                setItems((current) => current.filter((candidate) => candidate.id !== item.id));
                setProblem(words.pastOpenFailed);
                return null;
            }
            if (!response.ok || payload?.ok !== true || payload.available !== true) throw new Error(String(response.status));
            return Array.isArray(payload.messages) ? payload.messages : [];
        } catch {
            setProblem(words.pastOpenFailed);
            return null;
        } finally {
            openingRef.current = null;
            setOpening(null);
        }
    }, [threadKey, words.pastOpenFailed]);

    const remove = useCallback(async (item: PastConversation) => {
        if (!threadKey) return;
        setProblem(null);
        try {
            const response = await fetch("/api/ask/history", {method: "POST", headers: JSON_HEADERS, body: JSON.stringify({action: "deletePast", thread: threadKey, conversation: item.id})});
            const payload = await response.json().catch(() => null) as {ok?: boolean} | null;
            // A conversation another device already deleted is gone either way.
            if (response.status !== 404 && (!response.ok || payload?.ok !== true)) throw new Error(String(response.status));
            setItems((current) => current.filter((candidate) => candidate.id !== item.id));
        } catch {
            setProblem(words.somethingWrong);
        }
    }, [threadKey, words.somethingWrong]);

    return {items, phase, countForMenu: available === true ? items.length : null, problem, opening, reload, reopen, remove};
}

const FOCUSABLE = 'a[href], button:not([disabled]), input:not([disabled]), textarea:not([disabled]), select:not([disabled]), [tabindex]:not([tabindex="-1"])';

function when(at: number, locale: string): string {
    try {
        return new Intl.DateTimeFormat(locale, {dateStyle: "medium", timeStyle: "short"}).format(new Date(at));
    } catch {
        return new Date(at).toLocaleString();
    }
}

/** The list: newest first, each with its first line, when it last was, and how many messages. A tap brings it back; the bin deletes it. */
export default function PastConversationsSheet({api, words, locale, onReopened, onClose}: {
    api: PastConversationsApi;
    words: MatchWords;
    locale: string;
    /** The thread the server now holds, once one is brought back (the chat makes it its own and the sheet goes). */
    onReopened: (rows: unknown[]) => void;
    onClose: () => void;
}) {
    const [pendingDelete, setPendingDelete] = useState<PastConversation | null>(null);
    const panelRef = useRef<HTMLDivElement | null>(null);
    useEffect(() => {
        const previous = document.activeElement as HTMLElement | null;
        panelRef.current?.focus();
        void api.reload();
        return () => {
            window.setTimeout(() => previous?.focus?.(), 0);
        };
        // Read again each time it opens.
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, []);
    const onKeyDown = (event: ReactKeyboardEvent<HTMLDivElement>) => {
        if (event.key === "Escape") {
            event.stopPropagation();
            if (pendingDelete) setPendingDelete(null);
            else onClose();
            return;
        }
        if (event.key !== "Tab") return;
        const panel = panelRef.current;
        if (!panel) return;
        const focusable = Array.from(panel.querySelectorAll<HTMLElement>(FOCUSABLE));
        if (focusable.length === 0) {
            event.preventDefault();
            panel.focus();
            return;
        }
        const first = focusable[0];
        const last = focusable[focusable.length - 1];
        const active = document.activeElement;
        if (event.shiftKey && (active === first || active === panel)) {
            event.preventDefault();
            last.focus();
        } else if (!event.shiftKey && active === last) {
            event.preventDefault();
            first.focus();
        }
    };
    const open = async (item: PastConversation) => {
        const rows = await api.reopen(item);
        if (rows) onReopened(rows);
    };
    const empty = api.items.length === 0;
    return (
        <div className="fixed inset-0 z-[90] flex items-end justify-center bg-black/65 sm:items-center" onClick={onClose} role="presentation">
            <div
                ref={panelRef}
                role="dialog"
                aria-modal="true"
                aria-label={words.pastConversations}
                tabIndex={-1}
                onKeyDown={onKeyDown}
                onClick={(event) => event.stopPropagation()}
                className="relative flex max-h-[84svh] w-full max-w-md flex-col border-t border-white/12 bg-[#0b0b0b] pb-[env(safe-area-inset-bottom,0px)] font-sans outline-none sm:border"
                data-testid="past-conversations"
            >
                <div className="flex shrink-0 items-center gap-3 px-5 pb-2 pt-4">
                    <h2 className="min-w-0 flex-1 truncate font-display text-[17px] font-bold leading-6 text-white">{words.pastConversations}</h2>
                    <button type="button" onClick={onClose} className="inline-flex min-h-11 items-center px-1 text-[15px] font-semibold text-primary-300 hover:text-primary-200" data-testid="past-conversations-done">{words.done}</button>
                </div>
                <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain">
                    {empty && (api.phase === "idle" || api.phase === "loading") ? (
                        <div className="grid place-items-center px-8 py-12" role="status" aria-label={words.pastConversations} data-testid="past-conversations-loading">
                            <span aria-hidden="true" className="h-5 w-5 animate-spin rounded-full border-2 border-white/25 border-t-white motion-reduce:animate-none" />
                        </div>
                    ) : empty ? (
                        <div className="flex flex-col items-center gap-3 px-8 py-12 text-center" data-testid={api.phase === "failed" ? "past-conversations-failed" : "past-conversations-none"}>
                            <p className="text-[15px] leading-6 text-white/65">{api.phase === "failed" ? words.pastLoadFailed : words.pastNone}</p>
                            {api.phase === "failed" ? (
                                <button type="button" onClick={() => void api.reload()} className="min-h-11 px-3 text-[15px] font-semibold text-primary-300 hover:text-primary-200" data-testid="past-conversations-retry">{words.tryAgain}</button>
                            ) : null}
                        </div>
                    ) : (
                        <ul className={`m-0 list-none p-0 ${api.opening ? "pointer-events-none opacity-70" : ""}`}>
                            {api.items.map((item) => (
                                <li key={item.id} className="flex items-stretch border-b border-white/[0.08]" data-testid="past-conversation">
                                    <button
                                        type="button"
                                        onClick={() => void open(item)}
                                        className="flex min-w-0 flex-1 items-center gap-3 py-3 pl-5 pr-2 text-left transition-colors hover:bg-white/[0.04] active:bg-white/[0.07]"
                                    >
                                        <span className="min-w-0 flex-1">
                                            <span className="line-clamp-2 block text-[16px] leading-[22px] text-white">{item.line ?? "…"}</span>
                                            <span className="mt-1.5 flex items-center gap-2.5 text-[12px] leading-4 text-white/45">
                                                <span>{when(item.lastAt, locale)}</span>
                                                <span className="inline-flex items-center gap-1">
                                                    <svg viewBox="0 0 16 16" className="h-3 w-3" fill="none" stroke="currentColor" strokeWidth={1.5} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M3 3.5h10v7H7.5L5 13v-2.5H3Z" /></svg>
                                                    {item.messageCount}
                                                </span>
                                            </span>
                                        </span>
                                        {api.opening === item.id
                                            ? <span aria-hidden="true" className="h-4 w-4 shrink-0 animate-spin rounded-full border-2 border-white/25 border-t-white motion-reduce:animate-none" />
                                            : <span aria-hidden="true" className="shrink-0 text-[16px] text-white/40">›</span>}
                                    </button>
                                    <button
                                        type="button"
                                        onClick={() => setPendingDelete(item)}
                                        aria-label={words.delete}
                                        title={words.delete}
                                        className="grid w-12 shrink-0 place-items-center text-white/45 transition-colors hover:text-white"
                                        data-testid="past-conversation-delete"
                                    >
                                        <svg viewBox="0 0 20 20" className="h-[18px] w-[18px]" fill="none" stroke="currentColor" strokeWidth={1.6} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M4.5 6h11M8 6V4.2h4V6m-6 0 .6 9.3h6.8L14 6" /></svg>
                                    </button>
                                </li>
                            ))}
                        </ul>
                    )}
                    {api.problem ? <p className="px-5 py-3 text-[12px] leading-4 text-white/60" role="status" data-testid="past-conversations-problem">{api.problem}</p> : null}
                </div>
                {pendingDelete ? (
                    <div className="absolute inset-0 z-10 flex items-end justify-center bg-black/55 sm:items-center" onClick={() => setPendingDelete(null)} role="presentation">
                        <div role="alertdialog" aria-modal="true" aria-label={words.pastDeleteTitle} onClick={(event) => event.stopPropagation()} className="w-full max-w-sm border-t border-white/12 bg-[#141414] px-5 pb-5 pt-4 sm:border" data-testid="past-conversation-confirm">
                            <p className="text-[16px] font-bold leading-6 text-white">{words.pastDeleteTitle}</p>
                            <p className="mt-1 text-[14px] leading-5 text-white/65">{words.pastDeleteBody}</p>
                            <div className="mt-4 flex gap-2">
                                <button
                                    type="button"
                                    onClick={() => {
                                        const item = pendingDelete;
                                        setPendingDelete(null);
                                        void api.remove(item);
                                    }}
                                    className="rounded-full bg-red-500/90 px-4 py-2 text-[14px] font-bold text-white hover:bg-red-400"
                                    data-testid="past-conversation-confirm-delete"
                                >
                                    {words.delete}
                                </button>
                                <button type="button" onClick={() => setPendingDelete(null)} className="rounded-full border border-white/20 px-4 py-2 text-[14px] font-semibold text-white hover:bg-white/[0.06]">{words.cancel}</button>
                            </div>
                        </div>
                    </div>
                ) : null}
            </div>
        </div>
    );
}
