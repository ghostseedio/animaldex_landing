/**
 * Which pages carry the quiet "Get the app" prompts (Dec 2026, GA4: the pages
 * real visitors land on, /tier-list, /rankings, /animals, /comparisons,
 * /blog and /ark, gave 34 store taps in a week): a one-line strip under the
 * header on a phone, and a store band before the footer. Pages that already
 * have their own app block (the twelve big tier lists' install buttons, the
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
 * `ownInstallSlugs`: the rankings that already show the install buttons at
 * the top and after the first entries (lib/tier-list-ask TIER_LIST_INSTALL_SLUGS).
 */
export function appPromptFor(pathname: string | null | undefined, ownInstallSlugs: readonly string[] = []): AppPromptPlan | null {
    const {appPath} = splitLocalePath(pathname || "/");
    const parts = appPath.split("/").filter(Boolean);
    const [section, second] = parts;
    switch (section) {
        case "tier-list":
        case "rankings":
            // The index and its pages are lists too; a list with its own install buttons needs neither.
            if (second && ownInstallSlugs.includes(second)) return null;
            return {section, strip: true, band: parts.length > 1};
        case "comparisons":
            // The page already ends with the store buttons.
            return {section, strip: true, band: false};
        case "compare":
            return {section, strip: parts.length > 1, band: parts.length > 1};
        case "animals":
            // The index and its pages (/animals/page/2); a species page has its own app block.
            return parts.length === 1 || second === "page" ? {section, strip: true, band: false} : null;
        case "blog":
            // The article ends with its own call to action.
            return parts.length > 1 ? {section, strip: true, band: false} : null;
        case "animal-hybrids":
            return {section, strip: true, band: true};
        case "ark":
            // The live Ark is a full-screen scene: no strip over it, a band after it.
            return parts.length === 1 ? {section, strip: false, band: true} : null;
        default:
            return null;
    }
}
