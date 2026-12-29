/**
 * Whether a request asks for Markdown at a page's own address (`Accept: text/markdown`, as some AI assistants and
 * scripts send). Browsers never name that type, so for them this is one search in a short string.
 *
 * True only when `text/markdown` is named, not refused (`q=0`) and not ranked below HTML. A missing header, a browser's
 * and "any type" get the page.
 */
export function wantsMarkdown(accept: string | null | undefined): boolean {
    if (!accept || !accept.toLowerCase().includes("text/markdown")) return false;
    const markdown = quality(accept, "text/markdown");
    return markdown !== null && markdown > 0 && markdown >= (quality(accept, "text/html") ?? 0);
}

/** The weight a header gives one exact type ("text/html;q=0.8" → 0.8, no weight → 1); null when the type is not named. */
function quality(accept: string, type: string): number | null {
    for (const part of accept.toLowerCase().split(",")) {
        const [name, ...parameters] = part.split(";").map((piece) => piece.trim());
        if (name !== type) continue;
        const weight = parameters.find((parameter) => /^q\s*=/.test(parameter));
        if (!weight) return 1;
        const value = Number(weight.slice(weight.indexOf("=") + 1));
        return Number.isFinite(value) ? value : 0;
    }
    return null;
}
