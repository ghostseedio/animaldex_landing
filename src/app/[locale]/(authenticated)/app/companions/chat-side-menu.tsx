"use client";

/**
 * The chat's one side menu (the owner, 2026-12-18, after ChatGPT: "the ••• top left, New conversation its own button top
 * right, and merge the popover with the animal chats list so we have the options at the top and the list of previous
 * chats underneath, all in a side menu"). It replaces both the chat's ••• dropdown and Talk's animal switcher
 * (3.4 round 3, R8). From the top:
 *
 *   the chat's options    what the ••• popover held, but New conversation: name it, start a debate, ask another animal
 *                         (each only where it applies), then one Settings row that folds how the two of you talk
 *   Recents               their animals still here, newest first, each with its alive tag, the open one marked
 *   Gone                  the animals that are gone, a quiet header and the same rows (their chat stays openable)
 *
 * A small search icon in the header unfolds a field above the list (no bar in sight until asked for). It slides in from
 * the left (an edge swipe on a touch screen, or the ••• top left), and goes with a tap past it, Escape, a swipe left, or a
 * pick. It is a modal dialog: focus moves in, Tab stays inside, Escape closes (the search first), and focus goes back to
 * what opened it. Reduced motion: no slide.
 */

import {useCallback, useEffect, useId, useMemo, useRef, useState, type KeyboardEvent as ReactKeyboardEvent, type ReactNode} from "react";
import AppIcon from "@/app/[locale]/(authenticated)/app/_components/app-icon";
import {CompanionRow} from "@/app/[locale]/(authenticated)/app/companions/companion-row";
import type {CompanionsChatEntry} from "@/app/[locale]/(authenticated)/app/companions/companions-chat";
import {useArkLifeStatuses} from "@/components/ark/use-ark-lives-for";
import type {AskMenuItem} from "@/components/ask-animaldex/ask-messenger";
import type {CompanionWords} from "@/lib/companion-bond";
import {chatListMatches, splitChatList} from "@/lib/chat-list-order";

const FOCUSABLE = 'a[href], button:not([disabled]), input:not([disabled]), textarea:not([disabled]), select:not([disabled]), [tabindex]:not([tabindex="-1"])';

/** A swipe left of this many pixels, mostly horizontal, closes the menu. */
const CLOSE_SWIPE_PX = 56;

function Chevron({up}: {up: boolean}) {
    return (
        <svg width="12" height="12" viewBox="0 0 12 12" fill="none" aria-hidden="true" className="shrink-0 text-white/50">
            <path d={up ? "m2.5 7.5 3.5-3.5 3.5 3.5" : "M2.5 4.5 6 8l3.5-3.5"} stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
    );
}

function Switch({on}: {on: boolean}) {
    return (
        <span aria-hidden="true" className={`relative h-5 w-9 shrink-0 rounded-full transition-colors motion-reduce:transition-none ${on ? "bg-primary-400" : "bg-white/15"}`}>
            <span className={`absolute top-0.5 h-4 w-4 rounded-full bg-white transition-all motion-reduce:transition-none ${on ? "left-[18px]" : "left-0.5"}`} />
        </span>
    );
}

/** One of the chat's rows: an action, or a switch that applies at once and keeps the menu open. */
function OptionRow({item, indented = false, onRun}: {item: AskMenuItem; indented?: boolean; onRun: (item: AskMenuItem) => void}) {
    const isSwitch = item.checked !== undefined;
    return (
        <button
            type="button"
            role={isSwitch ? "switch" : undefined}
            aria-checked={isSwitch ? item.checked : undefined}
            disabled={item.disabled}
            onClick={() => onRun(item)}
            className={`flex w-full items-center gap-3.5 rounded-card px-3.5 text-left text-white transition-colors hover:bg-white/[0.06] active:bg-white/10 disabled:opacity-40 ${indented ? "min-h-12 pl-10 text-[15px]" : "min-h-[52px] text-[17px]"}`}
            data-testid="chat-menu-option"
        >
            {item.icon ? <span className="grid h-6 w-6 shrink-0 place-items-center text-white/80 [&>svg]:h-5 [&>svg]:w-5">{item.icon}</span> : null}
            <span className="min-w-0 flex-1 py-2">
                <span className="block leading-snug">{item.label}</span>
                {item.detail ? <span className="mt-0.5 block text-[12px] leading-4 text-white/50">{item.detail}</span> : null}
            </span>
            {isSwitch ? <Switch on={item.checked === true} /> : null}
        </button>
    );
}

