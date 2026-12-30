import CompanionsPage, {type CompanionsFrontDoor} from "@/app/[locale]/(authenticated)/app/companions/companions-page";
import {getCompanionWords} from "@/loaders/companion-words";
import {loadLocaleMessages} from "@/loaders/locale";
import {loadAppFeatureFlags} from "@/data/app-feature-flags";
import {getTalkPickerRows} from "@/data/talk-animals";
import {isAppFeatureOn} from "@/lib/app-feature-flags";
import {TALK_FRONT_DOOR_FLAG, talkFrontDoorWords} from "@/lib/talk-front-door";
import {getAskDrawerLabels} from "@/loaders/ask-labels";
import {talkWords} from "@/lib/ask-animaldex/talk";
import {pageTitle} from "@/loaders/app-page-title";

export const generateMetadata = pageTitle("appShell.talk");

/**
 * The Talk front door, only with its remote switch on (AnimalDex
 * docs/talk-front-door/SPEC.md, section 3): its words and the featured
 * animals ("Meet one now" for someone with none yet). Off, or unreadable,
 * nothing: the tab is exactly as before.
 */
async function loadFrontDoor(locale: string): Promise<CompanionsFrontDoor | null> {
    if (!isAppFeatureOn(await loadAppFeatureFlags(), TALK_FRONT_DOOR_FLAG)) return null;
    const [messages, rows] = await Promise.all([
        loadLocaleMessages(locale).catch(() => null),
        getTalkPickerRows().catch(() => ({popular: [], disagree: []}))
    ]);
    return {words: talkFrontDoorWords(messages?.talkFrontDoor), featured: rows.popular};
}

// Talk (3.4 Companions D1: Discover · Talk · Capture · Collection · Profile): every animal you hold, the ones with
// something for you first, in their chat. It was the app's first tab at /app from 2026-11-06 until 3.4, when the app
// opens on Discover again; /app/companions was a redirect to /app until then.
export default async function TalkPage({params}: {params: {locale: string}}) {
    // The tab is the chat (the owner, 2026-11-06): the conversation's own
    // labels and the Talk page's words come with it.
    const [words, frontDoor, labels, messages] = await Promise.all([
        getCompanionWords(params.locale),
        loadFrontDoor(params.locale),
        getAskDrawerLabels(params.locale),
        loadLocaleMessages(params.locale).catch(() => null)
    ]);
    return <CompanionsPage words={words} locale={params.locale} frontDoor={frontDoor} labels={labels} talk={talkWords(messages?.talkPage)} />;
}
