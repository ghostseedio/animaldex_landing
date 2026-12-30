import type {Metadata} from "next";
import {notFound, redirect} from "next/navigation";
import Link from "@/app/[locale]/_components/link";
import ShareVideoButton from "@/components/video-page/share-video-button";
import VideoPageView from "@/components/video-page/video-page-view";
import {getAuthenticatedAppContext} from "@/data/authenticated-app";
import {getOwnedCaptureVideo, playableVideo} from "@/data/capture-videos";
import {arkMomentWords} from "@/lib/ark-moments";
import {templateSafeTitle} from "@/lib/brand-title";
import {phase2WordsOf} from "@/lib/ark-phase2-words";
import {videoIdOf, videoPageContent} from "@/lib/capture-video-page";
import {publicVideoLink} from "@/lib/capture-videos";
import {getLocalePath} from "@/lib/site";
import {readOnce} from "@/loaders/app-page-title";
import {loadLocaleMessages} from "@/loaders/locale";

// One video of the signed-in viewer's own animal (3.4 P3c): `capture_video_v1` answers only for the card's owner, so
// anybody else, and a video that is not there, is a 404. Never cached and never indexed. "Share" stands here only for a
// video everybody can open, with the link of its public page; under any other one stands that only its owner sees it.

export const dynamic = "force-dynamic";

const readVideo = readOnce(getOwnedCaptureVideo);

async function videoWords(locale: string) {
    const messages = await loadLocaleMessages(locale).catch(() => null);
    return {words: phase2WordsOf(messages?.companions?.ark), momentWords: arkMomentWords(messages)};
}

export async function generateMetadata({params}: {params: {locale: string; id: string}}): Promise<Metadata> {
    const robots = {index: false, follow: false};
    const id = videoIdOf(params.id);
    // Without a session the page sends the visitor to the sign-in; a failed read is the page's to tell.
    const row = id ? await readVideo(id).catch(() => null) : null;
    if (!row) return {robots};
    const {words, momentWords} = await videoWords(params.locale);
    const {title} = videoPageContent({row, words: words.videoPage, kindWords: words.moments, momentWords, locale: params.locale});
    return {title: templateSafeTitle(title), robots};
}

export default async function AppVideoPage({params}: {params: {locale: string; id: string}}) {
    const context = await getAuthenticatedAppContext();
    if (!context) redirect(getLocalePath(params.locale, `/account?next=${encodeURIComponent(`/app/videos/${params.id}`)}`));
    const id = videoIdOf(params.id);
    if (!id) notFound();
    const row = await readVideo(id);
    if (!row) notFound();
    const playable = await playableVideo(row);
    if (!playable) notFound();

    const {words, momentWords} = await videoWords(params.locale);
    const content = videoPageContent({row, words: words.videoPage, kindWords: words.moments, momentWords, locale: params.locale});
    const shareUrl = publicVideoLink(row);

    return (
        <VideoPageView
            videoUrl={playable.videoUrl}
            posterUrl={playable.posterUrl}
            title={content.title}
            kindLabel={content.kindLabel}
            lines={content.lines}
            powerLine={content.powerLine}
            locale={params.locale}
            top={(
                <Link href={row.captureId ? `/app/capture/${encodeURIComponent(row.captureId)}` : "/app"} className="inline-flex min-h-9 items-center gap-1.5 self-start text-sm font-bold text-white/70 hover:text-white">
                    <span aria-hidden="true">←</span> {words.videoPage.back}
                </Link>
            )}
        >
            {shareUrl
                ? <ShareVideoButton url={shareUrl} title={content.title} label={words.moments.share} copiedLabel={words.moments.copied} />
                : <p className="w-full text-sm font-semibold text-white/60">{words.videoPage.privateNote}</p>}
        </VideoPageView>
    );
}
