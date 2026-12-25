import {ARK_PLACEHOLDER_ICON, arkIconUrl, isArkPlaceholderSlug, noteArkIconless} from "@/ark-scene/placeholder-icon";

/** The kinds the last Ark answer spoke for: aboard, and its `noIcon` says which of them have no drawing. */
let answered: ReadonlySet<string> = new Set();

/** An Ark answer (`/api/ark/voyage`): the kinds without a drawing, and the animals aboard it spoke for. */
export function noteArkIcons(noIcon: unknown, animals: ReadonlyArray<{model_slug: string}>): void {
    noteArkIconless(noIcon);
    answered = new Set(Array.isArray(noIcon) ? animals.map((animal) => animal.model_slug) : []);
}

/**
 * An animal's icon: its own drawing, or the Ark's generic figure. Never another animal's drawing, and never a file name
 * tried out to see whether it is there.
 *
 * A kind the last Ark answer spoke for is known, and its file is asked for directly. Any other (a speaker of a
 * conversation, a kind in a food chain, one that is gone, a card outside the Ark) is only a name here, so the site's
 * artwork route looks it up in the listing and answers with the drawing or the figure.
 */
export function arkNamedIconUrl(slug: string | null | undefined): string {
    const name = slug?.trim() ?? "";
    if (!name || isArkPlaceholderSlug(name)) return ARK_PLACEHOLDER_ICON;
    return answered.has(name) ? arkIconUrl(name) : `/api/species-artwork/${encodeURIComponent(name)}?own=ark`;
}
