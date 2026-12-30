/** The pages at /qualities/<quality>: which one an animal's quality belongs to. */
import {isPublishedClosedSeoSlug} from "@/lib/closed-seo-namespaces";

/**
 * The app's words for a quality this site has had a page for under another name: the app's "Partnership" is the site's
 * "Collaboration". An animal with either word stands on that page, and the page says so.
 */
const APP_WORDS: Readonly<Record<string, readonly string[]>> = {
    "collaboration": ["Partnership"],
    "communication": ["Clear Communication"],
    "consistency": ["Healthy Routine"],
    "craft": ["Craftsmanship"],
    "cunning": ["Strategic Bluffing"],
    "decision-quality": ["Discernment"],
    "direction": ["Sense of Direction"],
    "emotional-intelligence": ["Empathy", "Reading the Room"],
    "endurance": ["Long-Term Endurance"],
    "execution": ["Decisive Action"],
    "family": ["Family Care"],
    "healing": ["Renewal"],
    "high-stakes-decisions": ["Calculated Risk"],
    "independence": ["Self-Reliance"],
    "instinct": ["Trusting Instinct"],
    "intelligence": ["Problem Solving"],
    "long-term-thinking": ["Planning", "Saving for Later"],
    "observation": ["Sharp Observation"],
    "patience": ["Patient Progress"],
    "persistence": ["Determined Pursuit"],
    "protection": ["Protective Strength"],
    "self-command": ["Self-Regulation"],
    "self-trust": ["Quiet Confidence"],
    "signal-control": ["Discretion"],
    "stealth": ["Blending In", "Element of Surprise"],
    "stress-management": ["Composure"],
    "timing": ["Right Timing"],
    "uncertain-environments": ["Versatility"]
};

/** "Night Work" → "night-work" */
export function toQualitySlug(quality: string): string {
    return quality.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "");
}

const PAGE_OF_APP_WORD = new Map(Object.entries(APP_WORDS).flatMap(([page, words]) => words.map((word) => [toQualitySlug(word), page] as const)));

/** The page with the animals of a quality, or null where there is none. */
export function qualityPageSlug(quality: string): string | null {
    const slug = toQualitySlug(quality);
    return isPublishedClosedSeoSlug("qualities", slug) ? slug : PAGE_OF_APP_WORD.get(slug) ?? null;
}

/** What the app calls the quality of a page, where it has other words for it than the name the page goes by. */
export function appWordsOfQualityPage(page: string, name?: string): readonly string[] {
    return (APP_WORDS[page] ?? []).filter((word) => word !== name);
}
