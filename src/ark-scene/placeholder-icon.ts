/**
 * The placeholder species' slug and icon (owner decision A13): the light half of `placeholder.ts`, with no three.js,
 * so the page's panel, the tap card and the event decoders can use it without pulling the scene into the page's
 * first JavaScript (decision 246). `placeholder.ts` re-exports all of it.
 */

import {getSpeciesArtworkUrl} from "@/lib/species-artwork";

export const ARK_PLACEHOLDER_PREFIX = "placeholder--";

/** The slug a placeholder species is drawn under when the server sends none. */
export function arkPlaceholderSlug(speciesProfileId: string, fallbackId: string): string {
    const key = (speciesProfileId || fallbackId).toLowerCase().replace(/[^a-z0-9-]/g, "").slice(0, 80) || "unknown";
    return `${ARK_PLACEHOLDER_PREFIX}${key}`;
}

/** A slug made up for a species the server sent with no model (no page, no icon art). */
export function isArkPlaceholderSlug(slug: string | null | undefined): boolean {
    return typeof slug === "string" && slug.startsWith(ARK_PLACEHOLDER_PREFIX);
}

/**
 * What a species without a drawing shows as its icon, in the population panel, the cards, the lists and the far icons:
 * the animal list's paw (`species-directory.tsx`), a sign that is no animal. (It was a small four-legged figure: the
 * wrong animal for an insect, a fish or a bird. The 3D scene keeps that figure as its stand-in model.)
 */
export const ARK_PLACEHOLDER_ICON = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24"><g fill="#b9a789"><ellipse cx="12" cy="17.5" rx="5.2" ry="4.4"/><circle cx="7.1" cy="10.2" r="2.35"/><circle cx="10.4" cy="7.6" r="2.35"/><circle cx="13.6" cy="7.6" r="2.35"/><circle cx="16.9" cy="10.2" r="2.35"/></g></svg>`
)}`;

/** The site's edge turns a burst of drawings away for ten seconds: a little longer, and each is asked for again. */
export const ARK_ICON_AGAIN_MS = 11_000;
export const ARK_ICON_TRIES = 2;

const failures = new WeakMap<object, {url: string; times: number}>();

/**
 * An icon picture that failed to load shows the neutral sign, and is asked for again a little later, at most twice: one that was
 * turned away in a burst or lost on a weak network used to stay the sign until its list was built again (a person's own cat, seen
 * as a paw on its first day). `img` and a drawing's own `image` alike.
 */
export function arkIconFallback(event: {currentTarget: EventTarget | null}): void {
    const node = event.currentTarget as Element | null;
    if (!node) return;
    const name = node.localName === "image" ? "href" : "src";
    const url = node.getAttribute(name);
    if (url === ARK_PLACEHOLDER_ICON) return;
    node.setAttribute(name, ARK_PLACEHOLDER_ICON);
    if (!url || url.startsWith("data:")) return;
    const before = failures.get(node);
    const times = before?.url === url ? before.times + 1 : 1;
    failures.set(node, {url, times});
    if (times > ARK_ICON_TRIES) return;
    setTimeout(() => {
        if (node.isConnected && node.getAttribute(name) === ARK_PLACEHOLDER_ICON) node.setAttribute(name, url);
    }, ARK_ICON_AGAIN_MS);
}

/**
 * The species the server said have no icon art of their own (`/api/ark/voyage`'s `noIcon`, from the `animals` bucket's
 * listing): drawn as the neutral sign without asking the bucket for a file it does not hold (a 400 and a console
 * error each). An entry is a slug, or `[slug, file]` for a species whose art is filed under another of its own names
 * (its page's slug, its identity key; `lib/ark-icons.ts`): that file is asked for instead. Until an answer says (an
 * older server, the listing unavailable), every icon is asked for and a failed one falls back.
 */
let iconless: ReadonlyMap<string, string | undefined> = new Map();

/** An Ark answer's `noIcon`: each one replaces the last (an icon uploaded since is asked for again); anything else is ignored. */
export function noteArkIconless(noIcon: unknown): void {
    if (Array.isArray(noIcon)) iconless = new Map(noIcon.map((one) => ([] as unknown[]).concat(one) as [string, string]));
}

/** A species' icon art, or the neutral sign for a placeholder or a species with no art. */
export function arkIconUrl(slug: string): string {
    const file = iconless.get(slug);
    return isArkPlaceholderSlug(slug) || (iconless.has(slug) && !file) ? ARK_PLACEHOLDER_ICON : getSpeciesArtworkUrl(file ?? slug);
}
