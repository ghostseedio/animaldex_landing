/**
 * The legal pages' Markdown as a page outline (SEO lane S3, the audit's
 * "no h1, h2 then h4"): the document's first heading becomes the page's one
 * h1, an "Effective …" / "Version …" heading right under it becomes a plain
 * line, and the remaining headings move up so the highest of them is h2.
 * An address written as `code` becomes a link that opens an email: the page's
 * typography printed it with the backticks. The words are unchanged.
 */
export function legalMarkdownForPage(source: string): string {
    const markdown = source.replace(/`([\w.+-]+@[\w-]+(?:\.[\w-]+)+)`/g, "[$1](mailto:$1)");
    const lines = markdown.split("\n");
    const heading = /^(#{1,6})\s+(.*)$/;
    const first = lines.findIndex((line) => heading.test(line));
    if (first < 0) return markdown;
    const out = [...lines];
    out[first] = `# ${lines[first].replace(heading, "$2").trim()}`;
    // The date or version line directly under the title (blank lines between allowed).
    let next = first + 1;
    while (next < out.length && !out[next].trim()) next++;
    if (next < out.length && heading.test(out[next]) && /^(effective|version|last updated)/i.test(out[next].replace(heading, "$2").trim())) {
        out[next] = `*${out[next].replace(heading, "$2").trim()}*`;
    }
    const rest = out.map((line, index) => (index > first ? line.match(heading) : null));
    const levels = rest.filter((match): match is RegExpMatchArray => Boolean(match)).map((match) => match[1].length);
    if (!levels.length) return out.join("\n");
    const shift = Math.min(...levels) - 2;
    return out
        .map((line, index) => {
            const match = rest[index];
            if (!match) return line;
            const level = Math.max(2, Math.min(6, match[1].length - shift));
            return `${"#".repeat(level)} ${match[2]}`;
        })
        .join("\n");
}

/** Other names a section is linked by: the phones' "Community Guidelines" (WelcomeView.swift, LegalLinksView.kt). */
const SECTION_ALIASES: Record<string, string> = {"user-content": "community"};

/**
 * Gives each rendered h2 an id from its words ("User Content" → `user-content`), so a link can land on a section:
 * the sign-in screen's Community Guidelines link is /legal/terms#user-content (R14). Headings that already carry
 * attributes are left alone; the words are unchanged.
 *
 * Both phone apps say /legal/terms#community for the same place, so that section also answers to that name.
 */
export function withHeadingIds(html: string): string {
    const used = new Set<string>();
    return html.replace(/<h2>([\s\S]*?)<\/h2>/g, (whole, inner: string) => {
        const text = inner.replace(/<[^>]+>/g, "").replace(/&#x26;|&amp;/g, "and").replace(/&[#\w]+;/g, " ");
        const base = text.toLowerCase().normalize("NFKD").replace(/[̀-ͯ]/g, "").replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "");
        if (!base) return whole;
        let id = base;
        for (let n = 2; used.has(id); n++) id = `${base}-${n}`;
        used.add(id);
        const alias = SECTION_ALIASES[id];
        return `<h2 id="${id}">${alias ? `<span id="${alias}" class="scroll-mt-24"></span>` : ""}${inner}</h2>`;
    });
}
