"use client";

/**
 * The chat's own Search view (the owner, 2026-12-18: "the search should open up its own view"). The side menu's search icon
 * opens it over the whole chat, no longer a field unfolding above the list: a close button, its own focused field, and the
 * results under it, their animals (matched on name, kind and last line) as the same rows the menu lists, alive first and the
 * gone under their quiet header. Empty field: every animal, as the menu lists them. A pick opens that animal's chat;
 * Escape or the close button goes back to the menu, with the search icon focused again.
 *
 * It is a modal view of its own: focus moves into the field, Tab stays inside, reduced motion: no slide. Every word on it
 * is one the menu already has (no new string).
 */

import {useEffect, useMemo, useRef, useState, type KeyboardEvent as ReactKeyboardEvent, type ReactNode, type RefObject} from "react";
import AppIcon from "@/app/[locale]/(authenticated)/app/_components/app-icon";
import type {CompanionsChatEntry} from "@/app/[locale]/(authenticated)/app/companions/companions-chat";
import type {ArkCaptureLifeStatus} from "@/lib/ark-capture-lives";
import type {CompanionWords} from "@/lib/companion-bond";
import {chatListMatches, splitChatList} from "@/lib/chat-list-order";

const FOCUSABLE = 'a[href], button:not([disabled]), input:not([disabled]), textarea:not([disabled]), select:not([disabled]), [tabindex]:not([tabindex="-1"])';

export default function ChatSearchView({entries, words, lifeStatusOf, rowFor, viewRef, onBack}: {
    entries: CompanionsChatEntry[];
    words: CompanionWords;
    /** An entry's alive or gone status (the menu's own, from the Ark's lives). */
    lifeStatusOf: (entry: CompanionsChatEntry) => ArkCaptureLifeStatus | null | undefined;
    /** One of the menu's rows; picking it opens that animal. */
    rowFor: (entry: CompanionsChatEntry) => ReactNode;
    /** The view's own container, so the menu's Tab trap can follow focus into it. */
    viewRef: RefObject<HTMLDivElement | null>;
    onBack: () => void;
}) {
    const nav = words.ark.appNav;
    const fieldRef = useRef<HTMLInputElement | null>(null);
    const [query, setQuery] = useState("");
    const needle = query.trim();

    // Straight into the field, as a search page opens.
    useEffect(() => {
        fieldRef.current?.focus();
    }, []);

    const shown = useMemo(
        () => (needle ? entries.filter(({row, line}) => chatListMatches(needle, {displayName: row.displayName, animal: row.animal, line: line.text})) : entries),
        [entries, needle]
    );
    const {alive, gone} = useMemo(() => splitChatList(shown, lifeStatusOf), [shown, lifeStatusOf]);

    const onKeyDown = (event: ReactKeyboardEvent<HTMLDivElement>) => {
        // Everything typed here stays here: the menu behind it must not hear Escape or Tab.
        event.stopPropagation();
        if (event.key === "Escape") {
            event.preventDefault();
            onBack();
            return;
        }
        if (event.key !== "Tab") return;
        const view = viewRef.current;
        if (!view) return;
        const focusable = Array.from(view.querySelectorAll<HTMLElement>(FOCUSABLE)).filter((node) => node.offsetParent !== null || node === document.activeElement);
        if (focusable.length === 0) {
            event.preventDefault();
            view.focus();
            return;
        }
        const first = focusable[0];
        const last = focusable[focusable.length - 1];
        const active = document.activeElement;
        if (event.shiftKey && (active === first || active === view)) {
            event.preventDefault();
            last.focus();
        } else if (!event.shiftKey && active === last) {
            event.preventDefault();
            first.focus();
        }
    };

    const heading = (text: string, testId: string) => (
        <h3 className="px-4 pb-1 pt-4 text-[15px] font-normal text-white/60" data-testid={testId}>{text}</h3>
    );

    return (
        // Over the menu and the chat; on a desktop the app's own sidebar stays.
        <div
            ref={viewRef}
            role="dialog"
            aria-modal="true"
            aria-label={nav.searchAnimals}
            tabIndex={-1}
            onKeyDown={onKeyDown}
            className="side-menu-search-in fixed inset-0 z-[80] flex flex-col bg-[#0b0b0b] pt-[env(safe-area-inset-top,0px)] outline-none lg:left-[17rem]"
            data-testid="chat-search-view"
        >
            <div className="mx-auto flex h-14 w-full max-w-[640px] shrink-0 items-center gap-2 px-2">
                <button
                    type="button"
                    onClick={onBack}
                    aria-label={nav.close}
                    className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-white/10 text-white transition-colors hover:bg-white/15"
                    data-testid="chat-search-back"
                >
                    <AppIcon name="close" className="h-4 w-4" />
                </button>
                <input
                    ref={fieldRef}
                    type="search"
                    value={query}
                    onChange={(event) => setQuery(event.target.value)}
                    placeholder={nav.searchAnimals}
                    aria-label={nav.searchAnimals}
                    autoComplete="off"
                    enterKeyHint="search"
                    className="h-11 min-w-0 flex-1 rounded-full border border-white/10 bg-white/[0.06] px-4 text-[16px] text-white outline-none placeholder:text-white/40 focus:border-primary-400/60"
                    data-testid="chat-search-field"
                />
            </div>
            <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain pb-[calc(1rem+env(safe-area-inset-bottom,0px))]">
                <div className="mx-auto w-full max-w-[640px] px-2">
                    {alive.length > 0 ? (
                        <section aria-label={words.list.recents ?? "Recents"} data-testid="chat-search-alive">
                            {heading(words.list.recents ?? "Recents", "chat-search-recents")}
                            {alive.map(rowFor)}
                        </section>
                    ) : null}
                    {gone.length > 0 ? (
                        <section aria-label={words.ark.lives.goneShort} data-testid="chat-search-gone">
                            {heading(words.ark.lives.goneShort, "chat-search-gone-header")}
                            {gone.map(rowFor)}
                        </section>
                    ) : null}
                    {needle && shown.length === 0 ? <p className="px-4 pt-4 text-[15px] text-white/60" role="status">{nav.nothingMatches}</p> : null}
                </div>
            </div>
        </div>
    );
}
