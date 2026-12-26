"use client";

/**
 * The chat's side menu (the owner, 2026-12-18, after ChatGPT and the Claude app; the chat's options are the ⋯ popover at the
 * top right, beside New conversation, so the menu holds their animals' chats only). From the top:
 *
 *   Recents   their animals still here, newest first, ten of them and ten more with each "Show more": the animal's name alone and the Ark glyph (no words: its
 *             word is the glyph's label), the open one marked, an unread dot
 *   Gone      the animals that are gone, a quiet header, ten of them in the same way; their chat stays openable
 *
 * The search icon in the header (or a pull down from the top of the list) opens the search as a view of its own, with the rest
 * of their animals. No place rows (the tab bar, the profile's icons and the Ark pill reach the places). It slides in from the
 * left (a swipe right on the chat on a touch screen, or the hamburger top left), and goes with a tap past it, Escape, a swipe
 * left, or a pick. It is a modal dialog: focus moves in, Tab stays inside, Escape closes (the search first), and focus goes back
 * to what opened it. Reduced motion: no slide.
 */

import {useCallback, useEffect, useMemo, useRef, useState, type KeyboardEvent as ReactKeyboardEvent, type ReactNode} from "react";
import AppIcon from "@/app/[locale]/(authenticated)/app/_components/app-icon";
import {CompanionRow} from "@/app/[locale]/(authenticated)/app/companions/companion-row";
import type {CompanionsChatEntry} from "@/app/[locale]/(authenticated)/app/companions/companions-chat";
import {useArkLifeStatuses} from "@/components/ark/use-ark-lives-for";
import {useArkReturnAway} from "@/components/ark/use-ark-cards";
import {ArkReturnStackDialog, ArkWhileAwayRow} from "@/components/ark/ark-return-stack-dialog";
import {talkTargetFor} from "@/lib/ark-cards/return-stack";
import type {ArkReturnStackCard} from "@/lib/ark-cards/types";
import type {CompanionWords} from "@/lib/companion-bond";
import {chatListShown, splitChatList} from "@/lib/chat-list-order";
import ChatSearchView from "@/app/[locale]/(authenticated)/app/companions/chat-search-view";
import ShowMoreChats from "@/app/[locale]/(authenticated)/app/companions/show-more-chats";

const FOCUSABLE = 'a[href], button:not([disabled]), input:not([disabled]), textarea:not([disabled]), select:not([disabled]), [tabindex]:not([tabindex="-1"])';

/** A swipe left of this many pixels, mostly horizontal, closes the menu. */
const CLOSE_SWIPE_PX = 56;

/** A pull down of this many pixels from the top of the list, mostly vertical, opens the Search view. */
const PULL_SEARCH_PX = 84;

