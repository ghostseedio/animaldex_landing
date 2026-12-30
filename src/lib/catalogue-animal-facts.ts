import factsFile from "@/data/catalogue-animal-facts.json";
import type {SpeciesEntry} from "@/data/species";

type FieldGuide = NonNullable<SpeciesEntry["databaseSource"]>["fieldGuide"];
type AnimalFacts = {
    summary?: string;
    identification?: string[];
    behaviorTraits?: string[];
    whyInteresting?: string[];
    lookalikes?: string[];
    /** Native region keys (src/data/native-range.ts), where the catalogue has none or the wrong ones. */
    regions?: string[];
    habitat?: string;
    fieldGuide?: Partial<FieldGuide>;
};

export const CATALOGUE_ANIMAL_FACTS = factsFile.animals as Record<string, AnimalFacts>;

/**
 * Text of the catalogue that says nothing about the animal: the placeholder of a new entry ("… is an indexed AnimalDex
 * species with a field profile …") and the sentence patterns of July 2026 ("… is framed by …", "… make the Flashperch
 * principle specific rather than generic").
 */
const EMPTY_TEXT = new RegExp([
    "indexed AnimalDex species with a field profile", "maintained in the live AnimalDex field guide", "^Recognized in AnimalDex as",
    " is framed by ", "principle specific rather than generic", "this is not a decorative trait", "biological superpower:", "principle fit:",
    "symbolic fit is steady", "same pressures that shape the adults", "sex differences depend on the exact species",
    "needs the exact setting where", "because the environment rewards", "the habitat gives the principle its shape",
    "depends on a habitat-specific strategy", "the reason the principle works", "reading a low-energy world",
    "becomes the pause\\. that fits the lesson", "protecting age is part of protecting the strategy", "^native range keys: [^.]*\\.?\\s*$",
    "that environment explains", "^principle in the body:", "^habitat power:", "^daily behavior:", "^survival pressure:", "part of the lesson because feeding",
    "why the power has consequences", "supports the same pattern:", "read through the principle rather than", "^offspring strategy connects to the lesson",
    "^important pressures include", "^its activity rhythm centers on", "read through repeated use of", "inside the same logic:", "^where male and female differences are visible"
].join("|"), "i");

export function saysNothing(text: string | null | undefined): boolean {
    return !text?.trim() || EMPTY_TEXT.test(text.trim());
}

/**
 * The catalogue's entry with our hand-written facts in the places where the catalogue says nothing. A field somebody has
 * since written in the catalogue wins, so the file needs no care when the snapshot is refreshed.
 */
export function withCatalogueAnimalFacts(entry: SpeciesEntry): SpeciesEntry {
    const facts = CATALOGUE_ANIMAL_FACTS[entry.slug];
    if (!facts) return entry;

    const {analysis, premiumDetails, databaseSource} = entry;
    // An entry whose opening is empty has no list of its own either: its lists are the same pattern cut in pieces.
    const patterned = saysNothing(analysis.summary);
    const text = (theirs: string, ours: string | undefined) => (ours && saysNothing(theirs) ? ours : theirs);
    const lines = (theirs: string[], ours: string[] | undefined) => (ours && (patterned || !theirs.length || theirs.some(saysNothing)) ? ours : theirs);

    const regionLine = facts.regions && patterned
        ? `Native range keys: ${facts.regions.join(", ")}. `
        : /^Native range keys: [^.]*\.\s*/i.exec(analysis.habitat)?.[0] ?? "";
    const habitat = facts.habitat && saysNothing(analysis.habitat) ? `${regionLine}${facts.habitat}` : analysis.habitat;

    return {
        ...entry,
        analysis: {
            ...analysis,
            summary: text(analysis.summary, facts.summary),
            identification: lines(analysis.identification, facts.identification),
            habitat,
            nativeRange: habitat === analysis.habitat ? analysis.nativeRange : habitat
        },
        premiumDetails: {
            ...premiumDetails,
            behaviorTraits: lines(premiumDetails.behaviorTraits, facts.behaviorTraits ?? facts.identification),
            whyInteresting: lines(premiumDetails.whyInteresting, facts.whyInteresting),
            lookalikes: lines(premiumDetails.lookalikes, facts.lookalikes)
        },
        ...(databaseSource && facts.fieldGuide ? {databaseSource: {...databaseSource, fieldGuide: fieldGuideWith(databaseSource.fieldGuide, facts.fieldGuide)}} : {})
    };
}

/** Facts of the catalogue in other words: one was written for its editors, one knew the brown bear only from the north of Asia. */
const REWORDED: Record<string, string> = {
    "Its long body makes it a strong real-species anchor for Korean dragon forms.": "Its long body is close to the dragons of Korean art, which look more like snakes than lizards.",
    "Brown bears have the widest range of any living bear, spanning parts of North America, Europe, and northern Asia.": "Brown bears have the widest range of any living bear, spanning parts of North America, Europe, and Asia."
};

export function repairedFacts(facts: readonly string[]): string[] {
    return facts.map((fact) => REWORDED[fact] ?? fact);
}

/** The catalogue's field guide without a slip of its own: a search and replace there turned "The lifespan lesson is" into "The lifespan why is". */
export function repairedFieldGuide(guide: FieldGuide): FieldGuide {
    return guide.lifespanEstimate?.includes("The lifespan why is") ? {...guide, lifespanEstimate: guide.lifespanEstimate.replace("The lifespan why is", "The lifespan lesson is")} : guide;
}

function fieldGuideWith(theirs: FieldGuide, ours: Partial<FieldGuide>): FieldGuide {
    const guide = {...theirs};
    for (const key of Object.keys(ours) as Array<keyof FieldGuide>) {
        if (saysNothing(theirs[key])) guide[key] = ours[key] ?? null;
    }
    return guide;
}
