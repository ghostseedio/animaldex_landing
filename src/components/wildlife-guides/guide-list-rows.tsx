"use client";

/* eslint-disable @next/next/no-img-element -- guide photos come from the storage, ready-made */
import {useEffect, useState, type ReactNode} from "react";
import Link from "@/app/[locale]/_components/link";
import {guidePhotoSources, type PackedPhotos} from "@/lib/guide-list-photos";

/** One guide, in the words the list shows. */
export type GuideListRow = {
    href: string;
    title: string;
    place: string;
    animals: string;
    price: string;
    photos: PackedPhotos;
};

/** Rows whose photos are in the HTML: the first screens. The rest are put in as soon as the page runs, each to load when it comes near. */
const ROWS_WITH_PHOTOS = 12;

/** What every row looks like, said once on the list: the look of `GuideRow` (guide-ui.tsx), which lists of a few use. */
const look = [
    "bg-[#1F1F1F] light:bg-surface-900",
    "[&_a]:flex [&_a]:items-start [&_a]:gap-3.5 [&_a]:border-b [&_a]:border-white/10 [&_a]:px-[18px] [&_a]:py-3.5 [&_a]:transition [&_a:hover]:bg-white/[0.03]",
    "[&_a>span]:grid [&_a>span]:h-[76px] [&_a>span]:w-[76px] [&_a>span]:shrink-0 [&_a>span]:grid-cols-2 [&_a>span]:grid-rows-2 [&_a>span]:gap-px [&_a>span]:overflow-hidden [&_a>span]:bg-white/10",
    "[&_img]:h-full [&_img]:w-full [&_img]:object-cover",
    "[&_a>div]:min-w-0 [&_a>div]:flex-1",
    "[&_h3]:line-clamp-2 [&_h3]:font-sans [&_h3]:text-sm [&_h3]:font-semibold",
    "[&_p]:mt-1 [&_p]:truncate [&_p]:text-xs",
    "[&_div>div]:mt-1.5 [&_div>div]:flex [&_div>div]:items-center [&_div>div]:gap-2",
    "[&_div>span]:min-w-0 [&_div>span]:flex-1 [&_div>span]:truncate [&_div>span]:text-[11px] [&_div>span]:font-semibold",
    "[&_b]:shrink-0 [&_b]:text-xs [&_b]:font-bold"
].join(" ");

/** Four photos share the square; of fewer, the first ones take the room that is left. */
const PHOTO_ROOM: Record<number, string[]> = {1: ["col-span-2 row-span-2"], 2: ["row-span-2", "row-span-2"], 3: ["row-span-2"]};

/**
 * The guides of a public list. A client component for its size: what a server component draws is sent twice, once as
 * HTML and once more, larger, for the script; this one's script gets the rows' words and the ids of their photos.
 *
 * `listUrl` and `site`: the list as structured data, made of the same rows, for search engines.
 */
export function GuideListRows({rows, noPhoto, listUrl, site}: {
    rows: GuideListRow[];
    /** What stands in the square of a guide without photos. */
    noPhoto?: ReactNode;
    /** The page's own address, and the site's with the language's prefix: both without a slash at the end. */
    listUrl: string;
    site: string;
}) {
    const [running, setRunning] = useState(false);
    useEffect(() => setRunning(true), []);
    const list = {
        "@context": "https://schema.org",
        "@type": "ItemList",
        "@id": `${listUrl}#guides`,
        numberOfItems: rows.length,
        itemListElement: rows.map((row, index) => ({"@type": "ListItem", position: index + 1, url: site + row.href}))
    };
    return (
        <>
            <script type="application/ld+json" dangerouslySetInnerHTML={{__html: JSON.stringify(list).replace(/</g, "\\u003c")}} />
            <ul className={look}>
                {rows.map((row, index) => {
                    const photos = guidePhotoSources(row.photos);
                    return (
                        <li key={row.href}>
                            <Link href={row.href}>
                                <span aria-hidden="true">
                                    {index < ROWS_WITH_PHOTOS || running
                                        ? photos.map((src, n) => <img key={n} src={src} alt="" loading="lazy" decoding="async" className={PHOTO_ROOM[photos.length]?.[n]} />)
                                        : null}
                                    {photos.length === 0 ? noPhoto : null}
                                </span>
                                <div>
                                    <h3>{row.title}</h3>
                                    <p className="text-white/60">{row.place}</p>
                                    <div><span className="text-white/45">{row.animals}</span> <b>{row.price}</b></div>
                                </div>
                            </Link>
                        </li>
                    );
                })}
            </ul>
        </>
    );
}
