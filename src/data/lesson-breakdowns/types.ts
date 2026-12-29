import type {SourceLink} from "@/lib/sourced-content";

/**
 * The full story behind one animal's lesson: what its body and behaviour show, what people have believed about it, where
 * the two agree, and what AnimalDex reads into it. The lesson sentence itself is not here and is not changed by this.
 */

/** A thing science reports about the animal (`does`), and what AnimalDex reads into it (`suggests`). */
export type LessonFeature = {
    feature: string;
    does: string;
    suggests: string;
    sources: SourceLink[];
};

/** Something particular people held, at a stated place and time, by a source that knows. */
export type LessonBelief = {
    people: string;
    place: string;
    /** When it was recorded or held: "1770s", "Today". A living belief says so. */
    period: string;
    belief: string;
    sources: SourceLink[];
};

export type LessonBreakdown = {
    /** The lesson page: /animal-powers/<slug>. */
    slug: string;
    /** The animal as a sentence names it after "the": "honey badger". */
    name: string;
    /** The one thing the animal is about, in one or two words. */
    oneThing: string;
    /** Two sentences saying it. AnimalDex's own reading. */
    about: string;
    /** Which species the facts are about, said above the table. */
    species: string;
    features: LessonFeature[];
    beliefs: LessonBelief[];
    /** What we looked for and did not find. */
    notFound?: string;
    /** Where the beliefs and the science agree, and where they do not: one paragraph each. */
    agreement: {text: string; sources?: SourceLink[]}[];
    life: {tooLittle: string; balanced: string; tooMuch: string; question: string};
    /**
     * For an animal with a symbolism article: the table of beliefs and the comparison stand in that article, and the
     * lesson page gives only this summary and a link, so the two pages do not compete.
     */
    article?: {slug: string; summary: string; linkText: string};
    /** The day this text last changed. */
    updatedAt: string;
};
