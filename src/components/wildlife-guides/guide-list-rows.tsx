"use client";

/* eslint-disable @next/next/no-img-element -- guide photos come from the storage, ready-made */
import {useEffect, useState, type ReactNode} from "react";
import Link from "@/app/[locale]/_components/link";
import {guidePhotoSources, type PackedPhotos} from "@/lib/guide-list-photos";
import {fillLocationsWords} from "@/lib/page-locations-words";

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

/** Rows shown at once; a longer list folds the rest away. */
const FIRST = 24;

/** What every row looks like, said once on the list: `picks`, with up to four photos in the square. */
const look = [
    "picks [&_a>div]:min-w-0 [&_b]:font-semibold [&_b]:text-white",
    "[&_a>span]:grid [&_a>span]:h-[4.5rem] [&_a>span]:w-[4.5rem] [&_a>span]:shrink-0 [&_a>span]:grid-cols-2 [&_a>span]:grid-rows-2 [&_a>span]:gap-px [&_a>span]:overflow-hidden [&_a>span]:rounded-control [&_a>span]:bg-white/[0.06]",
    "[&_img]:h-full [&_img]:w-full [&_img]:rounded-none [&_img]:bg-transparent [&_img]:p-0 [&_img]:object-cover"
].join(" ");

/** Four photos share the square; of fewer, the first ones take the room that is left. */
const PHOTO_ROOM: Record<number, string[]> = {1: ["col-span-2 row-span-2"], 2: ["row-span-2", "row-span-2"], 3: ["row-span-2"]};

/**
 * The guides of a public list. A client component for its size: what a server component draws is sent twice, once as
 * HTML and once more, larger, for the script; this one's script gets the rows' words and the ids of their photos.
 *
 * `listUrl` and `site`: the list as structured data, made of the same rows, for search engines.
 */
export function GuideListRows({rows, noPhoto, moreLabel, listUrl, site}: {
    rows: GuideListRow[];
    /** What stands in the square of a guide without photos. */
    noPhoto?: ReactNode;
    /** "{count} more", over the guides after the first ones. */
    moreLabel: string;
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
    const draw = (from: number, to: number) => (
        <ul className={look}>
            {rows.slice(from, to).map((row, index) => {
                const photos = guidePhotoSources(row.photos);
                return (
                    <li key={row.href}>
                        <Link href={row.href}>
                            <span aria-hidden="true">
                                {from + index < ROWS_WITH_PHOTOS || running
                                    ? photos.map((src, n) => <img loading="lazy" key={n} src={src} alt="" decoding="async" className={PHOTO_ROOM[photos.length]?.[n]} />)
                                    : null}
                                {photos.length === 0 ? noPhoto : null}
                            </span>
                            <div>
                                <h3>{row.title}</h3>
                                <p>{row.place}</p>
                                <p>{row.animals} · <b>{row.price}</b></p>
                            </div>
                        </Link>
                    </li>
                );
            })}
        </ul>
    );
    // A fold for a few guides would be more trouble than the guides.
    const first = rows.length > FIRST + 6 ? FIRST : rows.length;

    return (
        <>
            <script type="application/ld+json" dangerouslySetInnerHTML={{__html: JSON.stringify(list).replace(/</g, "\\u003c")}} />
            <div className="mt-5">{draw(0, first)}</div>
            {first < rows.length ? (
                <details className="fold border-t border-white/10">
                    <summary>{fillLocationsWords(moreLabel, {count: rows.length - first})}</summary>
                    <div className="!max-w-none">{draw(first, rows.length)}</div>
                </details>
            ) : null}
        </>
    );
}
