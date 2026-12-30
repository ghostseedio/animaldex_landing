/**
 * The long words of /ark/how-it-works, section by section, said as the server runs the Ark today. Pure: the page and its
 * plain-text copy read the switches and hand them over, so the two cannot tell different rules.
 */
import {arkAgeRisk, arkHeartsEscape, arkHeartsVariant, type ArkHeartsRules} from "@/lib/ark-hearts-rules";

const SECTIONS = ["captures", "islands", "condition", "food", "breeding", "seasons", "honesty"] as const;

export type ArkHowSection = {id: string; title: string; paragraphs: string[]};

export type ArkHowRules = {
    /** The year seeds are published: the fairness section stands before "what the Ark isn't". */
    fair: boolean;
    heartsRules: ArkHeartsRules | null | undefined;
    /** How surviving works, in its own words, once Survival is on: it takes the place of the old heart price and rules. */
    surviving: {title: string; text: string} | null;
};

/**
 * "hearts" (what a heart does) stands after the lifespans while the server's `hearts_escape` is on: the page says nothing of
 * hearts until a heart is a survived attack, so with the switch off it is exactly what it was.
 */
function sectionsFor(fair: boolean, hearts: boolean): readonly string[] {
    const after = SECTIONS.indexOf("seasons") + 1;
    const base: readonly string[] = hearts ? [...SECTIONS.slice(0, after), "hearts", ...SECTIONS.slice(after)] : SECTIONS;
    return fair ? [...base.slice(0, -1), "fair", base[base.length - 1]] : base;
}

/** `say` gives a key's words ("food.p1"), "" where there are none. */
export function arkHowText(say: (key: string) => string, {fair, heartsRules, surviving}: ArkHowRules): ArkHowSection[] {
    // A heart a survived attack (the server's `hearts_escape`), and whether old age is final or still returns.
    const hearts = arkHeartsEscape(heartsRules) && Boolean(say("hearts.title"));
    // (AGE-RISK, the server's `age_risk`: a free animal's end is mostly not old age, and the Ark does not always know of what.)
    const lifespan = arkAgeRisk(heartsRules) && say("seasons.p3Risk") ? "p3Risk" : "p3";
    const keyOf = (id: string, key: string) => id === "hearts" && key === "p2" ? arkHeartsVariant(heartsRules, "p2", "p2", "p2Old")
        : id === "seasons" && key === "p3" ? lifespan : key;

    return sectionsFor(fair, hearts).map((id) => id === "hearts" && surviving
        ? {id, title: surviving.title, paragraphs: [surviving.text]}
        : {id, title: say(`${id}.title`), paragraphs: ["p1", "p2", "p3", "p4"].map((key) => say(`${id}.${keyOf(id, key)}`)).filter(Boolean)});
}
