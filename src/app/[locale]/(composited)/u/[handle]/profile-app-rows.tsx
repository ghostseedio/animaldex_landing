"use client";

/**
 * Your own Profile's top rows in the web app (3.4 round 3, R8 "one way to navigate"): what lived only in the side menu
 * moved here, Messages (with the unread count), Notifications (the bell's count), the Ark, and Missions (with Training
 * and Trials two taps away on any card's Bond tab). Settings stay where they were, the header's •••. One square band
 * of four cells, the counts as the apps' badges.
 */

import Link from "@/app/[locale]/_components/link";
import AppIcon from "@/app/[locale]/(authenticated)/app/_components/app-icon";
import {useAppShellChrome} from "@/app/[locale]/(authenticated)/app/_components/app-shell-chrome";
import {APP_NAV_WORDS_EN, type AppNavWords} from "@/lib/app-nav-words";

function ArkIcon() {
    return (
        <svg viewBox="0 0 24 24" className="h-[22px] w-[22px]" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <path d="M3 14h18l-2.5 5h-13Z" />
            <path d="M7 14v-4h10v4M12 10V5m0 0 4 2.5" />
        </svg>
    );
}

function Badge({count}: {count: number}) {
    if (count <= 0) return null;
    return (
        <span className="absolute -right-2 -top-1.5 min-w-[1.1rem] rounded-full bg-primary-400 px-1 text-center text-[0.6rem] font-black leading-4 text-black">
            {count > 99 ? "99+" : count}
        </span>
    );
}

export default function ProfileAppRows({localePrefix, words = APP_NAV_WORDS_EN}: {localePrefix: string; words?: AppNavWords}) {
    const {unreadCount, unreadMessageCount} = useAppShellChrome();
    const cells: {href: string; label: string; icon: React.ReactNode; count: number; testId: string}[] = [
        {href: `${localePrefix}/app/messages`, label: words.messages, icon: <AppIcon name="message" className="h-[22px] w-[22px]" />, count: unreadMessageCount, testId: "messages"},
        {href: `${localePrefix}/app/notifications`, label: words.notifications, icon: <AppIcon name="bell" className="h-[22px] w-[22px]" />, count: unreadCount, testId: "notifications"},
        {href: `${localePrefix}/ark`, label: words.ark, icon: <ArkIcon />, count: 0, testId: "ark"},
        {href: `${localePrefix}/app/missions`, label: words.missions, icon: <AppIcon name="mission" className="h-[22px] w-[22px]" />, count: 0, testId: "missions"}
    ];
    return (
        <nav aria-label={words.profile} className="mt-4 grid grid-cols-4 border-y border-white/[0.08]" data-testid="profile-app-rows">
            {cells.map((cell, index) => (
                <Link
                    key={cell.testId}
                    href={cell.href}
                    className={`flex min-h-[64px] flex-col items-center justify-center gap-1.5 px-1 py-2.5 text-white transition-colors hover:bg-white/[0.04] active:bg-white/[0.07] ${index > 0 ? "border-l border-white/[0.08]" : ""}`}
                    data-testid={`profile-row-${cell.testId}`}
                >
                    <span className="relative">
                        {cell.icon}
                        <Badge count={cell.count} />
                    </span>
                    <span className="max-w-full truncate text-[11.5px] font-semibold leading-4 text-white/80">{cell.label}</span>
                </Link>
            ))}
        </nav>
    );
}
