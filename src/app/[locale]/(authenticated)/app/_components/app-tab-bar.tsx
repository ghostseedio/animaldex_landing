"use client";

/**
 * The phone's tab bar (3.4 round 3, R15; D1): under 1024 px the web app gets the apps' floating bar, Discover · Talk ·
 * Capture · Collection · Profile, Capture the big round button in the middle. Glass over the page, inset from the
 * edges and lifted off the home indicator (safe-area aware). Square, as every container in /app; only the Capture
 * button is round (a capsule button, as the side menu's and the apps' centre button). The desktop keeps its sidebar.
 *
 * It goes away where a screen asks (`setBottomNavHidden`), on the screens that are a composer of their own (the
 * scanner, a direct-message thread, a group chat), and while the keyboard is up (a text field has focus), as the
 * apps' bar does. The space it takes is `--app-tab-bar-space` on the shell, 0 while it is hidden and on a desktop.
 */

import {memo} from "react";
import Link from "@/app/[locale]/_components/link";
import AppIcon, {type AppIconName} from "@/app/[locale]/(authenticated)/app/_components/app-icon";
import {appTabFor, type AppTab} from "@/lib/app-tab-bar";
import type {AppNavWords} from "@/lib/app-nav-words";

type TabItem = {tab: AppTab; href: string; icon: AppIconName; label: string; dot?: boolean};

export default memo(function AppTabBar({path, words, isAuthenticated, talkUnread, profileUnread}: {
    /** The address without its language prefix. */
    path: string;
    words: AppNavWords;
    isAuthenticated: boolean;
    /** The animals' unread messages, as the apps' Talk tab shows them. */
    talkUnread: boolean;
    /** Unread notifications or direct messages: they live on Profile now (R8). */
    profileUnread: boolean;
}) {
    const here = appTabFor(path);
    const left: TabItem[] = [
        {tab: "discover", href: "/app", icon: "explore", label: words.discover},
        {tab: "talk", href: "/app/companions", icon: "companions", label: words.talk, dot: talkUnread}
    ];
    const right: TabItem[] = [
        {tab: "collection", href: "/app/collection", icon: "collection", label: words.collection},
        // Signed out, Profile is the way to sign in.
        {tab: "profile", href: isAuthenticated ? "/app/profile" : "/account", icon: "profile", label: words.profile, dot: profileUnread}
    ];
    const item = ({tab, href, icon, label, dot}: TabItem) => {
        const active = here === tab;
        return (
            <Link
                key={tab}
                href={href}
                prefetch
                aria-current={active ? "page" : undefined}
                className={`relative flex min-w-0 flex-1 flex-col items-center justify-center gap-1 pt-0.5 transition-colors ${active ? "text-white" : "text-white/55 hover:text-white/80"}`}
                data-testid={`tab-bar-${tab}`}
            >
                <span className="relative">
                    <AppIcon name={icon} className="h-[22px] w-[22px]" />
                    {dot ? <span aria-hidden="true" className="absolute -right-1 -top-0.5 h-2 w-2 rounded-full bg-primary-400 ring-2 ring-[#0b0b0b]" /> : null}
                </span>
                <span className={`max-w-full truncate px-0.5 text-[10.5px] leading-3 ${active ? "font-bold" : "font-semibold"}`}>{label}</span>
            </Link>
        );
    };
    return (
        <nav
            aria-label={words.tabs}
            className="fixed inset-x-3 bottom-[calc(0.625rem+env(safe-area-inset-bottom,0px))] z-40 flex h-16 items-stretch border border-white/[0.12] bg-[#0b0b0b]/80 px-1 shadow-[0_12px_40px_rgba(0,0,0,0.55)] backdrop-blur-xl lg:hidden"
            data-testid="app-tab-bar"
        >
            {left.map(item)}
            {/* Capture, the big one in the middle (the apps' centre button), lime as it always was. */}
            <div className="flex shrink-0 items-center justify-center px-2">
                <Link
                    href="/app/capture"
                    prefetch
                    aria-label={words.capture}
                    title={words.capture}
                    aria-current={path === "/app/capture" ? "page" : undefined}
                    className="grid h-[52px] w-[52px] place-items-center rounded-full bg-primary-400 text-black shadow-[0_6px_20px_rgba(167,244,50,0.28)] transition-colors hover:bg-primary-300 active:bg-primary-500"
                    data-testid="tab-bar-capture"
                >
                    <AppIcon name="camera" className="h-6 w-6" />
                </Link>
            </div>
            {right.map(item)}
        </nav>
    );
});
