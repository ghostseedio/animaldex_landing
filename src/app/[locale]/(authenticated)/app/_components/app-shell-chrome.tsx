"use client";

import {MATCH_WORDS_EN, type MatchWords} from "@/lib/match-words";
import type {CompanionWords} from "@/lib/companion-bond";
import {ARK_PHASE2_WORDS_EN, type ArkPhase2Words} from "@/lib/ark-phase2-words";
import {usePathname} from "next/navigation";
import {createContext, useContext} from "react";
import {useCallback} from "react";
import {APP_SHELL_WORDS_EN, type AppShellWords} from "@/lib/app-shell-words";
import {userFacingError} from "@/lib/user-facing-error";
import {ARK_LIFE_WORDS_EN, type ArkLifeWords} from "@/lib/ark-capture-lives";
import {APP_NAV_WORDS_EN, type AppNavWords} from "@/lib/app-nav-words";

export type AppShellChrome = {
    isAuthenticated: boolean;
    /** Unread notifications (not the animals' messages, nor people's). */
    unreadCount: number;
    unreadMessageCount: number;
    /** The frame's words, and the error lines every screen shares (DECISIONS section 4). */
    words: AppShellWords;
    /**
     * A screen that needs the whole phone screen sends the tab bar away while it is up (3.4 round 3, R15); the bar
     * also goes by itself while the keyboard is up.
     */
    setBottomNavHidden: (hidden: boolean) => void;
    /** The person's name, for the chat's fixed greeting (the owner, 2026-11-06). */
    profileName?: string | null;
    /** The person's id, for what a screen keeps per person on this device (the Missions board's last answer). */
    profileId?: string | null;
    /** 3.4 Companions: the alive tag's, the dead chat's and the Ark messages' words (`companions.ark.lives`). */
    lifeWords?: ArkLifeWords;
    /** 3.4 Phase 2: earnings, "Your animals", Moments, video pages, nearby (`companions.ark.*`, lib/ark-phase2-words.ts). */
    phase2Words?: ArkPhase2Words;
    /** 3.4 round 3: the tab bar's and Discover header's words (`companions.ark.appNav`, all 45 languages). */
    navWords?: AppNavWords;
    /** The web-match pass (2026-12-19): what the chat, card and profile took from iOS (`companions.ark.match`, all 45 languages). */
    matchWords?: MatchWords;
    /** The Companions' words (names, the roster's lines): what a list of their animals needs wherever it opens. */
    companionWords?: CompanionWords;
};

/** The notifications list was opened and the server marked it read: the bell's number drops at once. */
export const NOTIFICATIONS_READ_EVENT = "animaldex:notifications-read";

const noopChrome: AppShellChrome = {
    isAuthenticated: false,
    unreadCount: 0,
    unreadMessageCount: 0,
    words: APP_SHELL_WORDS_EN,
    setBottomNavHidden: () => undefined
};

export const AppShellChromeContext = createContext<AppShellChrome>(noopChrome);

/**
 * Lets a screen draw its own top bar (the Discover tab mirrors iOS
 * `DiscoverTopBar`) while still reaching the shell's badges and words.
 */
export function useAppShellChrome() {
    return useContext(AppShellChromeContext);
}

/** The signed-in person's id (null outside the shell, or before it knows). */
export function useAppProfileId(): string | null {
    return useContext(AppShellChromeContext).profileId ?? null;
}

/** The alive tag's words, English outside the shell (the dev gallery, the tests). */
export function useArkLifeWords(): ArkLifeWords {
    return useContext(AppShellChromeContext).lifeWords ?? ARK_LIFE_WORDS_EN;
}

/** The web-match words in the reader's language (English outside the shell: the dev gallery, the tests). */
export function useMatchWords(): MatchWords {
    return useContext(AppShellChromeContext).matchWords ?? MATCH_WORDS_EN;
}

/** The reader's language from the address (the app's links carry it: `/id/app/...`); English outside the app. */
export function useShellLocale(): string {
    const pathname = usePathname() ?? "/";
    return pathname.match(/^\/([a-z]{2})(?=\/|$)/)?.[1] ?? "en";
}

/** 3.4 Phase 2's words in the reader's language (English where the shell has none). */
export function useArkPhase2Words(): ArkPhase2Words {
    return useContext(AppShellChromeContext).phase2Words ?? ARK_PHASE2_WORDS_EN;
}

/** The navigation words in the reader's language (English where the shell has none). */
export function useAppNavWords(): AppNavWords {
    return useContext(AppShellChromeContext).navWords ?? APP_NAV_WORDS_EN;
}

/** Routes whose phone layout is a fixed-height surface (snap feed) rather than a scrolling page. */
export function isDiscoverShellRoute(pathname: string) {
    // (3.4 D1: /app is Discover, the app's first tab again.)
    // (/dev/discover-feed: the feed's dev preview in the real shell, 404 in production.)
    return pathname === "/app" || pathname === "/app/explore" || pathname.startsWith("/p/") || pathname === "/dev/discover-feed";
}

/**
 * The HUD-safe area of a full-screen Discover card on phones (3.4 round 3, R11), as two CSS variables the cards read
 * (`var(--app-hud-top, 0px)`, `var(--app-tabbar-h, 0px)`), so no word, icon or button of a card sits behind a bar:
 * - `--app-tabbar-h`: how much of the page's bottom the floating tab bar covers (the bar, its gap above the edge and the
 *   home indicator). The shell sets it where the bar floats over the page (under 1024 px) and leaves it unset (0) where
 *   no bar floats (desktop, a chat that hides the bar).
 * - `--app-hud-top`: how much of the top the screen's own floating top bar covers, safe area included. Discover measures
 *   its bar and sets it on its root (0 on desktop, where that bar is hidden).
 */
export const APP_TABBAR_HEIGHT_VAR = "--app-tabbar-h";
export const APP_HUD_TOP_VAR = "--app-hud-top";

/**
 * What a screen says when something fails (DECISIONS section 4; WEB-40):
 * offline as offline, a route's own sentence as it is, anything else as our
 * side, in the reader's language. The raw text goes to the console only.
 */
export function useUserFacingError() {
    const {words} = useAppShellChrome();
    return useCallback((error: unknown, context?: string) => userFacingError(error, words, {context}).message, [words]);
}
