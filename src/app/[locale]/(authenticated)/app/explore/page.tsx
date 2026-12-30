import DiscoverHome from "@/app/[locale]/(authenticated)/app/discover-home";
import {getAuthenticatedAppContext} from "@/data/authenticated-app";
import {getDiscoverCollectors} from "@/data/discover-collectors";
import {getDiscoverTimelineBundle} from "@/data/discover-timeline";
import {getDiscoverDebates, loadDebatesEnabled} from "@/data/debates";
import {entryHidden} from "@/lib/hidden-entry-points";
import {getCompanionWords} from "@/loaders/companion-words";
import {loadLocaleMessages} from "@/loaders/locale";
import {arkMomentWords} from "@/lib/ark-moments";
import {appHomeWords} from "@/lib/app-home-words";
import {appShellWords} from "@/lib/app-shell-words";
import {AppHomeWordsProvider} from "@/lib/app-home-words-context";
import {pageTitle} from "@/loaders/app-page-title";

export const generateMetadata = pageTitle("appShell.discover");

const INITIAL_DISCOVER_TIMELINE_LIMIT = 8;
const INITIAL_COLLECTOR_LIMIT = 24;

// Explore (docs/companion-loop/SPEC.md, phase 4: Feed · Debates · Collectors,
// replacing Home and Play; 3.2 Debates replace Battles). Feed and Collectors
// render here, with public debates in the feed; Debates is its own page at
// /app/debates. The feed URL is synced to /p/<post> as the user
// scrolls so refresh/share keep the active post, but we never redirect into
// the static /p shell — that shell only knows one post and no viewer.
export default async function ExplorePage({
    searchParams,
    params
}: {
    searchParams?: {view?: string};
    params: {locale: string};
}) {
    const initialSegment = searchParams?.view === "collectors" ? "collectors" : "discover";
    const [{timeline, featured, nextCursor, arkMoments, arkMomentsFromFeed}, collectors, context, debatesEnabled, debates, words, messages] = await Promise.all([
        getDiscoverTimelineBundle(INITIAL_DISCOVER_TIMELINE_LIMIT),
        getDiscoverCollectors(INITIAL_COLLECTOR_LIMIT),
        getAuthenticatedAppContext(),
        // 3.4 R9: Debates hidden, so the feed neither reads nor pins them.
        entryHidden("debates") ? Promise.resolve(false) : loadDebatesEnabled(),
        entryHidden("debates") ? Promise.resolve([]) : getDiscoverDebates(12),
        getCompanionWords(params.locale),
        loadLocaleMessages(params.locale).catch(() => null)
    ]);

    return (
        <AppHomeWordsProvider words={appHomeWords(messages?.appHome)}>
        <h1 className="sr-only">{appShellWords(messages?.appShell).discover}</h1>
        <DiscoverHome
            locale={params.locale}
            timeline={timeline}
            timelineCursor={nextCursor}
            featured={featured}
            collectors={collectors}
            initialSegment={initialSegment}
            syncPostUrls
            viewerUserId={context?.profile.id ?? null}
            debates={debatesEnabled ? debates : []}
            debateWords={debatesEnabled ? words : null}
            arkMomentWords={arkMomentWords(messages)}
            feedArkMoments={arkMomentsFromFeed ? arkMoments ?? [] : null}
        />
        </AppHomeWordsProvider>
    );
}