export default function ChatSideMenu({entries, currentId, lifeCaptureIdFor, words, locale, onPick, onClose}: {
    entries: CompanionsChatEntry[];
    currentId: string | null;
    /** The card whose alive tag a row shows (the one they talk through). */
    lifeCaptureIdFor: (entry: CompanionsChatEntry) => string | null;
    words: CompanionWords;
    locale: string;
    onPick: (speciesProfileId: string) => void;
    onClose: () => void;
}) {
    const nav = words.ark.appNav;
    const panelRef = useRef<HTMLDivElement | null>(null);
    const searchViewRef = useRef<HTMLDivElement | null>(null);
    const searchToggleRef = useRef<HTMLButtonElement | null>(null);
    const [searchOpen, setSearchOpen] = useState(false);
    // STACK-FIX: the return stack's items about all their animals, which no one animal's chat shows: a row at the top, a dialog on a tap.
    const away = useArkReturnAway({locale, enabled: true});
    const [awayStack, setAwayStack] = useState<ArkReturnStackCard | null>(null);
    const openAway = useCallback(() => setAwayStack(away.card), [away.card]);
    const closeAway = useCallback(() => setAwayStack(null), []);

    // Focus in on open, back to what opened it on close.
    useEffect(() => {
        const previous = document.activeElement as HTMLElement | null;
        panelRef.current?.focus();
        return () => {
            window.setTimeout(() => previous?.focus?.(), 0);
        };
    }, []);

    const closeSearch = useCallback(() => {
        setSearchOpen(false);
        // Back to the menu, with the icon that opened the search focused again.
        window.setTimeout(() => searchToggleRef.current?.focus(), 0);
    }, []);

    // Escape: the Search view closes first (it hears its own keys), then the menu goes. Tab stays inside the panel.
    const onKeyDown = useCallback((event: ReactKeyboardEvent<HTMLDivElement>) => {
        if (event.key === "Escape") {
            event.stopPropagation();
            if (searchOpen) closeSearch();
            else onClose();
            return;
        }
        if (event.key !== "Tab") return;
        const panel = panelRef.current;
        if (!panel) return;
        const focusable = Array.from(panel.querySelectorAll<HTMLElement>(FOCUSABLE)).filter((node) => node.offsetParent !== null || node === document.activeElement);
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
    }, [searchOpen, closeSearch, onClose]);

    // A swipe left on the panel closes it, as it came out with a swipe right.
    const touchStart = useRef<{x: number; y: number} | null>(null);
    // A pull down from the top of the list opens the Search view.
    const pullStart = useRef<{x: number; y: number} | null>(null);

    const lifeStatus = useArkLifeStatuses(useMemo(() => entries.map((entry) => lifeCaptureIdFor(entry)), [entries, lifeCaptureIdFor]));
    const lifeStatusOf = useCallback((entry: CompanionsChatEntry) => lifeStatus(lifeCaptureIdFor(entry)), [lifeStatus, lifeCaptureIdFor]);
    const {alive, gone} = useMemo(() => splitChatList(entries, lifeStatusOf), [entries, lifeStatusOf]);
    // Taps on "Show more" under each list; the menu opens anew with ten.
    const [taps, setTaps] = useState({alive: 0, gone: 0});
    const aliveShown = chatListShown(alive, taps.alive);
    const goneShown = chatListShown(gone, taps.gone);
    const showMore = (list: "alive" | "gone") => {
        // The last tap takes the button away: focus stays in the menu.
        if (!chatListShown(list === "alive" ? alive : gone, taps[list] + 1).more) panelRef.current?.focus({preventScroll: true});
        setTaps((before) => ({...before, [list]: before[list] + 1}));
    };

    const awayTarget = (item: Parameters<typeof talkTargetFor>[2]) => talkTargetFor(entries, (entry) => [entry.row.captureId, lifeCaptureIdFor(entry)], item);
    const rowFor = (entry: CompanionsChatEntry): ReactNode => (
        <CompanionRow
            key={entry.row.speciesProfileId}
            row={entry.row}
            line={entry.line}
            time={entry.time}
            locale={locale}
            words={words}
            href={null}
            onSelect={() => onPick(entry.row.speciesProfileId)}
            isCurrent={entry.row.speciesProfileId === currentId}
            lifeCaptureId={lifeCaptureIdFor(entry)}
            setting={entry.setting ?? null}
            compact
        />
    );
    const heading = (text: string, testId: string) => (
        <h3 className="px-4 pb-1 pt-4 text-[15px] font-normal text-white/60" data-testid={testId}>{text}</h3>
    );

    return (
        <div className="fixed inset-0 z-[70]" role="dialog" aria-modal="true" aria-label={nav.yourAnimals} onKeyDown={onKeyDown} data-testid="chat-side-menu">
            {/* On a desktop the app's own sidebar stays: the menu comes out of the chat's left edge. */}
            <button type="button" tabIndex={-1} aria-label={nav.close} className="side-menu-scrim-in absolute inset-0 bg-black/70 lg:left-[17rem]" onClick={onClose} data-testid="chat-side-menu-scrim" />
            <div
                ref={panelRef}
                tabIndex={-1}
                onTouchStart={(event) => {
                    const touch = event.touches[0];
                    touchStart.current = touch ? {x: touch.clientX, y: touch.clientY} : null;
                }}
                onTouchEnd={(event) => {
                    const start = touchStart.current;
                    touchStart.current = null;
                    const touch = event.changedTouches[0];
                    if (!start || !touch) return;
                    const dx = touch.clientX - start.x;
                    const dy = touch.clientY - start.y;
                    if (dx <= -CLOSE_SWIPE_PX && Math.abs(dy) < Math.abs(dx) * 0.6) onClose();
                }}
                className="side-menu-in absolute inset-y-0 left-0 flex w-[86vw] max-w-[340px] flex-col border-r border-white/10 bg-[#0b0b0b] pt-[env(safe-area-inset-top,0px)] shadow-[12px_0_40px_rgba(0,0,0,0.45)] outline-none lg:left-[17rem]"
            >
                <div className="flex h-14 shrink-0 items-center gap-1 pl-4 pr-2">
                    <h2 className="min-w-0 flex-1 truncate font-display text-[20px] font-bold leading-6 text-white">AnimalDex</h2>
                    <button
                        type="button"
                        ref={searchToggleRef}
                        onClick={() => setSearchOpen(true)}
                        aria-label={nav.searchAnimals}
                        aria-haspopup="dialog"
                        className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-white/10 text-white transition-colors hover:bg-white/15"
                        data-testid="chat-side-menu-search-toggle"
                    >
                        <AppIcon name="search" className="h-[18px] w-[18px]" />
                    </button>
                    <button type="button" onClick={onClose} aria-label={nav.close} className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-white/10 text-white transition-colors hover:bg-white/15" data-testid="chat-side-menu-close">
                        <AppIcon name="close" className="h-4 w-4" />
                    </button>
                </div>
                <div
                    className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-2 pb-[calc(1rem+env(safe-area-inset-bottom,0px))]"
                    onTouchStart={(event) => {
                        const touch = event.touches[0];
                        pullStart.current = touch && event.currentTarget.scrollTop <= 0 ? {x: touch.clientX, y: touch.clientY} : null;
                    }}
                    onTouchEnd={(event) => {
                        const start = pullStart.current;
                        pullStart.current = null;
                        const touch = event.changedTouches[0];
                        if (!start || !touch) return;
                        const dx = touch.clientX - start.x;
                        const dy = touch.clientY - start.y;
                        if (dy >= PULL_SEARCH_PX && Math.abs(dx) < dy * 0.5) setSearchOpen(true);
                    }}
                >
                    <ArkWhileAwayRow card={away.card} words={words.ark.cards} onOpen={openAway} />
                    {alive.length > 0 ? (
                        <section aria-label={words.list.recents ?? "Recents"} data-testid="chat-menu-alive">
                            {heading(words.list.recents ?? "Recents", "chat-menu-recents")}
                            {aliveShown.rows.map(rowFor)}
                            {aliveShown.more ? <ShowMoreChats label={nav.showMore} onClick={() => showMore("alive")} testId="chat-menu-show-more" /> : null}
                        </section>
                    ) : null}
                    {gone.length > 0 ? (
                        <section aria-label={words.ark.lives.goneShort} data-testid="chat-menu-gone">
                            {heading(words.ark.lives.goneShort, "chat-menu-gone-header")}
                            {goneShown.rows.map(rowFor)}
                            {goneShown.more ? <ShowMoreChats label={nav.showMore} onClick={() => showMore("gone")} testId="chat-menu-show-more-gone" /> : null}
                        </section>
                    ) : null}
                </div>
            </div>
            {awayStack ? (
                <ArkReturnStackDialog
                    card={awayStack}
                    words={words.ark.cards}
                    locale={locale}
                    canTalk={(item) => awayTarget(item) !== null}
                    onTalk={(item) => {
                        const entry = awayTarget(item);
                        if (entry) onPick(entry.row.speciesProfileId);
                    }}
                    onSeen={() => away.seen(awayStack)}
                    onClose={closeAway}
                />
            ) : null}
            {searchOpen ? (
                <ChatSearchView recents={[...alive, ...gone]} all={entries} words={words} rowFor={rowFor} viewRef={searchViewRef} onBack={closeSearch} />
            ) : null}
        </div>
    );
}
