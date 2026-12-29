import type {BlogPost} from "@/data/blog/types";

/**
 * What "Listen to this story" reads out.
 *
 * Every one of those words stands on the page already, so the page marks them (`data-say`) and the button collects them
 * there. It used to be sent the whole article again, as one long text beside the page: 13 to 16 KB of an ordinary post.
 *
 * The saved AI readings are found by their exact words, so what the marks give must be what `buildNarrationText` gives:
 * src/lib/blog-narration.test.ts compares the two for every post of the site.
 */

/** Spread on an element whose own text is read out. */
export const SAY = {"data-say": ""};

/** A mark that names other words than the element shows: they are read in its place, before its children's. */
export const sayInstead = (words: string) => ({"data-say": words});

/** Spread on a table's body: its cells are read one by one. */
export const SAY_CELLS = {"data-say-cells": ""};

const SPOKEN = "[data-say], [data-say-cells] th, [data-say-cells] td";

const FAQ_WORDS = "Frequently asked questions";

export const SAY_FAQ = sayInstead(FAQ_WORDS);

/** The words marked inside `root`, in the page's order. */
export function readMarkedWords(root: ParentNode) {
    return Array.from(root.querySelectorAll<HTMLElement>(SPOKEN), (element) => element.dataset.say || element.textContent || "").join(". ");
}

/** Whether all of a post stands on its page. A header or a section of the writer's own code is a frame, which has no words to collect. */
export function isReadFromPage(post: BlogPost) {
    return Boolean(post.description) && !post.headerHtml && post.sections.every((section) => section.html === undefined);
}

export function buildNarrationText(post: BlogPost) {
    const sectionText = post.sections.flatMap((section) => [
        section.title,
        ...section.paragraphs,
        ...(section.cards || []).flatMap((card) => [card.label, card.body]),
        ...(section.table?.rows || []).flatMap((row) => row.cells),
        ...(section.subsections || []).flatMap((subsection) => [
            subsection.title,
            ...subsection.paragraphs
        ])
    ]);
    const faqText = (post.faq || []).flatMap((item) => [
        item.question,
        item.answer
    ]);

    return [
        post.title,
        post.description,
        ...sectionText,
        ...(faqText.length > 0 ? [FAQ_WORDS, ...faqText] : [])
    ].join(". ");
}
