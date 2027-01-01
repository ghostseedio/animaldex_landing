import factsFile from "@/data/catalogue-animal-facts.json";
import type {SpeciesEntry} from "@/data/species";

type FieldGuide = NonNullable<SpeciesEntry["databaseSource"]>["fieldGuide"];
type AnimalFacts = {
    /** The right spelling, where the catalogue has a wrong one. */
    scientificName?: string;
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
 * Field guides written without sources: those of July 2026, whose sentence patterns were put into plain lines on
 * 31 December, and those of 60 new animals of 29 December. A real rewrite carries a version of its own.
 */
const WITHOUT_SOURCES = ["where_to_look_v1_20260731", "fill_20261229"];

/** The app's short guide of 31 December. It has sources, but ours was written from it, and ours alone says what to do after a bite or a sting. */
const SHORTER_THAN_OURS = "page_lesson_20261231";

/**
 * The catalogue's entry with our hand-written facts in the places where the catalogue says nothing, or says it without
 * sources or shorter. A field somebody has since written in the catalogue wins, so the file needs no care when the snapshot is
 * refreshed.
 */
export function withCatalogueAnimalFacts(entry: SpeciesEntry): SpeciesEntry {
    const facts = CATALOGUE_ANIMAL_FACTS[entry.slug];
    if (!facts) return entry;

    const {analysis, premiumDetails, databaseSource} = entry;
    const oursFirst = [...WITHOUT_SOURCES, SHORTER_THAN_OURS].includes(databaseSource?.fieldGuideVersion ?? "");
    const open = (theirs: string | null) => oursFirst || saysNothing(theirs);
    // An entry whose opening is empty has no list of its own either: its lists are the same pattern cut in pieces.
    const patterned = open(analysis.summary);
    const text = (theirs: string, ours: string | undefined) => (ours && open(theirs) ? ours : theirs);
    const lines = (theirs: string[], ours: string[] | undefined) => (ours && (patterned || !theirs.length || theirs.some(saysNothing)) ? ours : theirs);

    // Our regions always count: the catalogue often names none, or one the map does not know ("asia").
    const theirRegions = /^Native range keys: [^.]*\.\s*/i.exec(analysis.habitat)?.[0] ?? "";
    const regions = facts.regions ? `Native range keys: ${facts.regions.join(", ")}. ` : theirRegions;
    const habitat = `${regions}${facts.habitat && open(analysis.habitat) ? facts.habitat : analysis.habitat.slice(theirRegions.length)}`;

    const scientificName = facts.scientificName ?? analysis.scientificName;
    return {
        ...entry,
        searchIntents: entry.searchIntents.map((term) => (term === analysis.scientificName ? scientificName : term)),
        analysis: {
            ...analysis,
            scientificName,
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
        ...(databaseSource && facts.fieldGuide ? {databaseSource: {...databaseSource, fieldGuide: fieldGuideWith(databaseSource.fieldGuide, facts.fieldGuide, open)}} : {})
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

function fieldGuideWith(theirs: FieldGuide, ours: Partial<FieldGuide>, open: (text: string | null) => boolean): FieldGuide {
    const guide = {...theirs};
    for (const key of Object.keys(ours) as Array<keyof FieldGuide>) {
        if (open(theirs[key])) guide[key] = ours[key] ?? null;
    }
    return guide;
}
