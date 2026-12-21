import type {Metadata} from "next";
import {notFound, redirect} from "next/navigation";
import Link from "@/app/[locale]/_components/link";
import ShareVideoButton from "@/components/video-page/share-video-button";
import VideoPageView from "@/components/video-page/video-page-view";
import {getAuthenticatedAppContext} from "@/data/authenticated-app";
import {getOwnedCaptureVideo, playableVideo} from "@/data/capture-videos";
import {arkMomentWords} from "@/lib/ark-moments";
import {phase2WordsOf} from "@/lib/ark-phase2-words";
import {appVideoPath, videoIdOf, videoPageContent} from "@/lib/capture-video-page";
import {getLocalePath, getSiteUrl} from "@/lib/site";
import {loadLocaleMessages} from "@/loaders/locale";

// One video of the signed-in viewer's own animal (3.4 P3c): `capture_video_v1` answers only for the card's owner, so
// anybody else, and a video that is not there, is a 404. Never cached and never indexed. Its share link is the public
// page when the video has one (`share_url`), else this page.

export const dynamic = "force-dynamic";
export const metadata: Metadata = {robots: {index: false, follow: false}};

export default async function AppVideoPage({params}: {params: {locale: string; id: string}}) {
    const context = await getAuthenticatedAppContext();
    if (!context) redirect(getLocalePath(params.locale, `/account?next=${encodeURIComponent(`/app/videos/${params.id}`)}`));
    const id = videoIdOf(params.id);
    if (!id) notFound();
    const row = await getOwnedCaptureVideo(id);
    if (!row) notFound();
    const playable = await playableVideo(row);
    if (!playable) notFound();

    const messages = await loadLocaleMessages(params.locale).catch(() => null);
    const words = phase2WordsOf(messages?.companions?.ark);
    const content = videoPageContent({row, words: words.videoPage, kindWords: words.moments, momentWords: arkMomentWords(messages), locale: params.locale});
    const shareUrl = row.shareUrl ?? new URL(appVideoPath(id), getSiteUrl()).toString();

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
            <ShareVideoButton url={shareUrl} title={content.title} label={words.moments.share} copiedLabel={words.moments.copied} />
            <p className="w-full text-xs font-bold text-white/45">{words.videoPage.privateNote}</p>
        </VideoPageView>
    );
}
