"use client";

import {phase2WordsOf} from "@/lib/ark-phase2-words";
import {forgetTalkLetIn} from "@/lib/talk-let-in";
import {useCallback, useEffect, useMemo, useState} from "react";
import dynamic from "next/dynamic";
import {usePathname, useRouter} from "next/navigation";
import SideMenu from "@/app/[locale]/(authenticated)/app/_components/side-menu";
import AppTabBar from "@/app/[locale]/(authenticated)/app/_components/app-tab-bar";
import {COMPANION_WORDS_EN, type CompanionWords} from "@/lib/companion-bond";
import {AppShellChromeContext, isDiscoverShellRoute, NOTIFICATIONS_READ_EVENT} from "@/app/[locale]/(authenticated)/app/_components/app-shell-chrome";
import {isTextEntry, tabBarHiddenOn} from "@/lib/app-tab-bar";
import {requestHasSupabaseAuthCookie} from "@/lib/supabase/auth-cookie";
import {useUnreadAnimalMessages} from "@/components/companions/use-animal-conversations";
import {APP_SHELL_WORDS_EN, type AppShellWords} from "@/lib/app-shell-words";
import UpdatedTermsGate from "@/app/[locale]/(authenticated)/app/_components/updated-terms-gate";
import AppToastHost from "@/components/app-toast-host";
import {SeasonWatchHost} from "@/components/season/season-gate";
const LevelUpMomentHost = dynamic(() => import("@/components/card-level/level-up-moment"), {ssr: false});

type AppShellProps = {
    children: React.ReactNode;
    profile: {displayName: string; username: string | null; avatarUrl: string | null; id?: string | null} | null;
    /** The side menu's words for the animals (the owner, 2026-11-06); English where a page passes none. */
    companionWords?: CompanionWords;
    isAuthenticated: boolean;
    unreadCount: number;
    unreadMessageCount: number;
    hydrateFromSession?: boolean;
    /** The frame's words in the reader's language. */
    words?: AppShellWords;
};

const PREFETCH_ROUTES = [
    "/app",
    "/app/companions",
    "/app/collection",
    "/app/explore",
    "/app/profile",
    "/app/settings",
    "/app/missions",
    "/app/messages",
    "/app/notifications"
];

function localePrefix(pathname: string) {
    return pathname.startsWith("/id/") ? "/id" : "";
}

function normalizedPath(pathname: string) {
    return pathname.replace(/^\/id(?=\/|$)/, "") || "/";
}

