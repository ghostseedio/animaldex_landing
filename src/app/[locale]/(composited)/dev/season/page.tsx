import type {Metadata} from "next";
import {notFound} from "next/navigation";
import {loadSeasonWords} from "@/data/season";
import {appShellWords} from "@/lib/app-shell-words";
import {getCompanionWords} from "@/loaders/companion-words";
import {loadLocaleMessages} from "@/loaders/locale";
import SeasonGallery from "./gallery-client";

/**
 * DEV ONLY: "Last one standing" on the made-up answers beside this file, in the app's real frame, with no account and no server. 404s in
 * production.
 *
 *   /dev/season                                       every look, as links
 *   /dev/season?look=before|starting|running|out|final|choice|over|…   the page (any file of `samples` without "card" and "story")
 *   /dev/season?look=running&open=<number>            with that animal's story open
 *   /dev/season?look=places&card=next|in|out|crown    the lines in the rest of the app: a card, Talk, Profile's menu
 *   /dev/season?look=boards&hall=many|one|nobody|none&season=over|running|before    the leaderboards, with the Hall of Fame
 *   /dev/season?look=reveal, ?look=level              after a catch, and when a level rises
 *   /dev/season?look=discover                         its page between the posts
 *   /dev/season?look=bell                             its notice under the bell
 *   /dev/season?look=share&of=out|in|crown            the picture that is shared
 */

export const metadata: Metadata = {title: "Season", robots: {index: false, follow: false}};

export default async function SeasonGalleryPage({params}: {params: {locale: string}}) {
    if (process.env.NODE_ENV === "production") notFound();
    const [words, messages, companionWords] = await Promise.all([
        loadSeasonWords(params.locale), loadLocaleMessages(params.locale).catch(() => null), getCompanionWords(params.locale)
    ]);
    return <SeasonGallery language={params.locale} words={words} shellWords={appShellWords(messages?.appShell)} companionWords={companionWords} />;
}
