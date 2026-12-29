"use client";

/**
 * Your own Profile's top bar (the owner, 2026-12-18, as iOS; it was a grouped list of rows under the header, C34-PROFILE): the Ark
 * is a glass chip at the top left, the sailboat and how many of your animals are alive in it (the number hides while it is unknown;
 * the chip still opens the Ark); Messages is an icon beside the three dots, with the unread count; Missions, Notifications (the
 * web's only way to the inbox on a phone; the iOS bell has no web twin) and "Your shop & earnings" (the available balance as its
 * value) live in the ••• menu with Settings. Someone else's profile keeps its own bar.
 */

import {useCallback, useEffect, useId, useRef, useState, type KeyboardEvent as ReactKeyboardEvent, type ReactNode} from "react";
import Link from "@/app/[locale]/_components/link";
import AppIcon from "@/app/[locale]/(authenticated)/app/_components/app-icon";
import {useAppShellChrome} from "@/app/[locale]/(authenticated)/app/_components/app-shell-chrome";
import SeasonPlace from "@/components/season/season-gate";
import {APP_NAV_WORDS_EN, type AppNavWords} from "@/lib/app-nav-words";
import {fillPluralWords} from "@/lib/plural-words";
import {PROFILE_34_WORDS_EN, type Profile34Words} from "@/lib/profile-34";

function ArkIcon() {
    return (
        <svg viewBox="0 0 24 24" className="h-[18px] w-[18px]" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <path d="M3 14h18l-2.5 5h-13Z" />
            <path d="M7 14v-4h10v4M12 10V5m0 0 4 2.5" />
        </svg>
    );
}

function ShopIcon() {
    return (
        <svg viewBox="0 0 24 24" className="h-[18px] w-[18px]" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <path d="M4 9.5 5.5 4h13L20 9.5" />
            <path d="M4 9.5h16v1a3 3 0 0 1-5.33 1.9A3 3 0 0 1 12 13.5a3 3 0 0 1-2.67-1.1A3 3 0 0 1 4 10.5Z" />
            <path d="M5.5 13v7h13v-7" />
        </svg>
    );
}

function SettingsIcon() {
    return (
        <svg viewBox="0 0 24 24" className="h-[18px] w-[18px]" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <circle cx="12" cy="12" r="3" />
            <path d="M19.4 15a1.7 1.7 0 0 0 .3 1.9l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.9-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.9.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.9 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.9l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.9.3h0a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5h0a1.7 1.7 0 0 0 1.9-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.9v0a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1Z" />
        </svg>
    );
}

const ROUND = "relative grid h-11 w-11 shrink-0 place-items-center rounded-full bg-white/[0.1] text-white transition-colors hover:bg-white/[0.14]";

function MenuRow({href, icon, title, value, testId, onNavigate}: {href: string; icon: ReactNode; title: string; value?: string | null; testId: string; onNavigate: () => void}) {
    return (
        <Link href={href} role="menuitem" onClick={onNavigate} className="flex min-h-12 items-center gap-3 px-3.5 text-[15px] text-white transition-colors hover:bg-white/[0.06] focus-visible:bg-white/[0.08] focus-visible:outline-none" data-testid={testId}>
            <span className="grid h-6 w-6 shrink-0 place-items-center text-white/80">{icon}</span>
            <span className="min-w-0 flex-1 truncate">{title}</span>
            {value ? <span className="shrink-0 text-[13px] text-white/55">{value}</span> : null}
        </Link>
    );
}

