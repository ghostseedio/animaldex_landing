"use client";

/**
 * Your own Profile's grouped list (C34-PROFILE, CONTRACT §2.4; was R8's band of four cells): Messages (unread count),
 * The Ark ("{a} alive"), Missions, and "Your shop & earnings" (the available balance when above zero) — the last one
 * ALWAYS shown on your own profile, never behind a switch. Notifications keep their row too (the web's only way to
 * the inbox on a phone; the iOS bell has no web twin).
 */

import AppIcon from "@/app/[locale]/(authenticated)/app/_components/app-icon";
import {useAppShellChrome} from "@/app/[locale]/(authenticated)/app/_components/app-shell-chrome";
import {GroupRow, GroupRows, GroupSection} from "@/components/ui/grouped-list";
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

function Badge({count}: {count: number}) {
    if (count <= 0) return null;
    return <span className="min-w-[1.4rem] shrink-0 rounded-full bg-white px-1.5 text-center text-[12px] font-bold leading-[22px] text-black">{count > 99 ? "99+" : count}</span>;
}

export default function ProfileAppRows({localePrefix, words = APP_NAV_WORDS_EN, profileWords = PROFILE_34_WORDS_EN, alive = null, earnings = null, locale = "en"}: {
    localePrefix: string;
    words?: AppNavWords;
    profileWords?: Profile34Words;
    /** Your animals alive in the Ark now; null when unread. */
    alive?: number | null;
    /** Your available earnings, formatted; null when none. */
    earnings?: string | null;
    locale?: string;
}) {
    const {unreadCount, unreadMessageCount} = useAppShellChrome();
    return (
        <nav aria-label={words.profile} data-testid="profile-app-rows">
            <GroupSection>
                <GroupRows inset={60}>
                    {[
                        <GroupRow key="messages" icon={<AppIcon name="message" className="h-[18px] w-[18px]" />} title={words.messages} href={`${localePrefix}/app/messages`} valueNode={<Badge count={unreadMessageCount} />} testId="profile-row-messages" />,
                        <GroupRow key="notifications" icon={<AppIcon name="bell" className="h-[18px] w-[18px]" />} title={words.notifications} href={`${localePrefix}/app/notifications`} valueNode={<Badge count={unreadCount} />} testId="profile-row-notifications" />,
                        <GroupRow key="ark" icon={<ArkIcon />} title={words.ark} value={alive && alive > 0 ? fillPluralWords(profileWords.rowArkValue, {n: alive}, locale) : undefined} href={`${localePrefix}/ark`} testId="profile-row-ark" />,
                        <GroupRow key="missions" icon={<AppIcon name="mission" className="h-[18px] w-[18px]" />} title={words.missions} href={`${localePrefix}/app/missions`} testId="profile-row-missions" />,
                        <GroupRow key="shop" icon={<ShopIcon />} title={profileWords.rowShop} value={earnings ?? undefined} href={`${localePrefix}/app/shop`} testId="profile-row-shop" />
                    ]}
                </GroupRows>
            </GroupSection>
        </nav>
    );
}
