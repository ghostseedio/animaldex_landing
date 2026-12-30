import type {Metadata} from "next";
import {templateSafeTitle} from "@/lib/brand-title";
import {notFound} from "next/navigation";
import Image from "next/image";
import Link from "@/app/[locale]/_components/link";
import RankingBreadcrumbs from "@/app/[locale]/(composited)/rankings/_components/ranking-breadcrumbs";
import PageOffer from "@/components/store/page-offer";
import {countdownFits} from "@/app/[locale]/(composited)/_components/page-video/page-video-copy";
import {getExpandedRankingEntries, getRankingPage} from "@/data/rankings";
import {getSpeciesBySlug} from "@/data/species";
import {isVideoSourceType} from "@/lib/content-video/plan";
import {SOURCE_LABELS, sourcePath} from "@/lib/content-video/source-paths";
import {getPublishedVideoForWatch, listPublishedContentVideos} from "@/lib/content-video/store";
import {getAbsoluteAssetUrl, getAbsoluteUrl} from "@/lib/site";
import {videoWatchPath} from "@/lib/video-sitemap";
import {optimizedImageUrl} from "@/lib/optimized-image-url";

// One page video as the main content of its own page (Google indexes a video
// only where it is the page's focus): the player first, then what it covers,
// its full narration as a transcript, the article it comes from, and more
// videos. Rendered on request and cached; English only.

export const revalidate = 3600;
export const dynamicParams = true;

export function generateStaticParams() {
    return [];
}

type WatchPageProps = {params: {locale: string; type: string; slug: string}};

async function load(params: WatchPageProps["params"]) {
    if (params.locale !== "en" || !isVideoSourceType(params.type)) return null;
    return getPublishedVideoForWatch(params.type, params.slug);
}

function clock(seconds: number) {
    const whole = Math.max(0, Math.round(seconds));
    return `${Math.floor(whole / 60)}:${String(whole % 60).padStart(2, "0")}`;
}

/** Was this countdown's list put in a new order after the film was made? */
function countsAnOldOrder(video: NonNullable<Awaited<ReturnType<typeof load>>>) {
    const list = video.type === "ranking" ? getRankingPage(video.slug) : null;
    return Boolean(list) && !countdownFits(video.timeline, getExpandedRankingEntries(list!).slice(0, 10).map(({speciesSlug}) => getSpeciesBySlug(speciesSlug)?.name ?? speciesSlug));
}

function describe(video: NonNullable<Awaited<ReturnType<typeof load>>>) {
    const lines = video.timeline.filter((entry) => entry.kind !== "end").map((entry) => entry.narration).join(" ");
    const lead = video.hookText ? `${video.hookText.charAt(0)}${video.hookText.slice(1).toLowerCase()}. ` : "";
    return `${lead}${lines}`.replace(/\s+/g, " ").trim().slice(0, 155).replace(/\s\S*$/, "…");
}

export async function generateMetadata({params}: WatchPageProps): Promise<Metadata> {
    const video = await load(params);
    if (!video) return {};
    const path = videoWatchPath(video.type, video.slug);
    const title = `${video.title} (Video)`;
    const description = describe(video);
    return {
        // 106 of 164 watch pages ran past 60 characters with " | AnimalDex" (Nov 2026).
        title: templateSafeTitle(title),
        description,
        alternates: {canonical: path},
        openGraph: {
            type: "video.other",
            title,
            description,
            url: getAbsoluteUrl("en", path),
            images: video.posterUrl ? [{url: video.posterUrl, width: 1080, height: 1920, alt: video.title}] : undefined,
            videos: [{url: video.videoUrl, type: "video/mp4", width: 1080, height: 1920}]
        },
        twitter: {card: "summary_large_image", title, description, images: video.posterUrl ? [video.posterUrl] : undefined}
    };
}