export default function ProfileOwnTopBar({localePrefix, words = APP_NAV_WORDS_EN, profileWords = PROFILE_34_WORDS_EN, settingsLabel, alive = null, earnings = null, locale = "en"}: {
    localePrefix: string;
    words?: AppNavWords;
    profileWords?: Profile34Words;
    /** "Settings and activity": the ••• menu's name. */
    settingsLabel: string;
    /** Your animals alive in the Ark now; null when unread. */
    alive?: number | null;
    /** Your available earnings, formatted; null when none. */
    earnings?: string | null;
    locale?: string;
}) {
    const {unreadCount, unreadMessageCount} = useAppShellChrome();
    const [open, setOpen] = useState(false);
    const rootRef = useRef<HTMLDivElement | null>(null);
    const buttonRef = useRef<HTMLButtonElement | null>(null);
    const menuId = useId();
    const close = useCallback((restoreFocus = false) => {
        setOpen(false);
        if (restoreFocus) window.setTimeout(() => buttonRef.current?.focus(), 0);
    }, []);
    useEffect(() => {
        if (!open) return undefined;
        const onPointer = (event: PointerEvent) => {
            if (!rootRef.current?.contains(event.target as Node)) setOpen(false);
        };
        window.addEventListener("pointerdown", onPointer);
        // Focus the first row, as a menu opens.
        window.setTimeout(() => rootRef.current?.querySelector<HTMLElement>('[role="menuitem"]')?.focus(), 0);
        return () => window.removeEventListener("pointerdown", onPointer);
    }, [open]);
    const onKeyDown = (event: ReactKeyboardEvent<HTMLDivElement>) => {
        if (!open) return;
        if (event.key === "Escape") {
            event.stopPropagation();
            close(true);
            return;
        }
        if (event.key !== "ArrowDown" && event.key !== "ArrowUp" && event.key !== "Home" && event.key !== "End") return;
        const items = Array.from(rootRef.current?.querySelectorAll<HTMLElement>('[role="menuitem"]') ?? []);
        if (items.length === 0) return;
        event.preventDefault();
        const at = items.indexOf(document.activeElement as HTMLElement);
        const next = event.key === "Home" ? 0 : event.key === "End" ? items.length - 1 : event.key === "ArrowDown" ? (at + 1) % items.length : (at - 1 + items.length) % items.length;
        items[next].focus();
    };
    const aliveText = alive !== null && alive > 0 ? fillPluralWords(profileWords.rowArkValue, {n: alive}, locale) : null;
    const messagesLabel = unreadMessageCount > 0 ? `${words.messages}, ${unreadMessageCount}` : words.messages;
    return (
        <div className="flex w-full items-center gap-2" data-testid="profile-own-bar">
            {/* The Ark: the sailboat and how many of your animals are alive; the number hides while it is unknown. */}
            <Link
                href={`${localePrefix}/ark`}
                aria-label={aliveText ? `${words.ark}, ${aliveText}` : words.ark}
                className="inline-flex h-11 min-w-11 items-center justify-center gap-1.5 rounded-full bg-white/[0.1] px-3 text-white transition-colors hover:bg-white/[0.14]"
                data-testid="profile-ark-chip"
            >
                <ArkIcon />
                {alive !== null && alive > 0 ? <span className="text-[14px] font-semibold tabular-nums">{alive}</span> : null}
            </Link>
            <span className="flex-1" />
            <Link href={`${localePrefix}/app/messages`} aria-label={messagesLabel} title={words.messages} className={ROUND} data-testid="profile-messages">
                <AppIcon name="message" className="h-[19px] w-[19px]" />
                {unreadMessageCount > 0 ? (
                    <span aria-hidden="true" className="absolute -right-0.5 -top-0.5 min-w-[1.1rem] rounded-full bg-red-500 px-1 text-center text-[0.6rem] font-black leading-[1.1rem] text-white">{unreadMessageCount > 99 ? "99+" : unreadMessageCount}</span>
                ) : null}
            </Link>
            <div ref={rootRef} className="relative" onKeyDown={onKeyDown}>
                <button
                    ref={buttonRef}
                    type="button"
                    onClick={() => setOpen((current) => !current)}
                    aria-label={settingsLabel}
                    title={settingsLabel}
                    aria-haspopup="menu"
                    aria-expanded={open}
                    aria-controls={open ? menuId : undefined}
                    className={ROUND}
                    data-testid="profile-settings-activity"
                >
                    <svg viewBox="0 0 24 24" className="h-[19px] w-[19px]" fill="currentColor" aria-hidden="true"><circle cx="5" cy="12" r="1.9" /><circle cx="12" cy="12" r="1.9" /><circle cx="19" cy="12" r="1.9" /></svg>
                    {unreadCount > 0 ? <span aria-hidden="true" className="absolute right-1 top-1 h-2 w-2 rounded-full bg-primary-400 ring-2 ring-canvas-950" /> : null}
                </button>
                {open ? (
                    <div id={menuId} role="menu" aria-label={settingsLabel} className="absolute right-0 top-[calc(100%+0.375rem)] z-30 w-[min(18rem,calc(100vw-2rem))] overflow-hidden rounded-card border border-white/[0.1] bg-[#141414] py-1 shadow-[0_12px_40px_rgba(0,0,0,0.5)]" data-testid="profile-menu">
                        <MenuRow href={`${localePrefix}/app/settings`} icon={<SettingsIcon />} title={settingsLabel} testId="profile-row-settings" onNavigate={() => close()} />
                        <MenuRow href={`${localePrefix}/app/notifications`} icon={<AppIcon name="bell" className="h-[18px] w-[18px]" />} title={words.notifications} value={unreadCount > 0 ? String(unreadCount > 99 ? "99+" : unreadCount) : null} testId="profile-row-notifications" onNavigate={() => close()} />
                        <MenuRow href={`${localePrefix}/app/missions`} icon={<AppIcon name="mission" className="h-[18px] w-[18px]" />} title={words.missions} testId="profile-row-missions" onNavigate={() => close()} />
                        <SeasonPlace at="profile" row={({href, title, left, crown}) => <MenuRow href={`${localePrefix}${href}`} icon={crown(18)} title={title} value={left} testId="profile-row-season" onNavigate={() => close()} />} />
                        <MenuRow href={`${localePrefix}/app/shop`} icon={<ShopIcon />} title={profileWords.rowShop} value={earnings} testId="profile-row-shop" onNavigate={() => close()} />
                    </div>
                ) : null}
            </div>
        </div>
    );
}
