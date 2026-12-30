import type {Metadata} from "next";
import {notFound} from "next/navigation";
import Link from "@/app/[locale]/_components/link";
import PageOffer from "@/components/store/page-offer";
import {VIDEO_SECONDARY_ACTION} from "@/components/video-page/styles";
import VideoPageView from "@/components/video-page/video-page-view";
import {getPublicCardPage, getPublicVideoPageData} from "@/data/capture-videos";
import {arkMomentWords} from "@/lib/ark-moments";
import {phase2WordsOf} from "@/lib/ark-phase2-words";
import {fillPluralWords} from "@/lib/plural-words";
import {
    arkMomentVideoPath,
    cardVideoPath,
    isPublishedMomentRow,
    videoIdOf,
    videoObjectJsonLd,
    videoPageContent,
    videoPageMetadata,
    type CaptureVideoRow
} from "@/lib/capture-video-page";
import {getSiteUrl} from "@/lib/site";
import {loadLocaleMessages} from "@/loaders/locale";

/**
 * The two public pages of one video of an animal (3.4 P3c), read through `capture_video_public_v1` (the access check):
 * `/videos/ark-moment/<id>`, a published public Ark moment clip, and `/videos/card-video/<id>`, a lesson video, an
 * upload or a moment of a public card. Same layout; the moment page is for search (video sitemap, VideoObject), the
 * card page is for sharing (a private-bucket file is signed per request, so it is not indexed).
 */

export type PublicVideoRoute = "ark-moment" | "card-video";
type PageParams = {locale: string; id: string};

async function load(route: PublicVideoRoute, {locale, id: rawId}: PageParams) {
    const id = videoIdOf(rawId);
    if (!id) return null;
    const data = await getPublicVideoPageData(id, {publicFileOnly: route === "ark-moment"});
    if (!data?.playable) return null;
    const {row, playable} = data;
    // /videos/ark-moment/<id> is only a published public moment; /videos/card-video/<id> is any public video of a card.
    if (route === "ark-moment" ? !isPublishedMomentRow(row) : !row.isPublic) return null;

    const [messages, card] = await Promise.all([
        loadLocaleMessages(locale).catch(() => null),
        route === "card-video" ? getPublicCardPage(row.captureId) : Promise.resolve(null)
    ]);
    const words = phase2WordsOf(messages?.companions?.ark);
    const content = videoPageContent({
        row,
        words: words.videoPage,
        kindWords: words.moments,
        momentWords: arkMomentWords(messages),
        locale,
        cardName: card?.name ?? null
    });
    return {id, row, playable, words, content, card};
}

/** Where search engines should look: a published moment is always its moment page, whichever URL it was opened on. */
function canonicalPath(route: PublicVideoRoute, row: CaptureVideoRow) {
    return route === "ark-moment" || isPublishedMomentRow(row) ? arkMomentVideoPath(row.id) : cardVideoPath(row.id);
}

export async function publicVideoMetadata(route: PublicVideoRoute, params: PageParams): Promise<Metadata> {
    const page = await load(route, params);
    if (!page) return {};
    const publicUrls = page.playable.isPublicUrl;
    return videoPageMetadata({
        title: page.content.title,
        description: page.content.description,
        siteUrl: getSiteUrl(),
        path: canonicalPath(route, page.row),
        publicVideoUrl: publicUrls ? page.playable.videoUrl : null,
        publicPosterUrl: publicUrls ? page.playable.posterUrl : null,
        // A card's own video page is for sharing: its file is signed per request and expires, so it is not for the index.
        robots: route === "card-video" && !isPublishedMomentRow(page.row) ? {index: false, follow: true} : undefined
    });
}

/** The page's body (an async server component is rendered by calling it from the route's own async page). */
export async function renderPublicVideoPage({route, params}: {route: PublicVideoRoute; params: PageParams}) {
    const page = await load(route, params);
    if (!page) notFound();
    const {row, playable, words, content, card} = page;
    const path = canonicalPath(route, row);
    const jsonLd = playable.isPublicUrl
        ? videoObjectJsonLd({
            name: content.title,
            description: content.description,
            pageUrl: new URL(path, getSiteUrl()).toString(),
            videoUrl: playable.videoUrl,
            posterUrl: playable.posterUrl,
            uploadDate: row.createdAt,
            seconds: row.seconds
        })
        : null;

    return (
        <VideoPageView
            videoUrl={playable.videoUrl}
            posterUrl={playable.posterUrl}
            title={content.title}
            kindLabel={row.detail.added === true ? `${content.kindLabel} · ${words.videoPage.notAnalyzed}` : content.kindLabel}
            lines={content.lines}
            powerLine={content.powerLine}
            jsonLd={jsonLd}
            locale={params.locale}
        >
            {content.arkHref ? <Link href={content.arkHref} className={VIDEO_SECONDARY_ACTION}>{words.videoPage.seeInArk}</Link> : null}
            {card ? (
                <Link href={card.href} className={VIDEO_SECONDARY_ACTION}>
                    {card.name ? fillPluralWords(words.videoPage.cardTitle, {name: card.name}, params.locale) : content.title}
                </Link>
            ) : null}
            <PageOffer placement="page_videos" utmContent="video" uiSource="video_offer" language={params.locale} className="mt-4 w-full" />
        </VideoPageView>
    );
}
