/**
 * Which pages carry the quiet "Get the app" prompts (Dec 2026, GA4: the pages
 * real visitors land on, /tier-list, /rankings, /animals, /comparisons,
 * /blog and /ark, gave 34 store taps in a week): a one-line strip under the
 * header on a phone, and a store band before the footer. Pages that already
 * have their own app block (every list, matchup and overview page's one offer, the
 * blog's article call to action, the species pages) keep only what they lack.
 * No words of its own: the label is the header's "Get the app".
 *
 * Pure, so the page list is tested.
 */

import {splitLocalePath} from "@/lib/request-routing";

export type AppPromptPlan = {
    /** The section of the site, for the link's campaign and the click event: `tier-list`, `animals`, `ark`... */
    section: string;
    /** A one-line strip under the header, phones only. */
    strip: boolean;
    /** The store band before the footer. */
    band: boolean;
};

/**
 * `ownInstallSlugs`: the lists that already carry their own app offer
 * (lib/list-campaigns LIST_SLUGS).
 */
export function appPromptFor(pathname: string | null | undefined, ownInstallSlugs: readonly string[] = []): AppPromptPlan | null {
    const {appPath} = splitLocalePath(pathname || "/");
    const parts = appPath.split("/").filter(Boolean);
    const [section, second] = parts;
    switch (section) {
        case "tier-list":
        case "rankings":
            // The overview and its pages have their own offer, and so does every list that names itself here.
            if (!second || second === "page" || ownInstallSlugs.includes(second)) return null;
            return {section, strip: true, band: true};
        case "animals":
            // The index and its pages (/animals/page/2); a species page has its own app block.
            return parts.length === 1 || second === "page" ? {section, strip: true, band: false} : null;
        case "blog":
            // An article, which ends with its own call to action; not the front page and the pages behind it (/blog/page/2).
            return parts.length > 1 && second !== "page" ? {section, strip: true, band: false} : null;
        case "animal-hybrids":
            return {section, strip: true, band: true};
        case "ark":
            // The live Ark is a full-screen scene: no strip over it, a band after it.
            return parts.length === 1 ? {section, strip: false, band: true} : null;
        default:
            return null;
    }
}
