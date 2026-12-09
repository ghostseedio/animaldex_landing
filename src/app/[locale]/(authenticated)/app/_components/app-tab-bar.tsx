"use client";

/**
 * The phone's tab bar (3.4 round 3, R15; D1): under 1024 px the web app gets the apps' floating bar, Discover · Talk ·
 * Capture · Collection · Profile, Capture the big neon circle raised in the middle. A capsule of dark glass (blurred,
 * radius half its height, ~32 px, as the apps' bar) over the page, inset from the edges and lifted off the home
 * indicator (safe-area aware), with the apps' filled icons: a compass, chat bubbles, a camera, a 2×2 grid and a
 * person in a circle. The desktop keeps its sidebar.
 *
 * It goes away where a screen asks (`setBottomNavHidden`), on the screens that are a composer of their own (the
 * scanner, a direct-message thread, a group chat), and while the keyboard is up (a text field has focus), as the
 * apps' bar does. The space it takes is `--app-tabbar-h` on the shell, 0 while it is hidden and on a desktop.
 */

import {memo, useId} from "react";
import Link from "@/app/[locale]/_components/link";
import {appTabFor, type AppTab} from "@/lib/app-tab-bar";
import type {AppNavWords} from "@/lib/app-nav-words";

type TabIconName = "discover" | "talk" | "collection" | "profile";

/** The apps' tab icons, filled (iOS `safari.fill`, `bubble.left.and.bubble.right.fill`, `square.grid.2x2.fill`, `person.crop.circle.fill`). */
function TabIcon({name, className}: {name: TabIconName; className: string}) {
    const cut = useId();
    return (
        <svg viewBox="0 0 24 24" fill="currentColor" className={className} aria-hidden="true">
            {name === "discover" ? (
                // The compass: a disc with the needle cut through it.
                <path fillRule="evenodd" d="M12 1.75a10.25 10.25 0 1 0 0 20.5 10.25 10.25 0 0 0 0-20.5Zm4.3 5.95-2.35 5.88a.75.75 0 0 1-.38.4L7.7 16.3l2.35-5.88a.75.75 0 0 1 .38-.4L16.3 7.7ZM12 10.9a1.1 1.1 0 1 0 0 2.2 1.1 1.1 0 0 0 0-2.2Z" />
            ) : name === "talk" ? (
                // Two chat bubbles: the back one (right) is cut where the front one (left) overlaps it.
                <>
                    <mask id={cut}>
                        <rect width="24" height="24" fill="white" />
                        <path d="M3.6 3.2h9.8a3.1 3.1 0 0 1 3.1 3.1v5.2a3.1 3.1 0 0 1-3.1 3.1H9.2l-4.3 3.3a.7.7 0 0 1-1.1-.56V14.5A3.1 3.1 0 0 1 .5 11.5V6.3a3.1 3.1 0 0 1 3.1-3.1Z" fill="black" stroke="black" strokeWidth="3" strokeLinejoin="round" />
                    </mask>
                    <path mask={`url(#${cut})`} d="M11 8.2h9.4a3.1 3.1 0 0 1 3.1 3.1v5.1a3.1 3.1 0 0 1-2.8 3.08v2.7a.7.7 0 0 1-1.14.55l-3.95-3.23H11a3.1 3.1 0 0 1-3.1-3.1v-5.1A3.1 3.1 0 0 1 11 8.2Z" />
                    <path d="M3.6 3.2h9.8a3.1 3.1 0 0 1 3.1 3.1v5.2a3.1 3.1 0 0 1-3.1 3.1H9.2l-4.3 3.3a.7.7 0 0 1-1.1-.56V14.5A3.1 3.1 0 0 1 .5 11.5V6.3a3.1 3.1 0 0 1 3.1-3.1Z" />
                </>
            ) : name === "collection" ? (
                <>
                    <rect x="2.5" y="2.5" width="8.6" height="8.6" rx="2.2" />
                    <rect x="12.9" y="2.5" width="8.6" height="8.6" rx="2.2" />
                    <rect x="2.5" y="12.9" width="8.6" height="8.6" rx="2.2" />
                    <rect x="12.9" y="12.9" width="8.6" height="8.6" rx="2.2" />
                </>
            ) : (
                // A person cut out of a disc.
                <path fillRule="evenodd" d="M12 1.75a10.25 10.25 0 1 0 0 20.5 10.25 10.25 0 0 0 0-20.5Zm0 3.9a3.85 3.85 0 1 0 0 7.7 3.85 3.85 0 0 0 0-7.7Zm6.55 12.68A8.3 8.3 0 0 0 12 15.1a8.3 8.3 0 0 0-6.55 3.23A8.24 8.24 0 0 0 12 20.3a8.24 8.24 0 0 0 6.55-1.97Z" />
            )}
        </svg>
    );
}

