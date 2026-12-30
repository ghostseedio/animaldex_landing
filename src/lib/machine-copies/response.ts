/** The answers the copy routes give: the text, "it moved", "there is none". Always text, never one of our HTML pages. */
import {getAbsoluteAssetUrl} from "@/lib/site";

/** The guides change with a deploy, so a copy may be kept for a day and shown for a week more while a new one is fetched. */
const COPY_CACHE = "public, max-age=86400, stale-while-revalidate=604800";
/** The articles, the Help texts and the Ark's rules can change without one: an hour. */
const CHANGING_CACHE = "public, max-age=3600, stale-while-revalidate=86400";
/** An address without a copy may get one with the next deploy. */
const MISSING_CACHE = "public, max-age=3600";

const TEXT_TYPE = "text/plain; charset=utf-8";

/** A copy at its own address ("/animals/red-fox.md"). The page itself is the one search engines should show. */
export function copyResponse(markdown: string, pageUrl: string, cache = COPY_CACHE): Response {
    return new Response(markdown, {
        headers: {
            "Content-Type": "text/markdown; charset=utf-8",
            "Link": `<${pageUrl}>; rel="canonical"`,
            "Cache-Control": cache
        }
    });
}

export function changingCopyResponse(markdown: string, pageUrl: string): Response {
    return copyResponse(markdown, pageUrl, CHANGING_CACHE);
}

/**
 * The same text at the page's own address, for a request that asked for Markdown. Cloudflare leaves `Accept` out of the
 * name it stores a page under, so this answer must never be stored: the next visitor would get text instead of the page.
 */
export function negotiatedCopyResponse(markdown: string, pageUrl: string, copyUrl: string): Response {
    return new Response(markdown, {
        headers: {
            "Content-Type": "text/markdown; charset=utf-8",
            "Content-Location": copyUrl,
            "Link": `<${pageUrl}>; rel="canonical"`,
            "Cache-Control": "private, no-store",
            "Vary": "Accept"
        }
    });
}

export function movedCopyResponse(location: string): Response {
    return new Response(`Moved to ${location}\n`, {status: 308, headers: {"Content-Type": TEXT_TYPE, "Location": location, "Cache-Control": COPY_CACHE}});
}

export function missingCopyResponse(stored = true): Response {
    return new Response(`There is no guide at this address. ${getAbsoluteAssetUrl("/llms.txt")} lists what there is.\n`, {
        status: 404,
        headers: {"Content-Type": TEXT_TYPE, "Cache-Control": stored ? MISSING_CACHE : "private, no-store"}
    });
}

/** /llms.txt, kept as long as the copies it lists. */
export function textResponse(text: string): Response {
    return new Response(text, {headers: {"Content-Type": TEXT_TYPE, "Cache-Control": COPY_CACHE}});
}

/** A data file ("/data/animals.json"): kept as long as the copies, because it changes with a deploy like them. */
export function dataResponse(value: unknown): Response {
    return new Response(JSON.stringify(value), {headers: {"Content-Type": "application/json; charset=utf-8", "Cache-Control": COPY_CACHE}});
}
