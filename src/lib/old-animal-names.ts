import oldAnimalNames from "@/data/old-animal-names.json";
import renamedSpecies from "@/data/renamed-species-slugs.json";

/**
 * The address an animal had before its page got a common-name one: the catalogue's own name for it ("python_regius",
 * once /animals/python-regius, now /animals/ball-python). Google still asks for these pages, and each has one clear new
 * home, the same animal's page. The list is made with the page snapshots (scripts/refreshRenamedSpeciesSlugs.mts);
 * `closedSeoRedirectPath` sends a visitor on.
 */

type NamedPage = {slug: string; normalizedIdentityKey?: string | null};

/** Names the catalogue made up for itself, never an address worth keeping. */
const INTERNAL_NAME = /(^|-)(capture|legacy|hidden|duplicate)(-|$)/;

export const addressOfIdentityKey = (key: string) => key.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "");

/** Every old name that leads nowhere today, with the page of its animal. `taken`: addresses that are a page or are forwarded already. */
export function collectOldAnimalNames(pages: NamedPage[], taken: ReadonlySet<string>): Record<string, string> {
    const found = new Map<string, string | null>();
    for (const {slug, normalizedIdentityKey} of pages) {
        const old = normalizedIdentityKey ? addressOfIdentityKey(normalizedIdentityKey) : "";
        if (!old || old === slug || taken.has(old) || INTERNAL_NAME.test(old)) continue;
        // One name for two animals leads to neither.
        found.set(old, found.has(old) && found.get(old) !== slug ? null : slug);
    }
    const kept = Array.from(found).filter((entry): entry is [string, string] => entry[1] !== null);
    return Object.fromEntries(kept.sort(([a], [b]) => a.localeCompare(b)));
}

/** The current page address of an animal's old name, or null. */
export function currentAnimalAddress(old: string): string | null {
    const lists = [oldAnimalNames.names, renamedSpecies.redirects] as Array<Record<string, string>>;
    for (const names of lists) if (Object.prototype.hasOwnProperty.call(names, old)) return names[old] ?? null;
    return null;
}
