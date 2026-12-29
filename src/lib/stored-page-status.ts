import type {IncrementalCache} from "next/dist/server/lib/incremental-cache";

/**
 * A page is stored under its own status code, never under the one of the answer that happened to be given while it was drawn.
 *
 * Next 13.5 answers first and draws a page that is out of date anew afterwards. It stores the new page under the code that stands on that
 * first answer (next/dist/server/base-server.js: `status: isAppPath ? res.statusCode : undefined`), and gives it to everybody who comes
 * after, until the next release:
 *
 * - 304, "you have it already": from then on everybody got an empty page. One reader who comes back at the right moment is enough, and
 *   search engines ask like that all the time (/animals stood empty this way on 29 December 2026).
 * - 404, left over from the time when there was nothing at this address: the page is there now, and search engines are told it is not.
 *   (A page that is still missing says so itself, in its data.)
 * - 307 and 308, left over from the time when this address led to another one.
 *
 * And a page that leads to another address (`redirect`, `permanentRedirect`) is given out with that address, every time. Next names it only
 * in the answer the page was drawn for. Everybody after that got the code alone: an empty page, which only a browser with JavaScript finds
 * its way out of (/talk/cat, 29 December 2026). One drawn while building was an empty page from the first reader on, with the code 200. The
 * address stands in the data of the stored page, so it is read from there whenever the page is taken out of the store. (Behind a loading
 * screen Next forwards by a refresh tag in the page itself, which is stored with it.)
 *
 * This sits where pages are stored, not at the answer: after a release the first readers are already waiting when the server starts, and
 * Next runs `instrumentation.ts` only when it handles the first of them. It stores nothing before that.
 */
export async function installStoredPageStatus(): Promise<void> {
    try {
        const pages = await serversOwnStore();
        const {get, set} = pages.prototype;
        pages.prototype.set = function (this: IncrementalCache, address, page, how) {
            return set.call(this, address, withItsOwnStatus(forwardedFrom.get(page as object) ?? page), how);
        };
        pages.prototype.get = async function (this: IncrementalCache, address, how) {
            return withItsTarget(await get.call(this, address, how));
        };
    } catch (error) {
        // (The site still runs, as it did before this file; an error here would stop every page.)
        console.error("[pages] stored pages can keep the code of an earlier answer, and lose the address they lead to:", error);
    }
}

type Stored = Parameters<IncrementalCache["set"]>[1];
type StoredPage = Extract<Stored, {kind: "PAGE"}>;
type TakenOut = Awaited<ReturnType<IncrementalCache["get"]>>;

export function withItsOwnStatus(page: Stored): Stored {
    if (page?.kind !== "PAGE") return page;
    const leftOver = page.status === 304
        || (page.status === 404 && !String(page.pageData).includes("NEXT_NOT_FOUND"))
        || ((page.status === 307 || page.status === 308) && !forwardOf(page));
    return leftOver ? {...page, status: 200} : page;
}

/** The stored page behind each forward given out: when a page cannot be drawn anew, Next stores what it was given once more. */
const forwardedFrom = new WeakMap<object, StoredPage>();

/**
 * A page that leads to another address, as an answer that says so. Next sends the headers of a stored route and drops those of a stored page
 * (base-server.js: `cachedData.kind === "ROUTE"`), and a route's answer is the same for a page and for a click inside the site.
 */
export function withItsTarget(taken: TakenOut): TakenOut {
    const page = taken?.value?.kind === "PAGE" ? taken.value : null;
    const forward = page && forwardOf(page);
    if (!taken || !page || !forward) return taken;
    const {curRevalidate: seconds} = taken;
    const value = {
        kind: "ROUTE" as const,
        status: forward.status,
        headers: {
            location: forward.target,
            "content-type": "text/plain; charset=utf-8",
            // What Next writes for a page (send-payload/revalidate-headers.js).
            ...(seconds === undefined ? {} : {"cache-control": `s-maxage=${seconds || 31536000}, stale-while-revalidate`})
        },
        body: Buffer.from(forward.target)
    };
    forwardedFrom.set(value, page);
    return {...taken, value};
}

/**
 * Where a page leads to, from the line React writes for the error that `redirect` throws. It counts only in the empty shell Next puts in the
 * place of a page it gave up drawing: in any other page the same words can stand in a long text, which React writes down as it is.
 */
function forwardOf({html, pageData}: StoredPage) {
    if (!html.startsWith('<!DOCTYPE html><html id="__next_error__">')) return null;
    const line = /:E\{"digest":"NEXT_REDIRECT;(?:replace|push);([^;"\\]+);(true|false)"\}/.exec(String(pageData));
    return line && {target: line[1].replace(/[^!-~]+/g, encodeURIComponent), status: line[2] === "true" ? 308 : 307};
}

/**
 * The class the running server itself stores pages with. Webpack has to leave this line alone: an ordinary import would be a second copy
 * inside the bundle, and it replaces `createRequire` with nothing.
 */
async function serversOwnStore(): Promise<typeof IncrementalCache> {
    return (await import(/* webpackIgnore: true */ "next/dist/server/lib/incremental-cache/index.js")).IncrementalCache;
}
