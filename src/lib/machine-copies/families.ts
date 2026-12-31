/**
 * Every plain-text copy the site has, and the module that writes it. A module is loaded when the first copy of its
 * family is asked for: together they read most of the site's data files.
 */
import {loadArkWeek} from "@/lib/ark-week/on";
import movedGuides from "@/data/moved-guides.json";
import renamedSpecies from "@/data/renamed-species-slugs.json";
import {isPublishedClosedSeoSlug} from "@/lib/closed-seo-namespaces";
import {reversedComparisonSlug} from "@/lib/comparison-slug";
import {pagePathOf, type CopyFamily, type CopyPage, type CopyTarget} from "@/lib/machine-copies/paths";
import {originalAnimalSlug, originalLessonSlug} from "@/lib/same-animal-pages";

/** The text of a guide, or null when there is no such guide. */
type RenderGuide = (slug: string) => string | null | Promise<string | null>;

const FAMILIES: Record<CopyFamily, () => Promise<RenderGuide>> = {
    "animals": async () => (await import("@/lib/machine-copies/species")).speciesCopy,
    "locations": async () => (await import("@/lib/machine-copies/locations")).locationCopy,
    "animal-powers": async () => (await import("@/lib/machine-copies/lessons")).lessonCopy,
    "comparisons": async () => (await import("@/lib/machine-copies/comparisons")).comparisonCopy,
    "animal-hybrids": async () => (await import("@/lib/machine-copies/hybrids")).hybridCopy,
    "pokemon-animals": async () => (await import("@/lib/machine-copies/pokemon")).pokemonCopy,
    "tier-list": async () => {
        const [{tierListCopy}, {arkListCopy}] = await Promise.all([import("@/lib/machine-copies/tier-lists"), import("@/lib/machine-copies/ark-lists")]);
        return (slug) => tierListCopy(slug) ?? arkListCopy(slug);
    },
    "qualities": async () => (await import("@/lib/machine-copies/qualities")).qualityCopy,
    "blog": async () => (await import("@/lib/machine-copies/blog")).blogCopy
};

const lists = () => import("@/lib/machine-copies/lists");
const appPages = () => import("@/lib/machine-copies/app-pages");

const PAGES: Record<CopyPage, () => Promise<string>> = {
    "animals": async () => (await import("@/lib/machine-copies/indexes")).animalsIndexCopy(),
    "locations": async () => (await import("@/lib/machine-copies/indexes")).locationsIndexCopy(),
    "animal-powers": async () => (await lists()).lessonsListCopy(),
    "comparisons": async () => (await lists()).comparisonsListCopy(),
    "animal-hybrids": async () => (await lists()).hybridsListCopy(),
    "pokemon-animals": async () => (await lists()).pokemonListCopy(),
    "tier-list": async () => (await lists()).tierListsListCopy(),
    "qualities": async () => (await lists()).qualitiesListCopy(),
    "blog": async () => (await import("@/lib/machine-copies/blog")).articlesListCopy(),
    "legendary-earth-beasts": async () => (await lists()).legendaryBeastsListCopy(),
    "index": async () => (await import("@/lib/machine-copies/llms")).homeCopy(),
    "how-it-works": async () => (await import("@/lib/machine-copies/pages")).howItWorksCopy(),
    "ark": async () => (await appPages()).arkCopy(),
    "ark/how-it-works": async () => (await appPages()).arkHowCopy(),
    "about": async () => (await appPages()).aboutCopy(),
    "support": async () => (await appPages()).supportCopy(),
    "advice-fatigue": async () => (await import("@/lib/machine-copies/pages")).adviceFatigueCopy()
};

/** The Markdown of one guide or page; null when there is no such guide. */
export async function renderCopy(target: CopyTarget): Promise<string | null> {
    await loadArkWeek();
    return "page" in target ? PAGES[target.page]() : (await FAMILIES[target.family]())(target.slug);
}

const renamedSlugs = (renamedSpecies as {redirects: Record<string, string>}).redirects;
const MOVED: Partial<Record<CopyFamily, Readonly<Record<string, string>>>> = {
    "animals": {...renamedSlugs, ...movedGuides.animals},
    "animal-powers": {...renamedSlugs, ...movedGuides["animal-powers"]},
    "comparisons": movedGuides.comparisons,
    "tier-list": movedGuides["tier-list"]
};

/** Guides whose address leads to another one: next.config.js forwards the page, and this forwards its copy. */
export function movedGuidePath(target: CopyTarget): string | null {
    if ("page" in target) return null;
    const moved = MOVED[target.family];
    if (moved && Object.prototype.hasOwnProperty.call(moved, target.slug)) {
        const to = moved[target.slug];
        return to.startsWith("/") ? to : `/${target.family}/${to}`;
    }
    if (target.family !== "comparisons" || isPublishedClosedSeoSlug("comparisons", target.slug)) return null;
    // "cheetah-vs-leopard" is the page of "leopard-vs-cheetah".
    const reversed = reversedComparisonSlug(target.slug);
    return reversed && isPublishedClosedSeoSlug("comparisons", reversed) ? `/comparisons/${reversed}` : null;
}

/** The page a copy names as its original: of the two pages some animals have, the one that counts. */
export function originalPathOf(target: CopyTarget): string {
    if ("page" in target) return pagePathOf(target);
    const original = target.family === "animals" ? originalAnimalSlug : target.family === "animal-powers" ? originalLessonSlug : null;
    return pagePathOf(original ? {...target, slug: original(target.slug)} : target);
}
