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
 *
 * This sits where pages are stored, not at the answer: after a release the first readers are already waiting when the server starts, and
 * Next runs `instrumentation.ts` only when it handles the first of them. It stores nothing before that.
 */
export async function installStoredPageStatus(): Promise<void> {
    try {
        const pages = await serversOwnStore();
        const set = pages.prototype.set;
        pages.prototype.set = function (this: IncrementalCache, address, page, how) {
            return set.call(this, address, withItsOwnStatus(page), how);
        };
    } catch (error) {
        // (The site still runs, as it did before this file; an error here would stop every page.)
        console.error("[pages] stored pages can keep the code of an earlier answer:", error);
    }
}

type Stored = Parameters<IncrementalCache["set"]>[1];

export function withItsOwnStatus(page: Stored): Stored {
    if (page?.kind !== "PAGE") return page;
    const leftOver = page.status === 304 || (page.status === 404 && !String(page.pageData).includes("NEXT_NOT_FOUND"));
    return leftOver ? {...page, status: 200} : page;
}

/**
 * The class the running server itself stores pages with. Webpack has to leave this line alone: an ordinary import would be a second copy
 * inside the bundle, and it replaces `createRequire` with nothing.
 */
async function serversOwnStore(): Promise<typeof IncrementalCache> {
    return (await import(/* webpackIgnore: true */ "next/dist/server/lib/incremental-cache/index.js")).IncrementalCache;
}
