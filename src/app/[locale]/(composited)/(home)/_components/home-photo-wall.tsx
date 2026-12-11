import Link from "@/app/[locale]/_components/link";
import type {HomeWallPhoto} from "@/data/home-photo-wall";

export type HomePhotoWallWords = {
    /** "{animal}, photographed in {place} by @{handle}". */
    alt: (photo: HomeWallPhoto) => string;
    /** "by @{handle}". */
    by: (photo: HomeWallPhoto) => string;
};

/**
 * Real photographs by AnimalDex people, today's set (landing photos lane, owner 2026-12-11): a flush grid, no gaps but
 * hairlines, no rounded cards, edge to edge. Each tile says what it is, where, and by whom. The pictures are the card
 * renditions (640 px) of public captures, never the originals; they cannot be dragged, and the site-wide capture media guard (`CaptureMediaGuard`) keeps the browser's save menu off them.
 * Twelve tiles on a desktop (6 x 2) and a tablet (4 x 3), the first eight on a phone (2 x 4).
 */
export default function HomePhotoWall({photos, words}: {photos: HomeWallPhoto[]; words: HomePhotoWallWords}) {
    return (
        <div data-capture-media="">
            <ul className="grid grid-cols-2 gap-px border-y border-line-200 bg-line-200 md:grid-cols-4 xl:grid-cols-6">
                {photos.map((photo, index) => (
                    <li key={photo.captureId} className={`bg-canvas-950 light:bg-surface-900 ${index >= 8 ? "max-md:hidden" : ""}`}>
                        <Link
                            href={photo.href}
                            className="theme-dark group relative block aspect-[4/3] overflow-hidden bg-surface-900 focus-visible:outline focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-primary-300"
                        >
                            {/* eslint-disable-next-line @next/next/no-img-element */}
                            <img
                                src={photo.thumb}
                                alt={words.alt(photo)}
                                width={640}
                                height={480}
                                loading={index < 4 ? "eager" : "lazy"}
                                decoding="async"
                                draggable={false}
                                className="h-full w-full select-none object-cover transition-transform duration-700 ease-out group-hover:scale-[1.04] motion-reduce:transition-none"
                            />
                            <span aria-hidden="true" className="absolute inset-x-0 bottom-0 h-2/3 bg-gradient-to-t from-black/80 via-black/35 to-transparent" />
                            <span className="absolute inset-x-0 bottom-0 flex flex-col gap-0.5 px-2.5 pb-2 text-white sm:px-3 sm:pb-2.5">
                                <span className="truncate font-display text-[0.95rem] font-bold leading-tight sm:text-lg">{photo.animal}</span>
                                <span className="overflow-hidden text-[10.5px] font-semibold leading-tight text-white/80 [-webkit-box-orient:vertical] [-webkit-line-clamp:2] [display:-webkit-box] sm:text-xs">{photo.place} · {words.by(photo)}</span>
                            </span>
                        </Link>
                    </li>
                ))}
            </ul>
        </div>
    );
}
