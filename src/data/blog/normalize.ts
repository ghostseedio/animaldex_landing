import type {BlogLink, BlogPost, BlogSection} from "@/data/blog/types";

// Posts saved in the content store are only shape-checked at the top level, so a link can arrive as {label, href}
// instead of {text, slug}. The article page reads link.text.toLowerCase(), and one such link took the whole page down.
function normalizeLinks(links: unknown): BlogLink[] {
    if (!Array.isArray(links)) return [];
    return links.flatMap((raw): BlogLink[] => {
        const link = (raw ?? {}) as Partial<BlogLink> & {label?: unknown};
        const text = typeof link.text === "string" && link.text.trim() ? link.text : typeof link.label === "string" ? link.label.trim() : "";
        const href = typeof link.href === "string" && link.href.trim() ? link.href : undefined;
        const slug = typeof link.slug === "string" && link.slug ? link.slug : href?.split(/[?#]/)[0].split("/").filter(Boolean).pop() ?? "";
        if (!text || !(href || slug)) return [];
        return [{...link, text, slug: slug || "link", ...(href ? {href} : {})}];
    });
}

function normalizeSection(section: BlogSection): BlogSection {
    return {
        ...section,
        paragraphs: section.paragraphs ?? [],
        ...(section.inlineLinks ? {inlineLinks: normalizeLinks(section.inlineLinks)} : {}),
        ...(section.cards ? {cards: section.cards.map((card) => (card.links ? {...card, links: normalizeLinks(card.links)} : card))} : {})
    };
}

export function normalizeBlogPost(post: BlogPost): BlogPost {
    return {
        ...post,
        tags: post.tags ?? [],
        // (One saved as a text and not as a list took its page down.)
        searchIntents: [post.searchIntents ?? []].flat().filter((intent) => typeof intent === "string"),
        speciesSlugs: post.speciesSlugs ?? [],
        sections: post.sections.map(normalizeSection)
    };
}