export default async function VideoWatchPage({params}: WatchPageProps) {
    const video = await load(params);
    if (!video) notFound();
    const path = videoWatchPath(video.type, video.slug);
    const articlePath = sourcePath(video.type, video.slug);
    const scenes = video.timeline.filter((entry) => entry.kind !== "end" && entry.narration);
    const transcript = scenes.map((entry) => entry.narration).join(" ");
    const ark = video.type === "ark";
    const more = (await listPublishedContentVideos()).filter((other) => other.posterUrl && !(other.type === video.type && other.slug === video.slug)).slice(0, 12);

    const schema = {
        "@context": "https://schema.org",
        "@type": "VideoObject",
        "@id": `${getAbsoluteUrl("en", path)}#video`,
        name: video.title,
        description: describe(video),
        thumbnailUrl: video.posterUrl ? [video.posterUrl] : undefined,
        uploadDate: video.publishedAt,
        contentUrl: video.videoUrl,
        ...(video.durationSeconds ? {duration: `PT${Math.round(video.durationSeconds)}S`} : {}),
        inLanguage: "en",
        isFamilyFriendly: true,
        ...(transcript ? {transcript} : {}),
        isPartOf: {"@type": "WebPage", "@id": getAbsoluteUrl("en", articlePath), name: video.sourceTitle},
        publisher: {"@type": "Organization", name: "AnimalDex", logo: {"@type": "ImageObject", url: getAbsoluteAssetUrl("/images/logo.webp")}}
    };
    const breadcrumbs = {
        "@context": "https://schema.org",
        "@type": "BreadcrumbList",
        itemListElement: [
            {"@type": "ListItem", position: 1, name: "AnimalDex", item: getAbsoluteUrl("en", "/")},
            {"@type": "ListItem", position: 2, name: "Videos", item: getAbsoluteUrl("en", "/videos")},
            {"@type": "ListItem", position: 3, name: video.title, item: getAbsoluteUrl("en", path)}
        ]
    };

    return (
        <article className="page flex flex-col gap-12 md:gap-16">
            <script type="application/ld+json" dangerouslySetInnerHTML={{__html: JSON.stringify([schema, breadcrumbs])}} />
            <div>
                <RankingBreadcrumbs items={[{href: "/videos", label: "Videos"}]} />
                <div className="mt-3 grid gap-6 md:grid-cols-[minmax(0,22rem)_minmax(0,1fr)] md:gap-x-12">
                    <video src={video.videoUrl} poster={video.posterUrl ? optimizedImageUrl(video.posterUrl, 828) : undefined} controls playsInline preload="metadata" className="block aspect-[9/16] w-full max-w-[22rem] rounded-control bg-black object-cover">
                        Your browser cannot play this video.
                    </video>
                    <div className="page-head">
                        <h1>{video.title}</h1>
                        {ark ? (
                            <p>
                                A clip recorded in{" "}
                                <Link href={articlePath} className="link">the AnimalDex Ark</Link>
                                , the shared world where animals come aboard when someone captures them, and steps that work keep them thriving. Its captions come from each animal&apos;s stored field guide and the Ark&apos;s live counts.
                            </p>
                        ) : (
                            <p>
                                A short from AnimalDex, from{" "}
                                <Link href={articlePath} className="link">{video.sourceTitle}</Link>
                                {countsAnOldOrder(video)
                                    ? ". We have checked that list again since this film was made and put it in a new order. The page has the newer figures and their sources."
                                    : ". Every claim in it comes from that page, which has the full detail and sources."}
                            </p>
                        )}
                        <div className="mt-6 flex flex-wrap gap-2">
                            <Link href={articlePath} className="btn btn-main">{ark ? "See the Ark live" : `Read the full ${video.type === "comparison" ? "matchup" : video.type === "ranking" ? "ranking" : "story"}`}</Link>
                            <Link href="/talk-to-animals" className="btn btn-second">Talk to any animal</Link>
                        </div>
                        <div className="mt-6 space-y-1 text-[0.9375rem] leading-6 text-ink-300">
                            <p>{SOURCE_LABELS[video.type]} · Video{video.durationSeconds ? ` · ${clock(video.durationSeconds)}` : ""}</p>
                            <p>Published <time dateTime={video.publishedAt.slice(0, 10)}>{new Date(video.publishedAt).toLocaleDateString("en-GB", {day: "numeric", month: "long", year: "numeric"})}</time>. {ark ? "Recorded in the Ark; its 3D animal models are AI-made." : "AI-narrated, with motion added to some images."}</p>
                        </div>
                    </div>
                </div>
            </div>

            <PageOffer placement="page_videos" utmContent="video" uiSource="video_offer" />

            {scenes.length ? (
                <section aria-labelledby="transcript">
                    <h2 id="transcript" className="part-title">Transcript</h2>
                    {/* (How a line looks is said once, on the list.) */}
                    <ol className="mt-5 max-w-[44rem] space-y-3 text-[1.0625rem] leading-7 text-ink-200 [&>li]:flex [&>li]:gap-3 [&_time]:w-11 [&_time]:shrink-0 [&_time]:tabular-nums [&_time]:text-ink-300">
                        {scenes.map((entry, index) => (
                            <li key={index}>
                                <time dateTime={`PT${Math.max(0, Math.round(entry.start))}S`}>{clock(entry.start)}</time>
                                <span>{entry.overlay ? <strong className="text-white">{/[.!?]$/.test(entry.overlay) ? entry.overlay : `${entry.overlay}.`} </strong> : null}{entry.narration}</span>
                            </li>
                        ))}
                    </ol>
                </section>
            ) : null}

            {more.length ? (
                <section aria-labelledby="more-videos">
                    <div className="flex flex-wrap items-baseline justify-between gap-x-4">
                        <h2 id="more-videos" className="part-title">More animal shorts</h2>
                        <Link href="/videos" className="link py-1.5">All videos</Link>
                    </div>
                    <ul className="tiles tiles-small mt-5 lg:grid-cols-6 lg:gap-x-3 [&_img]:aspect-[9/16] [&_img]:object-cover [&_img]:p-0 [&_p]:line-clamp-3">
                        {more.map((other) => (
                            <li key={`${other.type}/${other.slug}`}>
                                <Link href={videoWatchPath(other.type, other.slug)}>
                                    <Image src={other.posterUrl!} alt="" width={270} height={480} sizes="(min-width: 1024px) 220px, (min-width: 640px) 20vw, 30vw" />
                                    <p>{other.title}</p>
                                </Link>
                            </li>
                        ))}
                    </ul>
                </section>
            ) : null}
        </article>
    );
}
