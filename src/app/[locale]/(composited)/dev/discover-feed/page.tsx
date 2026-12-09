import type {Metadata} from "next";
import {notFound} from "next/navigation";
import {loadLocaleMessages} from "@/loaders/locale";
import {arkMomentWords} from "@/lib/ark-moments";
import {appHomeWords} from "@/lib/app-home-words";
import {appShellWords} from "@/lib/app-shell-words";
import {getCompanionWords} from "@/loaders/companion-words";
import DiscoverFeedPreview from "./preview-client";

/**
 * DEV ONLY: the signed-in Discover feed inside the real app shell, from fixtures: a capture post, every legacy post
 * type (Fusion, Comparison, Trade, Alignment, Trial), two Ark moments (real production rows with their S8 Power; the
 * first with a clip) and lesson video cards interleaved. The page answers the feed's reads itself, so no session,
 * server or database is needed. For the HUD-safe checks of 3.4 round 3 (R10/R11) at phone and desktop size. 404s in
 * production.
 *
 *   /dev/discover-feed[?power=0]   (power=0: the moments as an old server sends them, without the S8 columns)
 *   /dev/discover-feed?written=1   (a written Trial in Spanish first: the Translate button, owner 12-09)
 */

export const metadata: Metadata = {title: "Discover feed", robots: {index: false, follow: false}};

export default async function DiscoverFeedPreviewPage({params, searchParams}: {params: {locale: string}; searchParams?: {power?: string; written?: string}}) {
    if (process.env.NODE_ENV === "production") notFound();
    const [messages, companionWords] = await Promise.all([loadLocaleMessages(params.locale).catch(() => null), getCompanionWords(params.locale)]);
    return (
        <DiscoverFeedPreview
            locale={params.locale}
            homeWords={appHomeWords(messages?.appHome)}
            shellWords={appShellWords(messages?.appShell)}
            momentWords={arkMomentWords(messages)}
            companionWords={companionWords}
            withPower={searchParams?.power !== "0"}
            written={searchParams?.written === "1"}
        />
    );
}
