import {readdir, readFile} from "fs/promises";
import http, {type IncomingMessage, type ServerResponse} from "http";
import path from "path";
import {promisify} from "util";
import {brotliDecompress} from "zlib";
import {arkPickEncoding} from "@/lib/ark-encoded-body";

/**
 * Two things `next.config.js` headers cannot do for the files under `/ark/`, done on the server's own requests
 * (installed by `instrumentation.ts`, before Next sees them):
 *
 * 1. The big Ark scripts go out brotli'd at quality 11, compressed once when the image is built
 *    (`scripts/build-ark-bundle.mjs` writes `<name>.js.br` beside each; 2026-12-23: ark-scene.js 3.23 MB as served
 *    against 2.47 MB). A request that takes brotli is pointed at that file, so Next still serves it, with its own
 *    validator, 304s and security headers. Anything else (no brotli, no `.br`, one that is not its script's bytes)
 *    is served exactly as before.
 * 2. An error answer is never kept. The cache rules match by address, so a missing `ark-scene.js?v=…` (a deploy's
 *    swap, a cut build) answered 404 marked `immutable` for a year.
 */

const decompress = promisify(brotliDecompress);
const KEPT = "public, max-age=31536000, immutable";
const ASKED_AGAIN = "public, no-cache";

/** The `/ark/<name>.js` addresses whose `.br` sibling decompresses to exactly the script's bytes. */
export async function arkPrecompressed(publicDir: string): Promise<Set<string>> {
    const dir = path.join(publicDir, "ark");
    const ready = new Set<string>();
    for (const file of await readdir(dir).catch(() => [] as string[])) {
        if (!file.endsWith(".js.br")) continue;
        const script = file.slice(0, -3);
        try {
            const [plain, packed] = await Promise.all([readFile(path.join(dir, script)), readFile(path.join(dir, file))]);
            if (plain.equals(await decompress(packed))) ready.add(`/ark/${script}`);
            else console.warn(`[ark] ${file} is not ${script}: not served`);
        } catch (error) {
            console.warn(`[ark] ${file} unusable:`, String(error).slice(0, 200));
        }
    }
    return ready;
}

/** One request under `/ark/`, before Next: errors are never cached, and a brotli reader of a ready script gets its `.br`. */
export function arkStaticRequest(request: IncomingMessage, response: ServerResponse, ready: ReadonlySet<string>): void {
    const url = request.url ?? "";
    if (!url.startsWith("/ark/")) return;
    const writeHead = response.writeHead as (...args: unknown[]) => ServerResponse;
    response.writeHead = function (this: ServerResponse, ...args: unknown[]) {
        const status = typeof args[0] === "number" ? args[0] : this.statusCode;
        if (status >= 400) {
            this.setHeader("Cache-Control", "no-store");
            // (The 404 page is not the brotli file.)
            if (this.getHeader("Content-Encoding") === "br") this.removeHeader("Content-Encoding");
        }
        return writeHead.apply(this, args);
    } as ServerResponse["writeHead"];

    const at = url.indexOf("?");
    const pathname = at < 0 ? url : url.slice(0, at);
    const query = at < 0 ? "" : url.slice(at);
    if ((request.method !== "GET" && request.method !== "HEAD") || !ready.has(pathname)) return;
    response.setHeader("Vary", "Accept-Encoding");
    const accepted = request.headers["accept-encoding"];
    if (arkPickEncoding(typeof accepted === "string" ? accepted : null) !== "br") return;
    response.setHeader("Content-Encoding", "br");
    response.setHeader("Content-Type", "application/javascript; charset=UTF-8");
    // (The rules in next.config.js are for `.js` addresses; this one is served from `.br`, so it says the same here.)
    response.setHeader("Cache-Control", new URLSearchParams(query).has("v") ? KEPT : ASKED_AGAIN);
    // (A range would be a range of the compressed bytes.)
    delete request.headers.range;
    request.url = `${pathname}.br${query}`;
}

/** Every HTTP server of this process passes its requests through `arkStaticRequest` first. */
export function installArkStatic(publicDir = path.join(process.cwd(), "public"), server: http.Server = http.Server.prototype as http.Server): void {
    let ready: ReadonlySet<string> = new Set();
    void arkPrecompressed(publicDir).then((found) => {
        ready = found;
        console.log(`[ark] precompressed scripts: ${Array.from(found).join(", ") || "none"}`);
    });
    const emit = server.emit as (this: http.Server, event: string, ...args: unknown[]) => boolean;
    server.emit = function (this: http.Server, event: string, ...args: unknown[]) {
        if (event === "request") {
            try {
                arkStaticRequest(args[0] as IncomingMessage, args[1] as ServerResponse, ready);
            } catch (error) {
                console.warn("[ark] static request:", String(error).slice(0, 200));
            }
        }
        return emit.apply(this, [event, ...args]);
    } as http.Server["emit"];
}
