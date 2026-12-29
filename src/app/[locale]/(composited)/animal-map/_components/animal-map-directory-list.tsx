"use client";

import {escapeHtml} from "@/lib/location-animal-list";

/** One place: its name, its address, what there is to say about it, and the places inside it. */
export type DirectoryLine = [name: string, href: string, text: string, inside?: DirectoryLine[]];

const listHtml = (lines: DirectoryLine[]): string => lines.map(([name, href, text, inside]) =>
    `<li><a href="${escapeHtml(href)}">${escapeHtml(name)}</a>: ${escapeHtml(text)}${inside ? `<ul>${listHtml(inside)}</ul>` : ""}</li>`).join("");

/**
 * The places of one part of the world, as plain links with a line of text each.
 *
 * A client component for its weight, not for its behaviour: Next.js sends what a server component draws a second time
 * for React, and for 640 places that costs 170 kB. From a client component it sends only the props. The links are in the
 * server's HTML either way, and written as one string they give the browser nothing to wake up.
 */
export default function AnimalMapDirectoryList({lines}: {lines: DirectoryLine[]}) {
    return <ul dangerouslySetInnerHTML={{__html: listHtml(lines)}} />;
}