/** The capture camera, filled, the lens cut through (iOS `camera.fill`). */
function CameraIcon({className}: {className: string}) {
    return (
        <svg viewBox="0 0 24 24" fill="currentColor" className={className} aria-hidden="true">
            <path fillRule="evenodd" d="M9.1 3.5a1.6 1.6 0 0 0-1.38.8L6.86 5.8H4.4A2.9 2.9 0 0 0 1.5 8.7v9.4A2.9 2.9 0 0 0 4.4 21h15.2a2.9 2.9 0 0 0 2.9-2.9V8.7a2.9 2.9 0 0 0-2.9-2.9h-2.46l-.86-1.5a1.6 1.6 0 0 0-1.38-.8H9.1ZM12 9.1a4.3 4.3 0 1 0 0 8.6 4.3 4.3 0 0 0 0-8.6Zm0 2.1a2.2 2.2 0 1 1 0 4.4 2.2 2.2 0 0 1 0-4.4Zm6.3-2.9a1 1 0 1 0 0 2 1 1 0 0 0 0-2Z" />
        </svg>
    );
}

type TabItem = {tab: AppTab; href: string; icon: TabIconName; label: string; dot?: boolean};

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
        {tab: "discover", href: "/app", icon: "discover", label: words.discover},
        {tab: "talk", href: "/app/companions", icon: "talk", label: words.talk, dot: talkUnread}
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
                className={`relative flex min-w-0 flex-1 flex-col items-center justify-center gap-[3px] pt-0.5 transition-colors ${active ? "text-white" : "text-white/50 hover:text-white/75"}`}
                data-testid={`tab-bar-${tab}`}
            >
                <span className="relative">
                    <TabIcon name={icon} className="h-6 w-6" />
                    {dot ? <span aria-hidden="true" className="absolute -right-1 -top-0.5 h-2.5 w-2.5 rounded-full bg-primary-400 ring-2 ring-[#0f160d]" /> : null}
                </span>
                <span className={`max-w-full truncate px-0.5 text-[10px] leading-3 [@media(min-width:360px)]:text-[11px] ${active ? "font-bold" : "font-semibold"}`}>{label}</span>
            </Link>
        );
    };
    return (
        <nav
            aria-label={words.tabs}
            className="fixed inset-x-3 bottom-[calc(0.625rem+env(safe-area-inset-bottom,0px))] z-40 mx-auto flex h-16 max-w-[34rem] items-stretch rounded-full border border-primary-400/[0.16] bg-[#0f160d]/75 px-1 shadow-[0_14px_40px_rgba(0,0,0,0.55),inset_0_1px_0_rgba(255,255,255,0.06)] backdrop-blur-2xl backdrop-saturate-150 [@media(min-width:360px)]:px-2 lg:hidden"
            data-testid="app-tab-bar"
        >
            {left.map(item)}
            {/* Capture, the big neon circle raised in the middle (the apps' centre button). */}
            <div className="relative flex w-16 shrink-0 items-center justify-center [@media(min-width:360px)]:w-[4.5rem]">
                <Link
                    href="/app/capture"
                    prefetch
                    aria-label={words.capture}
                    title={words.capture}
                    aria-current={path === "/app/capture" ? "page" : undefined}
                    className="absolute left-1/2 top-1/2 grid h-[60px] w-[60px] -translate-x-1/2 -translate-y-[58%] place-items-center rounded-full bg-primary-400 text-black shadow-[0_0_0_4px_rgba(15,22,13,0.85),0_0_26px_rgba(167,244,50,0.55),0_8px_22px_rgba(0,0,0,0.45)] transition-[background-color,transform] hover:bg-primary-300 active:scale-95 active:bg-primary-500"
                    data-testid="tab-bar-capture"
                >
                    <CameraIcon className="h-7 w-7" />
                </Link>
            </div>
            {right.map(item)}
        </nav>
    );
});
