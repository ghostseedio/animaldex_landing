import type {ShortAnswer, SourcedTable} from "@/lib/sourced-content";

export type ListBlock =
    | {kind: "table"; table: SourcedTable}
    | {kind: "answers"; id: string; title: string; intro?: string; items: ShortAnswer[]};

/** What a list says besides its ranking: short tables, answers to the questions people ask in their own words. */
export type ListExtras = {
    /** The first sentence of the page, where "X ranks #1 in this AnimalDex list" is not the whole answer. */
    answer?: string;
    /** Above the full ranking. */
    before?: ListBlock[];
    /** Under it. */
    after?: ListBlock[];
};