export default function ChatSideMenu({entries, currentId, lifeCaptureIdFor, words, locale, options, settings, settingsLabel, onPick, onClose}: {
    entries: CompanionsChatEntry[];
    currentId: string | null;
    /** The card whose alive tag a row shows (the one they talk through). */
    lifeCaptureIdFor: (entry: CompanionsChatEntry) => string | null;
    words: CompanionWords;
    locale: string;
    /** The chat's own rows at the top; none where it has none. */
    options: AskMenuItem[];
    /** Folded under one Settings row. */
    settings: AskMenuItem[];
    settingsLabel: string;
    onPick: (speciesProfileId: string) => void;
    onClose: () => void;
}) {
    const nav = words.ark.appNav;
    const panelRef = useRef<HTMLDivElement | null>(null);
    const searchRef = useRef<HTMLInputElement | null>(null);
    const [query, setQuery] = useState("");
    const [searchOpen, setSearchOpen] = useState(false);
    const [settingsOpen, setSettingsOpen] = useState(false);
    const searchId = useId();
    const settingsId = useId();
    const needle = query.trim();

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
        setQuery("");
    }, []);

    // Escape: the search folds first, then the menu goes. Tab stays inside the panel.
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

    const lifeStatus = useArkLifeStatuses(useMemo(() => entries.map((entry) => lifeCaptureIdFor(entry)), [entries, lifeCaptureIdFor]));
    const shown = useMemo(
        () => (needle ? entries.filter(({row, line}) => chatListMatches(needle, {displayName: row.displayName, animal: row.animal, line: line.text})) : entries),
        [entries, needle]
    );
    const {alive, gone} = useMemo(() => splitChatList(shown, (entry) => lifeStatus(lifeCaptureIdFor(entry))), [shown, lifeStatus, lifeCaptureIdFor]);

    const run = useCallback((item: AskMenuItem) => {
        // A switch, or one that plays or flips something right here, leaves the menu open; the rest close it first,
        // and whatever they open opens once it has gone (as the ••• dropdown did).
        if (item.keepsOpen || item.checked !== undefined) {
            item.onSelect();
            return;
        }
        onClose();
        window.setTimeout(item.onSelect, 0);
    }, [onClose]);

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
                        onClick={() => {
                            if (searchOpen) {
                                closeSearch();
                            } else {
                                setSearchOpen(true);
                                window.setTimeout(() => searchRef.current?.focus(), 0);
                            }
                        }}
                        aria-label={nav.searchAnimals}
                        aria-expanded={searchOpen}
                        aria-controls={searchId}
                        className={`grid h-10 w-10 shrink-0 place-items-center rounded-full text-white transition-colors hover:bg-white/15 ${searchOpen ? "bg-white/15" : "bg-white/10"}`}
                        data-testid="chat-side-menu-search-toggle"
                    >
                        <AppIcon name="search" className="h-[18px] w-[18px]" />
                    </button>
                    <button type="button" onClick={onClose} aria-label={nav.close} className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-white/10 text-white transition-colors hover:bg-white/15" data-testid="chat-side-menu-close">
                        <AppIcon name="close" className="h-4 w-4" />
                    </button>
                </div>
                {searchOpen ? (
                    <div id={searchId} className="side-menu-search-in shrink-0 px-4 pb-2" data-testid="chat-side-menu-search">
                        <input
                            ref={searchRef}
                            type="search"
                            value={query}
                            onChange={(event) => setQuery(event.target.value)}
                            placeholder={nav.searchAnimals}
                            aria-label={nav.searchAnimals}
                            className="h-11 w-full rounded-card border border-white/10 bg-white/[0.06] px-4 text-[15px] text-white outline-none placeholder:text-white/40 focus:border-primary-400/60"
                            data-testid="chat-side-menu-search-field"
                        />
                    </div>
                ) : null}
                <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-2 pb-[calc(1rem+env(safe-area-inset-bottom,0px))]">
                    {!needle && (options.length > 0 || settings.length > 0) ? (
                        <div data-testid="chat-menu-options">
                            {options.map((item) => <OptionRow key={item.label} item={item} onRun={run} />)}
                            {settings.length > 0 ? (
                                <>
                                    <button
                                        type="button"
                                        onClick={() => setSettingsOpen((open) => !open)}
                                        aria-expanded={settingsOpen}
                                        aria-controls={settingsId}
                                        className="flex min-h-[52px] w-full items-center gap-3.5 rounded-card px-3.5 text-left text-[17px] text-white transition-colors hover:bg-white/[0.06] active:bg-white/10"
                                        data-testid="chat-menu-settings"
                                    >
                                        <span className="grid h-6 w-6 shrink-0 place-items-center text-white/80">
                                            <AppIcon name="settings" className="h-5 w-5" />
                                        </span>
                                        <span className="min-w-0 flex-1 py-2">{settingsLabel}</span>
                                        <Chevron up={settingsOpen} />
                                    </button>
                                    {settingsOpen ? (
                                        <div id={settingsId} data-testid="chat-menu-settings-rows">
                                            {settings.map((item) => <OptionRow key={item.label} item={item} indented onRun={run} />)}
                                        </div>
                                    ) : null}
                                </>
                            ) : null}
                            <div aria-hidden="true" className="mx-3.5 mb-1 mt-3 border-t border-white/[0.08]" />
                        </div>
                    ) : null}
                    {alive.length > 0 ? (
                        <section aria-label={words.list.recents ?? "Recents"} data-testid="chat-menu-alive">
                            {heading(words.list.recents ?? "Recents", "chat-menu-recents")}
                            {alive.map(rowFor)}
                        </section>
                    ) : null}
                    {gone.length > 0 ? (
                        <section aria-label={words.ark.lives.goneShort} data-testid="chat-menu-gone">
                            {heading(words.ark.lives.goneShort, "chat-menu-gone-header")}
                            {gone.map(rowFor)}
                        </section>
                    ) : null}
                    {needle && shown.length === 0 ? <p className="px-4 pt-4 text-[15px] text-white/60" role="status">{nav.nothingMatches}</p> : null}
                </div>
            </div>
        </div>
    );
}
