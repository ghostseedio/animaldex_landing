import type {Metadata} from "next";
import {notFound} from "next/navigation";
import {getCompanionWords} from "@/loaders/companion-words";
import {loadLocaleMessages} from "@/loaders/locale";
import {getAskDrawerLabels} from "@/loaders/ask-labels";
import {talkWords} from "@/lib/ask-animaldex/talk";
import {appShellWords} from "@/lib/app-shell-words";
import {pageProfileWords} from "@/lib/page-profile-words";
import {notificationWords} from "@/lib/notification-words";
import AppNavPreview from "./app-nav-client";

/**
 * DEV ONLY: the signed-in /app frame (the real AppShell: the phone tab bar, the desktop sidebar) around Talk or the
 * owner's own Profile, drawn from fixtures so the navigation can be looked at without a session (3.4 round 3, R8/R15).
 * The roster, the cards, the alive tags and the steps are answered in the page; nothing is written. 404s in production.
 *
 *   /dev/app-nav?view=talk      Talk (the chat, its animal switcher)
 *   /dev/app-nav?view=profile   your own Profile (its top rows)
 *   /dev/app-nav?view=notifications   the notifications list, with the animals' messages in it
 *   /dev/app-nav?zoo=1          Luna waits in the zoo until her release, and there are more chats than a menu lists at once
 */

export const metadata: Metadata = {title: "App navigation", robots: {index: false, follow: false}};

/** Every string of a namespace, flattened one level (the profile labels are plain keys). */
function strings(raw: unknown): Record<string, string> {
    const out: Record<string, string> = {};
    if (!raw || typeof raw !== "object") return out;
    for (const [key, value] of Object.entries(raw as Record<string, unknown>)) {
        if (typeof value === "string") out[key] = value;
    }
    return out;
}

export default async function AppNavPage({params, searchParams}: {params: {locale: string}; searchParams?: {view?: string}}) {
    if (process.env.NODE_ENV === "production") notFound();
    const [messages, companionWords, labels] = await Promise.all([
        loadLocaleMessages(params.locale).catch(() => null),
        getCompanionWords(params.locale),
        getAskDrawerLabels(params.locale)
    ]);
    const view = searchParams?.view === "profile" || searchParams?.view === "notifications" ? searchParams.view : "talk";
    const profile = (messages as Record<string, unknown> | null)?.profile as Record<string, unknown> | undefined;
    return (
        <AppNavPreview
            view={view}
            locale={params.locale}
            shellWords={appShellWords(messages?.appShell)}
            companionWords={companionWords}
            labels={labels}
            talk={talkWords(messages?.talkPage)}
            profileWords={pageProfileWords(messages?.pageProfile)}
            profileLabels={strings(profile)}
            shopLabels={strings(profile?.shop)}
            notifications={notificationWords(messages?.appNotifications)}
        />
    );
}
