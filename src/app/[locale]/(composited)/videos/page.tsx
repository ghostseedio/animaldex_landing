import type {Metadata} from "next";
import {languageAlternates} from "@/lib/seo/page-metadata";
import Image from "next/image";
import {notFound} from "next/navigation";
import Link from "@/app/[locale]/_components/link";
import PageOffer from "@/components/store/page-offer";
import {SOURCE_LABELS} from "@/lib/content-video/source-paths";
import {listPublishedContentVideos, type PublishedContentVideoListing} from "@/lib/content-video/store";
import {locationGuideWords} from "@/lib/location-guide-words";
import {fillLocationsWords} from "@/lib/page-locations-words";
import {videoWatchPath} from "@/lib/video-sitemap";

// Every published page video, newest first, each linking to its watch page:
// the hub that gives the watch pages internal links. English only.

export const revalidate = 3600;

export function generateStaticParams() {
    return [];
}

export const metadata: Metadata = {
    title: "Short Animal Videos: Rankings and Wild Facts",
    description: "Short animal videos from AnimalDex: the fastest and strongest animals ranked, imagined hybrids and the wildest facts, each with its full story and sources.",
    // English only: en and x-default (SEO lane S3).
    alternates: {canonical: "/videos", languages: languageAlternates("/videos", {englishOnly: true})}
};

/** How many stand open; the others fold, each still a link in the page. */
const OPEN_VIDEOS = 20;

/** The look of the list, said once on it: tall posters, two beside each other on a phone. */
const posterList = [
    "tiles tiles-photo sm:grid-cols-3 lg:grid-cols-5 [&_img]:aspect-[9/16]",
    "[&_h2]:mt-2 [&_h2]:font-sans [&_h2]:text-[1.0625rem] [&_h2]:font-semibold [&_h2]:leading-snug [&_h2]:text-white [&_h2+p]:mt-0.5"
].join(" ");

function Posters({videos, className = ""}: {videos: PublishedContentVideoListing[]; className?: string}) {
    return (
        <ul className={`${posterList} ${className}`}>
            {videos.map((video) => (
                <li key={`${video.type}/${video.slug}`}>
                    <Link href={videoWatchPath(video.type, video.slug)}>
                        {/* (Asked for at the size of its tile: the poster is a full HD frame. Its name stands under it.) */}
                        <Image src={video.posterUrl!} alt="" width={270} height={480} />
                        <h2>{video.title}</h2>
                        <p>{SOURCE_LABELS[video.type]}</p>
                    </Link>
                </li>
            ))}
        </ul>
    );
}

export default async function VideosPage({params}: {params: {locale: string}}) {
    if (params.locale !== "en") notFound();
    const videos = (await listPublishedContentVideos()).filter((video) => video.posterUrl);
    const folded = videos.slice(OPEN_VIDEOS);
    return (
        <div className="page flex flex-col gap-10 md:gap-14">
            <div className="page-head">
                <h1>Animal videos</h1>
                <p>The fastest and strongest animals ranked, imagined hybrids and the strangest true facts, each under a minute and each with the full story behind it.</p>
            </div>
            <div>
                <Posters videos={videos.slice(0, OPEN_VIDEOS)} />
                {folded.length ? (
                    <details className="fold mt-8 border-t border-white/10">
                        <summary>{fillLocationsWords(locationGuideWords("en").hubMoreAnimals, {count: folded.length})}</summary>
                        <Posters videos={folded} className="!max-w-none pt-2" />
                    </details>
                ) : null}
            </div>
            <PageOffer placement="page_videos" utmContent="hub" uiSource="video_offer" />
        </div>
    );
}