export default function AppShell({
    children,
    profile,
    isAuthenticated,
    unreadCount: loadedUnreadCount,
    unreadMessageCount,
    hydrateFromSession = false,
    words = APP_SHELL_WORDS_EN, companionWords}: AppShellProps) {
    const pathname = normalizedPath(usePathname() || "/app");
    const router = useRouter();
    // A screen may send the phone's tab bar away while it is up (`setBottomNavHidden`).
    const [bottomNavHidden, setBottomNavHidden] = useState(false);
    // The keyboard is up (a text field has focus): the bar goes, as the apps' does, so a composer sits on the keyboard.
    const [keyboardUp, setKeyboardUp] = useState(false);
    useEffect(() => {
        const update = () => setKeyboardUp(isTextEntry(document.activeElement as HTMLElement | null));
        // Focus moves from one field to the next through the body: look once the move is over, so the bar does not blink.
        const later = () => window.setTimeout(update, 0);
        document.addEventListener("focusin", update);
        document.addEventListener("focusout", later);
        return () => {
            document.removeEventListener("focusin", update);
            document.removeEventListener("focusout", later);
        };
    }, []);
    const [sessionProfile, setSessionProfile] = useState<AppShellProps["profile"]>(null);
    const [sessionAuthenticated, setSessionAuthenticated] = useState(false);
    const accountHref = "/account";
    const resolvedProfile = sessionProfile ?? profile;
    const resolvedAuthenticated = isAuthenticated || sessionAuthenticated;
    // The number this page was loaded with, until the list is opened.
    const [unreadCount, setUnreadCount] = useState(loadedUnreadCount);
    useEffect(() => setUnreadCount(loadedUnreadCount), [loadedUnreadCount]);
    useEffect(() => {
        const read = () => setUnreadCount(0);
        window.addEventListener(NOTIFICATIONS_READ_EVENT, read);
        return () => window.removeEventListener(NOTIFICATIONS_READ_EVENT, read);
    }, []);
    // The animals' unread messages, on the Companions tab (iOS MainTabBar).
    const unreadAnimalMessages = useUnreadAnimalMessages(resolvedAuthenticated);
    // The Discover tab owns its top bar on phones (iOS DiscoverTopBar) and the
    // snap feed must fill the space between it and the tab bar without the
    // document scrolling underneath — so the shell becomes a fixed column.
    const isDiscoverRoute = isDiscoverShellRoute(pathname);

    useEffect(() => {
        if (!hydrateFromSession || typeof document === "undefined") return;
        if (!requestHasSupabaseAuthCookie(document.cookie)) return;

        let cancelled = false;
        void fetch("/api/auth/session", {cache: "no-store"})
            .then((response) => response.ok ? response.json() : null)
            .then((payload: {user?: {id: string} | null; username?: string | null; displayName?: string | null} | null) => {
                if (cancelled || !payload?.user) return;
                setSessionAuthenticated(true);
                setSessionProfile({
                    displayName: payload.displayName?.trim() || payload.username?.trim() || "Collector",
                    username: payload.username?.trim() || null,
                    avatarUrl: null,
                    id: payload.user.id
                });
            })
            .catch(() => undefined);

        return () => {
            cancelled = true;
        };
    }, [hydrateFromSession]);

    useEffect(() => {
        // Lets /admin/metrics count web users by platform; at most once a day.
        if (!resolvedAuthenticated || typeof window === "undefined") return;
        const key = "animaldex.web-device-recorded-at";
        try {
            if (Date.now() - Number(window.localStorage.getItem(key) ?? 0) < 24 * 60 * 60 * 1000) return;
        } catch {
            return;
        }
        void fetch("/api/app/device", {method: "POST"})
            .then((response) => response.ok ? response.json() : null)
            .then((payload: {recorded?: boolean} | null) => {
                if (!payload?.recorded) return;
                try {
                    window.localStorage.setItem(key, String(Date.now()));
                } catch {
                    // Storage can be unavailable in private windows.
                }
            })
            .catch(() => undefined);
    }, [resolvedAuthenticated]);

    useEffect(() => {
        const prefix = localePrefix(pathname);
        for (const route of resolvedAuthenticated ? PREFETCH_ROUTES : ["/app", "/account"]) {
            router.prefetch(`${prefix}${route}`);
        }
    }, [resolvedAuthenticated, pathname, router]);

    const signOut = useCallback(async () => {
        await fetch("/api/auth/logout", {method: "POST"});
        forgetTalkLetIn();
        router.push("/account");
        router.refresh();
    }, [router]);
    // The sidebar's props hold still while nothing in them changes, so it is not drawn again.
    const menuProfileName = resolvedProfile?.displayName ?? null;
    const menuProfileUsername = resolvedProfile?.username ?? null;
    const menuProfileAvatar = resolvedProfile?.avatarUrl ?? null;
    const menuProfile = useMemo(
        () => (resolvedAuthenticated && menuProfileName !== null ? {displayName: menuProfileName, username: menuProfileUsername, avatarUrl: menuProfileAvatar} : null),
        [resolvedAuthenticated, menuProfileName, menuProfileUsername, menuProfileAvatar]
    );

    // One value while nothing in it changes: every screen that reads the chrome (the Companions chat and its
    // conversation) draws again when it does (perf pass, 2026-11-06).
    const profileName = resolvedAuthenticated ? resolvedProfile?.displayName ?? null : null;
    const profileId = resolvedAuthenticated ? resolvedProfile?.id ?? null : null;
    const chrome = useMemo(() => ({
        isAuthenticated: resolvedAuthenticated,
        unreadCount: resolvedAuthenticated ? unreadCount : 0,
        unreadMessageCount: resolvedAuthenticated ? unreadMessageCount : 0,
        words,
        setBottomNavHidden,
        profileName,
        profileId,
        lifeWords: (companionWords ?? COMPANION_WORDS_EN).ark.lives,
        phase2Words: phase2WordsOf((companionWords ?? COMPANION_WORDS_EN).ark),
        navWords: (companionWords ?? COMPANION_WORDS_EN).ark.appNav,
        matchWords: (companionWords ?? COMPANION_WORDS_EN).ark.match,
        companionWords: companionWords ?? COMPANION_WORDS_EN
    }), [resolvedAuthenticated, unreadCount, unreadMessageCount, words, profileName, profileId, companionWords]);
    const navWords = chrome.navWords;
    // The phone's tab bar (R15): not where a screen sent it away, not on a screen with a composer or camera of its own,
    // not while the keyboard is up. While it shows, `--app-tabbar-h` is the page's bottom it covers (0 on a desktop).
    const showsTabBar = !bottomNavHidden && !keyboardUp && !tabBarHiddenOn(pathname);

    return (
        <AppShellChromeContext.Provider value={chrome}>
        {/* The web app mirrors the iOS app, which is dark-only, so it keeps its own
            palette when the marketing site is in the light theme. */}
        <div className={`theme-dark bg-black text-white ${showsTabBar ? "[--app-tabbar-h:calc(4.625rem+env(safe-area-inset-bottom,0px))] lg:[--app-tabbar-h:0px]" : ""} ${isDiscoverRoute ? "flex h-[100dvh] flex-col overflow-hidden lg:block lg:h-auto lg:min-h-screen lg:overflow-visible" : "min-h-screen"}`}>
            {/* The side menu as the sidebar (the owner, 2026-11-06): one column beside the thread, as the Claude app has it. */}
            <aside className="fixed inset-y-0 left-0 z-40 hidden w-[17rem] flex-col border-r border-white/[0.08] bg-[#0b0b0b] lg:flex">
                <SideMenu
                    variant="sidebar"
                    words={words}
                    companionWords={companionWords ?? COMPANION_WORDS_EN}
                    profile={menuProfile}
                    isAuthenticated={resolvedAuthenticated}
                    unreadMessageCount={resolvedAuthenticated ? unreadMessageCount : 0}
                    accountHref={accountHref}
                    onSignOut={signOut}
                />
            </aside>

            {/* One way to navigate (3.4 round 3, R8): no hamburger and no slide-over on a phone; the tab bar below carries
                the places and Profile the rest (Messages, notifications, the Ark, Missions, settings). */}
            <main
                className={`bg-[radial-gradient(ellipse_at_top,_rgba(26,26,26,0.55)_0%,_rgba(0,0,0,0)_45%)] lg:ml-[17rem] lg:pb-0 ${
                    isDiscoverRoute
                        // The feed runs under the floating tab bar, as the apps' does; its cards keep their words and
                        // buttons above `--app-tabbar-h` (R11).
                        ? "min-h-0 flex-1 lg:min-h-screen"
                        // A page's last row scrolls clear of the floating tab bar.
                        : "min-h-screen pb-[calc(1.5rem+var(--app-tabbar-h,0px))]"
                }`}
            >
                <div className={`mx-auto w-full max-w-[92rem] ${isDiscoverRoute ? "h-full lg:px-10 lg:py-10" : "px-4 py-7 sm:px-7 lg:px-10 lg:py-10"}`}>{children}</div>
            </main>
            {/* The current Terms of Use must be agreed to use the app (20261130100000); above everything. */}
            {resolvedAuthenticated ? <UpdatedTermsGate/> : null}
            {/* The app's one toast (C34-LEVELS: "+5 XP · Read its lesson", "It leaves the Ark on Dec 16."). */}
            {resolvedAuthenticated ? <AppToastHost /> : null}
            {resolvedAuthenticated ? <LevelUpMomentHost /> : null}
            {resolvedAuthenticated ? <SeasonWatchHost person={profileId} /> : null}
            {/* The phone's tab bar (3.4 round 3, R15): the apps' floating bar, Capture the big one in the middle. */}
            {showsTabBar ? (
                <AppTabBar
                    path={pathname}
                    words={navWords}
                    isAuthenticated={resolvedAuthenticated}
                    talkUnread={resolvedAuthenticated && unreadAnimalMessages > 0}
                    profileUnread={resolvedAuthenticated && (unreadCount > 0 || unreadMessageCount > 0)}
                />
            ) : null}
        </div>
        </AppShellChromeContext.Provider>
    );
}
