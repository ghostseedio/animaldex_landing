import {fastestBreeders} from "@/data/fastest-breeders";
import {sourcedLanguage} from "@/data/sourced-rankings";
import type {ArkRankingsWords} from "@/lib/ark-rankings-words";
import {loadArkWeek} from "@/lib/ark-week/on";
import {arkPageWordsOf} from "@/lib/ark-week/page-words";
import {loadLocaleMessages} from "@/loaders/locale";

/**
 * The names under which the hub, the related lists and the two pages themselves show the two Ark lists: since the weekly Ark one is about how long
 * each kind lasts, and the other about real animals and their young. Before it nothing changes.
 */
export async function arkListsTold(rankings: ArkRankingsWords, locale: string): Promise<ArkRankingsWords> {
    if (!await loadArkWeek()) return rankings;
    const {lasts} = arkPageWordsOf((await loadLocaleMessages(locale)).arkPages), {text} = fastestBreeders(sourcedLanguage(locale));
    return {
        ...rankings,
        survival: {...rankings.survival, title: lasts.title, description: lasts.description},
        breeders: {...rankings.breeders, title: text.title, description: text.description}
    };
}
