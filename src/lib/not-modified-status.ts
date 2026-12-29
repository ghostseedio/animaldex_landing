import http, {type IncomingMessage, type ServerResponse} from "http";

/**
 * "You have it already" is an answer to one reader, never the page itself.
 *
 * Next 13.5 answers first and draws a page that is out of date anew afterwards. It then stores the new page under the status code that
 * stands on that first answer (next/dist/server/base-server.js: `status: res.statusCode`). When that reader already had the page, the code
 * was 304: the page was stored as "not changed", and everybody who came after got an empty page, until the next release. One reader at the
 * right moment is enough, and search engines ask like that all the time (/animals stood empty this way on 29 December 2026).
 *
 * So the code goes back to 200 as soon as a 304 has been written. The reader gets the same answer as before; what Next reads later is a page.
 */
export function forgetNotModified(request: IncomingMessage, response: ServerResponse): void {
    // (Only a request that says what it has is ever answered 304.)
    if (!request.headers["if-none-match"] && !request.headers["if-modified-since"]) return;
    const end = response.end as (...args: unknown[]) => ServerResponse;
    response.end = function (this: ServerResponse, ...args: unknown[]) {
        const ended = end.apply(this, args);
        if (this.headersSent && this.statusCode === 304) this.statusCode = 200;
        return ended;
    } as ServerResponse["end"];
}

/** Every HTTP server of this process passes its requests through `forgetNotModified` first (installed by `instrumentation.ts`). */
export function installPageStatus(server: http.Server = http.Server.prototype as http.Server): void {
    const emit = server.emit as (this: http.Server, event: string, ...args: unknown[]) => boolean;
    server.emit = function (this: http.Server, event: string, ...args: unknown[]) {
        if (event === "request") forgetNotModified(args[0] as IncomingMessage, args[1] as ServerResponse);
        return emit.apply(this, [event, ...args]);
    } as http.Server["emit"];
}
