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
    // The words on their own dark ground, as tall as they are (a photo can be white right under them): the animal's name, then where and by whom.
    "[&_p]:absolute [&_p]:inset-x-0 [&_p]:bottom-0 [&_p]:flex [&_p]:flex-col [&_p]:gap-0.5 [&_p]:bg-[linear-gradient(to_top,rgb(0_0_0/0.85),rgb(0_0_0/0.55)_calc(100%_-_2rem),transparent)]",
    "[&_p]:px-2.5 [&_p]:pb-2 [&_p]:pt-8 [&_p]:text-white [&_p]:[text-shadow:0_1px_3px_rgb(0_0_0/0.85),0_0_10px_rgb(0_0_0/0.5)] sm:[&_p]:px-3 sm:[&_p]:pb-2.5",
    "[&_b]:truncate [&_b]:font-display [&_b]:text-[0.95rem] [&_b]:font-bold [&_b]:leading-tight sm:[&_b]:text-lg",
    "[&_span]:truncate [&_span]:text-[0.8125rem] [&_span]:font-medium [&_span]:leading-tight [&_span]:text-white/85"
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
                            <p><b>{photo.animal}</b>{" "}<span>{photo.place}</span>{" "}<span>{words.by(photo)}</span></p>
                        </Link>
                    </li>
                ))}
            </ul>
        </div>
    );
}
