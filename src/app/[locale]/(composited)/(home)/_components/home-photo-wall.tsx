import Link from "@/app/[locale]/_components/link";
import type {HomeWallPhoto} from "@/data/home-photo-wall";

export type HomePhotoWallWords = {
    /** "{animal}, photographed in {place} by @{handle}". */
    alt: (photo: HomeWallPhoto) => string;
    /** "by @{handle}". */
    by: (photo: HomeWallPhoto) => string;
};

/** What each of the twelve tiles looks like, said once on the list instead of twelve times in the page. */
const wallLook = [
    "grid grid-cols-2 gap-px border-y border-line-200 bg-line-200 md:grid-cols-4 xl:grid-cols-6",
    "[&>li]:bg-canvas-950 light:[&>li]:bg-surface-900",
    "[&_a]:relative [&_a]:block [&_a]:aspect-[4/3] [&_a]:overflow-hidden [&_a]:bg-surface-900 [&_a:focus-visible]:outline [&_a:focus-visible]:outline-2 [&_a:focus-visible]:-outline-offset-2 [&_a:focus-visible]:outline-primary-300",
    "[&_img]:h-full [&_img]:w-full [&_img]:select-none [&_img]:object-cover [&_img]:transition-transform [&_img]:duration-700 [&_img]:ease-out [&_a:hover>img]:scale-[1.04] motion-reduce:[&_img]:transition-none",
    // The shade behind the words, then the animal's name, then where and by whom.
    "[&_i]:absolute [&_i]:inset-x-0 [&_i]:bottom-0 [&_i]:h-2/3 [&_i]:bg-gradient-to-t [&_i]:from-black/80 [&_i]:via-black/35 [&_i]:to-transparent",
    "[&_p]:absolute [&_p]:inset-x-0 [&_p]:bottom-0 [&_p]:flex [&_p]:flex-col [&_p]:gap-0.5 [&_p]:px-2.5 [&_p]:pb-2 [&_p]:text-white sm:[&_p]:px-3 sm:[&_p]:pb-2.5",
    "[&_b]:truncate [&_b]:font-display [&_b]:text-[0.95rem] [&_b]:font-bold [&_b]:leading-tight sm:[&_b]:text-lg",
    "[&_span]:overflow-hidden [&_span]:text-[10.5px] [&_span]:font-semibold [&_span]:leading-tight [&_span]:text-white/80 [&_span]:[-webkit-box-orient:vertical] [&_span]:[-webkit-line-clamp:2] [&_span]:[display:-webkit-box] sm:[&_span]:text-xs"
].join(" ");

/**
 * Real photographs by AnimalDex people, today's set (landing photos lane, owner 2026-12-11): a flush grid, no gaps but
 * hairlines, no rounded cards, edge to edge. Each tile says what it is, where, and by whom. The pictures are the card
 * renditions (640 px) of public captures, never the originals; they cannot be dragged, and the site-wide capture media guard (`CaptureMediaGuard`) keeps the browser's save menu off them.
 * Twelve tiles: 6 x 2 on a desktop, 4 x 3 on a tablet, 2 x 6 on a phone.
 */
export default function HomePhotoWall({photos, words}: {photos: HomeWallPhoto[]; words: HomePhotoWallWords}) {
    return (
        <div data-capture-media="">
            <ul className={wallLook}>
                {photos.map((photo, index) => (
                    <li key={index}>
                        <Link href={photo.href} className="theme-dark">
                            {/* eslint-disable-next-line @next/next/no-img-element */}
                            <img src={photo.thumb} alt={words.alt(photo)} width={640} height={480} loading={index < 4 ? "eager" : "lazy"} decoding="async" draggable={false} />
                            <i aria-hidden="true" />
                            <p><b>{photo.animal}</b><span>{`${photo.place} · ${words.by(photo)}`}</span></p>
                        </Link>
                    </li>
                ))}
            </ul>
        </div>
    );
}
